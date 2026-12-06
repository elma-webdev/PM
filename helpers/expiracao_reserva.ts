import { EstadoAgendamento, EstadoPagamento } from "../generated/prisma/enums.ts";
import { prisma } from "../lib/prisma.ts";
import { includePadrao } from "../src/controller/agendamento/aceitar_agendamento.ts";
import { notificarPaciente, notificarSecretarias } from "./notification.service.ts";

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

export async function processarExpiracaoReservas() {
  const agora = new Date();

  // Busca agendamentos vencidos ainda em PENDENTE_PAGAMENTO
  const vencidos = await prisma.agendamento.findMany({
    where: {
      estado: EstadoAgendamento.PENDENTE_PAGAMENTO,
      expiracaoReserva: {
        lte: agora,
      },
    },
    include: includePadrao
  });

  if (vencidos.length === 0) return;

  for (const agendamento of vencidos) {
    // Atualiza o agendamento de forma atômica apenas se ainda estiver PENDENTE_PAGAMENTO
    const atualizado = await prisma.agendamento.updateMany({
      where: {
        agendamento_id: agendamento.agendamento_id,
        estado: EstadoAgendamento.PENDENTE_PAGAMENTO,
      },
      data: {
        estado: EstadoAgendamento.EXPIRADO,
      },
    });

    // Garante que apenas uma execução processe este agendamento (evita notificações duplicadas)
    if (atualizado.count === 0) continue;

    await prisma.pagamento.updateMany({
      where: {
        agendamento_id: agendamento.agendamento_id,
        estado: EstadoPagamento.PENDENTE,
      },
      data: {
        estado: EstadoPagamento.CANCELADO, 
      },
    });

    const dataHoraFormatada = formatarDataHoraAngola(new Date(agendamento.dataInicio));
    const nomePaciente = agendamento.paciente?.user?.nome ?? "Paciente";
    const nomePsicologo = agendamento.psicologo?.user?.nome ?? "psicólogo(a)";
    const pacienteUserId = agendamento.paciente?.user_id ?? agendamento.paciente?.user?.id;

    if (pacienteUserId) {
        await notificarPaciente({destinatario:pacienteUserId, mensagem:`O prazo de 30 minutos para pagamento do agendamento de ${dataHoraFormatada} expirou e o horário foi libertado. Caso ainda deseje atendimento, faça uma nova agendamento.`})
    }

    await notificarSecretarias(
      `A reserva de ${nomePaciente} para o agendamento feito em ${dataHoraFormatada} expirou por falta de pagamento. O horário de ${nomePsicologo} está novamente disponível.`
    );
  }
}

export function iniciarCronExpiracaoReservas(intervaloMs = 30_000) {
  // Executa na subida do servidor e depois em intervalos (ex.: a cada 30s ou 60s)
  processarExpiracaoReservas().catch((err) =>
    console.error("[Cron Expiração] Erro na execução inicial:", err)
  );

  const timer = setInterval(() => {
    processarExpiracaoReservas().catch((err) =>
      console.error("[Cron Expiração] Erro ao processar reservas expiradas:", err)
    );
  }, intervaloMs);

  return timer;
}

