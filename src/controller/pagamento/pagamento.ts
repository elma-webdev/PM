import { Request, Response } from 'express';
import { prisma } from "../../../lib/prisma.ts";
import { EstadoAgendamento, EstadoPagamento } from '../../../generated/prisma/enums.ts';
import { Prisma } from '../../../generated/prisma/client.ts';
import z from 'zod';
import { ApiError, BadRequest, Conflict, NotFound, UnprocessableEntity } from '../../error-handler/api-error.ts';
import { confirmarReferenciaSchema, criarPagamentoSchema } from './type/pagamento.schema.ts';
import { gerarReferenciaUnica } from '../../../helpers/gerar-referencia.ts';
import { agoraAngolaISO } from '../../../helpers/date.function.ts';
import { notificarPaciente, notificarPsicologo, notificarSecretarias } from '../../../helpers/notification.service.ts';
import { includePadrao } from '../agendamento/aceitar_agendamento.ts';

export const gerarPagamentoReferencia = async (
  req: Request,
  res: Response
): Promise<any> => {
  try {

    const validacaoPagamento = criarPagamentoSchema.safeParse(req.body);

    if (!validacaoPagamento.success) {
      return res.status(400).json({
        message: "Erro de validação.",
        errors: z.flattenError(validacaoPagamento.error).fieldErrors,
      });
    }

    const {
      agendamento_id,
      estado,
      metodoPagamento,
    } = validacaoPagamento.data;

    const agendamentoExiste = await prisma.agendamento.findUnique({
      where: { agendamento_id }
    });

    if (!agendamentoExiste) {
      throw new NotFound("Agendamento não encontrado.")
    }

    if (agendamentoExiste.estado !== "PENDENTE_PAGAMENTO") {
       throw new NotFound("Só é possível gerar referência para agendamento de sessoes pendente.")
    }

    if (
      agendamentoExiste.expiracaoReserva &&
      agendamentoExiste.expiracaoReserva <= new Date()
    ) {
      throw new UnprocessableEntity(
      "O prazo de reserva expirou. Gere um novo agendamento.");
    }

    const pagamentoExiste=await prisma.pagamento.findFirst({where: {estado: 'PENDENTE', agendamento_id}})

    if(pagamentoExiste){
      return res.status(200).json({referencia:pagamentoExiste.referencia, id:pagamentoExiste.pagamento_id})
    }

    const referencia = await gerarReferenciaUnica();

    const novoPagamento = await prisma.pagamento.create({
      data: {
        agendamento_id,
        estado: estado ?? EstadoPagamento.PENDENTE,
        metodoPagamento: metodoPagamento ?? null,
        dataPagamento: null,
        referencia:referencia
      },
      include: {
        agendamento: true,
      },
    });

    await notificarSecretarias(`Uma nova referência foi gerada no sistema.`)

    return res.status(201).json(novoPagamento);
  } catch (error) {
    if (error instanceof ApiError) {
      return res.status(error.status).json({ message: error.message });
    }
    console.error("Erro ao criar pagamento:", error);
    return res.status(500).json({
      message: "Erro interno ao criar pagamento.",
    });
  }
};

/**
 * Lista pagamentos com filtros opcionais:
 * - ?estado=PAGO (ou PENDENTE, CANCELADO, etc.)
 * - ?agendamento_id=uuid
 * - ?data=2026-11-15 (filtra pela dataPagamento num dia específico)
 * - ?inicio=2026-11-01&fim=2026-11-30 (filtra por intervalo de datas)
 */
