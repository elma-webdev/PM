import { Request, Response } from 'express';
import { prisma } from "../../../lib/prisma.ts";
import { EstadoPagamento } from '../../../generated/prisma/enums.ts';
import { Prisma } from '../../../generated/prisma/client.ts';
import z from 'zod';
import { ApiError, Conflict, NotFound } from '../../error-handler/api-error.ts';
import { criarPagamentoSchema } from './type/pagamento.schema.ts';
import { gerarReferenciaUnica } from '../../../helpers/gerar-referencia.ts';
import { agoraAngolaISO } from '../../../helpers/date.function.ts';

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
      dataPagamento, 
    } = validacaoPagamento.data;

    const agendamentoExiste = await prisma.agendamento.findUnique({
      where: { agendamento_id }
    });

    if (!agendamentoExiste) {
      throw new NotFound("Agendamento não encontrado.")
    }

    if (agendamentoExiste.estado !== "PENDENTE_PAGAMENTO") {
       throw new NotFound("Só é possível gerar referência de pagamento para agendamento pendente.")
    }

    if (
      agendamentoExiste.expiracaoReserva &&
      agendamentoExiste.expiracaoReserva <= new Date()
    ) {
       throw new NotFound("O prazo de reserva deste agendamento já expirou.")
    }

    const pagamentoExiste=await prisma.pagamento.findFirst({where: {estado: 'PENDENTE'}})

    if(pagamentoExiste){
      return res.status(200).json({referencia:pagamentoExiste.referencia})
    }

    const referencia = await gerarReferenciaUnica();

    const novoPagamento = await prisma.pagamento.create({
      data: {
        agendamento_id,
        estado: estado ?? EstadoPagamento.PENDENTE,
        metodoPagamento: metodoPagamento ?? null,
        dataPagamento: dataPagamento ?? agoraAngolaISO(),
        referencia:referencia
      },
      include: {
        agendamento: true,
      },
    });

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
 * Atualiza o estado ou dados de um pagamento (ex: confirmar pagamento)
 */
export const atualizarPagamento = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { estado, metodoPagamento, referencia, dataPagamento, valor } = req.body;

    const pagamentoExiste = await prisma.pagamento.findUnique({
      where: { pagamento_id: String(id) },
    });

    if (!pagamentoExiste) {
      return res.status(404).json({ error: 'Pagamento não encontrado.' });
    }

    const pagamentoAtualizado = await prisma.pagamento.update({
      where: { pagamento_id: String(id) },
      data: {
        ...(estado && { estado: estado as EstadoPagamento }),
        ...(metodoPagamento !== undefined && { metodoPagamento }),
        ...(referencia !== undefined && { referencia }),
        ...(valor !== undefined && { valor }),
        // Se mudou o estado para PAGO e não enviou data, preenche com a data atual
        ...(dataPagamento
          ? { dataPagamento: new Date(dataPagamento) }
          : estado === 'PAGO' && !pagamentoExiste.dataPagamento
          ? { dataPagamento: new Date() }
          : {}),
      },
    });

    return res.status(200).json(pagamentoAtualizado);
  } catch (error) {
    console.error('Erro ao atualizar pagamento:', error);
    return res.status(500).json({ error: 'Erro interno ao atualizar pagamento.' });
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