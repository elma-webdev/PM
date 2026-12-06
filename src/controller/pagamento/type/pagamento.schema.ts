import { z } from "zod";
import { EstadoPagamento } from "../../../../generated/prisma/enums.ts";

export const criarPagamentoSchema = z.object({
  agendamento_id: z.uuid({
    error: "O agendamento_id deve ser um UUID válido.",
  }),
  estado: z.enum(EstadoPagamento, {
     error: "Estado inválido. Os valores permitidos são: SOLICITADO, PENDENTE_PAGAMENTO, CONFIRMADO, RECUSADO, EXPIRADO, CANCELADO ou REMARCADO.",
   }).default("PENDENTE"),
  metodoPagamento: z
    .string()
    .trim()
    .min(1, { error: "O método de pagamento não pode estar vazio." })
    .default("Referencia"),
  referencia: z
    .string()
    .trim()
    .min(1,  "A referência não pode estar vazia." )
    .regex(/^\d{9}$/, { error: "A referência deve ter 9 dígitos numéricos." })
    .optional(),
  //dataPagamento: z.iso
   // .datetime({
    //  offset: true,
    //  message: "Data de início inválida. Use o formato ISO 8601 (ex: 2026-11-24T09:00:00+01:00).",
   // })
   // .transform((val) => new Date(val))
   // .refine((date) => !isNaN(date.getTime()), {
   //   message: "Data inválida.",
   // })
   // .refine((date) => date.getTime() > Date.now(), {
   //   message: "A data não pode estar no passado.",
   // }).optional(),
});

export const confirmarReferenciaSchema = z.object({
  referencia: z
    .string()
    .trim()
    .regex(/^\d{9}$/, { error: "A referência deve ter 9 dígitos numéricos." }),
  valor: z.string()
});

export type CriarPagamentoInput = z.infer<typeof criarPagamentoSchema>;