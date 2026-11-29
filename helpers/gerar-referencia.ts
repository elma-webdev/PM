import crypto from "node:crypto";
import { prisma } from "../lib/prisma.ts";
import { EstadoPagamento, Prisma } from "../generated/prisma/client.ts";

export const ENTIDADE_EMIS = process.env.EMIS_ENTIDADE ?? "00999";

function gerarReferencia9Digitos(): string {
  // Gera número entre 100000000 e 999999999 (9 dígitos, sem zero à esquerda)
  const numero = crypto.randomInt(100_000_000, 1_000_000_000);
  return String(numero);
}

export async function gerarReferenciaUnica(): Promise<string> {
  for (let tentativa = 0; tentativa < 10; tentativa++) {
    const referencia = gerarReferencia9Digitos();
    const referencia_existente = await prisma.pagamento.findUnique({
      where: { referencia },
      select: { pagamento_id: true },
    });
    console.log("Existe ou nao", referencia_existente)
    if (!referencia_existente) {
      return referencia;
    }
    console.log("Fora do if", referencia)
  }
  throw new Error("Não foi possível gerar uma referência única após várias tentativas.");
}


// Helper reutilizável para gerar a referência e criar o Pagamento PENDENTE
export async function gerarReferenciaAutomatica(
  agendamentoId: string,
  valor: string,
  tx: Prisma.TransactionClient = prisma
) {
  const referencia = await gerarReferenciaUnica();

  const pagamento = await tx.pagamento.create({
    data: {
      agendamento_id: agendamentoId,
      valor,
      estado: EstadoPagamento.PENDENTE,
      metodoPagamento: "REFERENCIA_EMIS",
      referencia,
      dataPagamento: new Date(),
    },
  });

  return {
    entidade: ENTIDADE_EMIS,
    referencia: pagamento.referencia,
    montante: Number(pagamento.valor),
    pagamento,
  };
}