export const listarPagamentos = async (req: Request, res: Response) => {
  try {
    const { estado, agendamento_id, data, inicio, fim } = req.query;

    const whereClause: Prisma.PagamentoWhereInput = {};

    if (estado) {
      whereClause.estado = estado as EstadoPagamento;
    }

    if (agendamento_id) {
      whereClause.agendamento_id = String(agendamento_id);
    }

    // Filtro por dia específico
    if (data) {
      whereClause.dataPagamento = {
        gte: new Date(`${data}T00:00:00.000Z`),
        lte: new Date(`${data}T23:59:59.999Z`),
      };
    } 
    // Filtro por intervalo de datas
    else if (inicio && fim) {
      whereClause.dataPagamento = {
        gte: new Date(`${inicio}T00:00:00.000Z`),
        lte: new Date(`${fim}T23:59:59.999Z`),
      };
    }

    const pagamentos = await prisma.pagamento.findMany({
      where: whereClause,
      include: {
        agendamento: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    return res.status(200).json({
      total: pagamentos.length,
      pagamentos,
    });
  } catch (error) {
    console.error('Erro ao listar pagamentos:', error);
    return res.status(500).json({ error: 'Erro interno ao buscar pagamentos.' });
  }
};


/**
 * Busca um único pagamento pelo ID
 */
export const buscarPagamentoPorId = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const pagamento = await prisma.pagamento.findUnique({
      where: { pagamento_id: String(id) },
      include: {
        agendamento: true,
      },
    });

    if (!pagamento) {
      return res.status(404).json({ error: 'Pagamento não encontrado.' });
    }

    return res.status(200).json(pagamento);
  } catch (error) {
    console.error('Erro ao buscar pagamento:', error);
    return res.status(500).json({ error: 'Erro interno ao buscar pagamento.' });
  }
};



export const confirmarPagamentoReferencia = async (
  req: Request,
  res: Response
): Promise<any> => {
  try {
    const parsed = confirmarReferenciaSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        message: "Dados de confirmação inválidos.",
        errors: z.flattenError(parsed.error).fieldErrors,
      });
    }

    const { referencia, valor } = parsed.data;
    const agora = new Date();

    const pagamento = await prisma.pagamento.findUnique({
      where: { referencia },
      include: { agendamento: true },
    });

    if (!pagamento) {
      throw new NotFound( "Referência de pagamento não encontrada.");
    }

    // Idempotência: se já foi pago, devolve sucesso sem duplicar alterações
    if (pagamento.estado === EstadoPagamento.CONFIRMADO) {
      return res.status(200).json({
        message: "Pagamento já confirmado anteriormente.",
      });
    }

    if (valor !== undefined) {
      const valorEsperado = Number(pagamento.agendamento.valor);
      if (Math.abs(Number(valor) - valorEsperado) > 0.001) {
        throw new BadRequest(
         `Montante inválido. Esperado: ${valorEsperado}.`,
        );
      }
    }

    if (
      pagamento.agendamento.expiracaoReserva &&
      pagamento.agendamento.expiracaoReserva <= agora
    ) {
      throw new UnprocessableEntity(
      "O prazo de reserva expirou. Gere um novo agendamento.");
    }

    const resultado = await prisma.$transaction(async (tx) => {
      const pagamentoAtualizado = await tx.pagamento.update({
        where: { pagamento_id: pagamento.pagamento_id },
        data: {
          estado: EstadoPagamento.CONFIRMADO,
          dataPagamento: agoraAngolaISO(),
          valor
        },
      });

      const agendamentoAtualizado = await tx.agendamento.update({
        where: { agendamento_id: pagamento.agendamento_id },
        data: {
          estado: EstadoAgendamento.CONFIRMADO,
        },
        include:includePadrao
      });

      return {
        pagamento: pagamentoAtualizado,
        agendamento: agendamentoAtualizado,
        paciente: agendamentoAtualizado.paciente?.user,
        psicologo: agendamentoAtualizado.psicologo
      };
    });

    await notificarPaciente({destinatario: resultado.paciente.id, mensagem:`Pagamento confirmado! A sua consulta ${resultado.agendamento.modo_sessao == 0 ? "online": "presencial"} está marcada para ${resultado.agendamento.dataInicio}.`})

    await notificarPsicologo({destinatario: String(resultado.psicologo?.user.id), mensagem:`Tem uma consulta ${resultado.agendamento.modo_sessao == 0 ? "online": "presencial"} de ${resultado.agendamento.duracaoMinutos} marcada para ${resultado.agendamento.dataInicio} com o paciente ${resultado.paciente.nome} ${resultado.paciente.sobrenome}.`})

    await notificarSecretarias(`Consulta marcada com o paciente ${resultado.paciente?.nome} ${resultado.paciente.sobrenome} e o psicologo${resultado.psicologo?.user.nome} em ${resultado.agendamento.dataInicio}} `)

    return res.status(200).json({
      message: "Pagamento confirmado e agendamento atualizado para CONFIRMADO.",
      resultado,
    });
  } catch (error) {
    if (error instanceof ApiError) {
      return res.status(error.status).json({ message: error.message });
    }
    console.error("Erro ao confirmar pagamento por referência:", error);
    return res.status(500).json({
      message: "Erro interno ao confirmar pagamento.",
    });
  }
};