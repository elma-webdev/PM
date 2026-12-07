import { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../../../lib/prisma.ts";
import { EstadoAgendamento, EstadoPagamento } from "../../../generated/prisma/enums.ts";
import { iovariable, userSockets } from "../../server.ts";
import { Conflict, NotFound } from "../../error-handler/api-error.ts";
import { notificarPaciente } from "../../../helpers/notification.service.ts";


const recusarAgendamentoParamsSchema = z.object({
  agendamento_id: z.string().trim().min(1, { error: "ID do agendamento inválido." }),
});

const recusarAgendamentoBodySchema = z.object({
  motivo: z
    .string({ error: "O motivo da recusa é obrigatório." })
    .trim()
    .min(5, { error: "Informe um motivo com pelo menos 5 caracteres." })
    .max(500, { error: "O motivo deve ter no máximo 500 caracteres." }),
});

function formatarDataHoraAngola(data: Date): string {
  return new Intl.DateTimeFormat("pt-AO", {
    timeZone: "Africa/Luanda",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(data);
}

export const recusarAgendamento = async (
  req: Request,
  res: Response
): Promise<any> => {
  try {
    const paramsParsed = recusarAgendamentoParamsSchema.safeParse(req.params);
    if (!paramsParsed.success) {
      return res.status(400).json({
        message: "Parâmetros inválidos.",
        errors: z.flattenError(paramsParsed.error).fieldErrors,
      });
    }

    const bodyParsed = recusarAgendamentoBodySchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return res.status(400).json({
        message: "Dados inválidos para recusa.",
        errors: z.flattenError(bodyParsed.error).fieldErrors,
      });
    }

    const { agendamento_id } = paramsParsed.data;
    const { motivo } = bodyParsed.data;

    const agendamento = await prisma.agendamento.findUnique({
      where: { agendamento_id },
      include: {
        paciente: {
          include: {
            user: true,
          },
        },
        pagamentos: true
      },
    });

    if (!agendamento) {
      throw new NotFound( "Agendamento não encontrado.");
    }

    // Só permite recusar agendamentos que ainda não foram confirmados/realizados
    const estadosRecusaveis: EstadoAgendamento[] = [
      EstadoAgendamento.SOLICITADO,
      EstadoAgendamento.PENDENTE_PAGAMENTO,
    ];

    if (!estadosRecusaveis.includes(agendamento.estado)) {
      throw new Conflict( `Não é possível recusar um agendamento no estado ${agendamento.estado.toLowerCase}.`);
    }

    // Garante que não há pagamento já concluído antes de recusar
    const temPagamentoConcluido = agendamento.pagamentos?.some(
      (p) => p.estado === EstadoPagamento.CONFIRMADO
    );
    if (temPagamentoConcluido) {
      return res.status(400).json({
        message: "Este agendamento já possui pagamento confirmado e deve ser cancelado/reembolsado, não recusado.",
      });
    }


      const agendamentoAtualizado = await prisma.agendamento.update({
        where: { agendamento_id },
        data: {
          estado: EstadoAgendamento.RECUSADO,
          expiracaoReserva: null,
        },
      });


    const pacienteUserId =
      agendamento.paciente?.user_id ?? agendamento.paciente?.user?.id;

    if (pacienteUserId) {
      const dataHoraFormatada = formatarDataHoraAngola(
        new Date(agendamento.dataInicio)
      );
      const mensagem = `A sua solicitação de agendamento para ${dataHoraFormatada} foi recusada. Motivo: ${motivo}`;

      await notificarPaciente({destinatario:pacienteUserId, mensagem })

      const socketId = userSockets[String(pacienteUserId)];
      if (socketId) {
        iovariable.to(pacienteUserId).emit("notification", {
          mensagem: mensagem,
          createdAt: new Date(),
        });
      }
    }

    return res.status(200).json({
      message: "Agendamento recusado com sucesso.",
      agendamento: agendamentoAtualizado,
    });
  } catch (error) {
    console.error("Erro ao recusar agendamento:", error);
    return res.status(500).json({
      message: "Erro interno ao recusar agendamento.",
    });
  }
};