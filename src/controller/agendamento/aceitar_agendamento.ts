import { z } from "zod";
import { prisma } from "../../../lib/prisma.ts";
import { Request, Response } from "express";
import { EstadoAgendamento } from "../../../generated/prisma/enums.ts";
import { ApiError, BadRequest, Conflict, NotFound, Unauthorized } from "../../error-handler/api-error.ts";
import { idParamSchema, observacaoSchema } from "./types/agenda.schema.ts";
import { temConflitoHorario } from "../../../helpers/date.function.ts";
import { notificarPaciente } from "../../../helpers/notification.service.ts";


 export const includePadrao = {
      paciente: {
        include: {
          user: {
            select: { id: true, nome: true, sobrenome: true, email: true },
          },
        },
      },
      psicologo: {
        select: {
          numero_ordem: true,
          nbi:true,
          user: {
            select: { id: true, nome: true, sobrenome: true, email: true },
          },
        },
      },
      pagamentos: true,
      sessao: true,
    };

export const aprovarSolicitacaoAgendamento = async (
  req: Request,
  res: Response
): Promise<any> => {
  try {
    const expiracaoReserva = new Date(Date.now() + 0.5 * 60 * 60 * 1000);

   
    const validacao_agendamento = idParamSchema.safeParse(req.params.agendamento_id);
    if (!validacao_agendamento.success) {
      return res.status(400).json({
        message: "Parâmetro inválido.",
        erros: z.flattenError(validacao_agendamento.error).fieldErrors,
      });
    }

    const observacao = observacaoSchema.safeParse(req.body ?? {});
    if (!observacao.success) {
      return res.status(400).json({
        message: "Parâmetro inválido.",
        erros: z.flattenError(observacao.error).fieldErrors,
      });
    }

    const id = validacao_agendamento.data;

    const agendamento = await prisma.agendamento.findUnique({
      where: { agendamento_id: id },
      include: {
        paciente: true,
        psicologo: true,
      },
    });

    if (!agendamento) {
      throw new NotFound("Agendamento não encontrado.");
    }

    if (agendamento.estado !== EstadoAgendamento.SOLICITADO) {
      throw new BadRequest(
        `Não é possível alterar o estado. O agendamento nao se encontra atualmente como solicitado.`
      );
    }

    if (!agendamento.dataInicio || !agendamento.dataFim) {
      throw new BadRequest("O agendamento não possui data de início ou data de fim definida.");
    }

    // Caso 1: Sem psicologo_id definido -> exige psicologo_id no body
    if (!agendamento.psicologo_id  && !agendamento.pref_genero) {
      if (!req.body?.psicologo_id) {
        throw new BadRequest(
          "Este agendamento não possui psicólogo. Informe um psicólogo válido para aprovar."
        );
      }

      const psicologoValidado = idParamSchema.safeParse(req.body.psicologo_id);
      if (!psicologoValidado.success) {
        return res.status(400).json({
          message: "ID de psicólogo inválido.",
          erros: z.flattenError(psicologoValidado.error).fieldErrors,
        });
      }

      const psicologo = await prisma.psicologo.findUnique({
        where: { user_id: psicologoValidado.data },
      });

      if (!psicologo) {
        throw new NotFound("Psicólogo não encontrado.");
      }

      const ocupado = await temConflitoHorario(
        psicologo.user_id,
        agendamento.dataInicio,
        agendamento.dataFim
      );

      console.log("RESULTADO DO CASO 1", ocupado)
      if (ocupado) {
        throw new Conflict(
          "O psicólogo selecionado já tem uma consulta nesse intervalo. Escolha outro psicólogo."
        );
      }


      const agendamentoAtualizado = await prisma.agendamento.update({
        where: { agendamento_id: id },
        data: {
          estado: EstadoAgendamento.PENDENTE_PAGAMENTO,
          psicologo_id: psicologo.user_id,
          observacao: observacao.data.observacao,
          expiracaoReserva,
        },
        include:includePadrao
      });

      await notificarPaciente({destinatario: agendamento.paciente_id, mensagem:`O seu agendamento para ${agendamentoAtualizado.dataInicio} com o profissional ${agendamentoAtualizado.psicologo?.user.nome} ${agendamentoAtualizado.psicologo?.user.sobrenome} foi aprovado! Efetue o pagamento em até 30 minutos`})

      return res.status(200).json({
        message: "Agendamento aprovado e aguardando pagamento.",
        agendamento: agendamentoAtualizado,
      });
    }

    // Caso 2 / 3: Já existe psicologo_id atribuído
    let psicologoAlvoId:string | null= agendamento.psicologo_id;

    const querTrocarPsicologo =
      req.body?.id !== undefined && req.body?.id !== null && req.body?.id !== "";

    if (querTrocarPsicologo) {
      const idPsicologoSugerido = idParamSchema.safeParse(req.body.id);
      if (!idPsicologoSugerido.success) {
        return res.status(400).json({
          message: "Parâmetro inválido.",
          erros: z.flattenError(idPsicologoSugerido.error).fieldErrors,
        });
      }

      if (idPsicologoSugerido.data !== agendamento.psicologo_id) {
        const novoPsicologo = await prisma.psicologo.findUnique({
          where: { user_id: idPsicologoSugerido.data },
        });

        if (!novoPsicologo) {
          throw new NotFound("Novo psicólogo não encontrado.");
        }

        psicologoAlvoId = novoPsicologo.user_id;
      }
    }

    
    // Valida conflito de horário para o psicólogo final (atual ou novo)
    const ocupado = await temConflitoHorario(
      agendamento.psicologo_id!,
      agendamento.dataInicio,
      agendamento.dataFim
    );

    console.log("RESULTADO DO CASO 2", ocupado)

    if (ocupado) {
      throw new Conflict(
        "O psicólogo já tem uma consulta nesse intervalo. Escolha outro horário ou psicólogo."
      );
    }

    const agendamentoAtualizado = await prisma.agendamento.update({
      where: { agendamento_id: id },
      data: {
        estado: EstadoAgendamento.PENDENTE_PAGAMENTO,
        psicologo_id: psicologoAlvoId,
        observacao: observacao.data.observacao,
        expiracaoReserva,
      },
      include: includePadrao,
    });

    await notificarPaciente({destinatario: agendamento.paciente_id, mensagem:` ${agendamentoAtualizado.paciente.user.nome}, o seu agendamento para ${agendamentoAtualizado.dataInicio} com o profissional ${agendamentoAtualizado.psicologo?.user.nome} ${agendamentoAtualizado.psicologo?.user.sobrenome} foi aprovado! Efetue o pagamento em até 30 minutos`})

    return res.status(200).json({
      message: "Agendamento aprovado e aguardando pagamento.",
      agendamento: agendamentoAtualizado,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        mensagem: "Dados inválidos.",
        erros: error.message,
      });
    }
    if (error instanceof ApiError) {
      return res.status(error.status).json(error.message);
    }
    console.error("Erro ao atualizar estado do agendamento:", error);
    return res.status(500).json({
      message: "Erro interno ao processar a atualização do agendamento.",
    });
  }
};