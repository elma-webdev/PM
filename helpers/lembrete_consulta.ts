import { EstadoAgendamento } from "../generated/prisma/enums.ts";
import { prisma } from "../lib/prisma.ts";
import { includePadrao } from "../src/controller/agendamento/aceitar_agendamento.ts";
import { iovariable, userSockets } from "../src/server.ts";


function formatarHoraAngola(data: Date): string {
  return new Intl.DateTimeFormat("pt-AO", {
    timeZone: "Africa/Luanda",
    hour: "2-digit",
    minute: "2-digit",
  }).format(data);
}

export async function processarLembretesPreConsulta() {
  const agora = new Date();
  const limite20Min = new Date(agora.getTime() + 20 * 60 * 1000);

  const consultasProximas = await prisma.agendamento.findMany({
    where: {
      estado: {
        in: [EstadoAgendamento.CONFIRMADO, EstadoAgendamento.REMARCADO],
      },
      lembreteEnviado: false,
      dataInicio: {
        gt: agora,
        lte: limite20Min,
      },
    },
    include: includePadrao
  });

  if (consultasProximas.length === 0) return;

  for (const agendamento of consultasProximas) {
    // Marca lembreteEnviado = true de forma atômica antes de notificar (evita duplicidade)
    const atualizado = await prisma.agendamento.updateMany({
      where: {
        agendamento_id: agendamento.agendamento_id,
        lembreteEnviado: false,
      },
      data: {
        lembreteEnviado: true,
      },
    });

    if (atualizado.count === 0) continue;

    const horaInicio = formatarHoraAngola(new Date(agendamento.dataInicio));
    const nomePsicologo = agendamento.psicologo?.user?.nome ?? "seu psicólogo(a)";
    const pacienteUserId = agendamento.paciente?.user_id ?? agendamento.paciente?.user?.id;

    if (!pacienteUserId) continue;

    const mensagem = `Lembrete: a sua consulta com ${nomePsicologo} começa às ${horaInicio} (em cerca de 20 minutos).`;

    const notificacao = await prisma.notificacao.create({
      data: {
        mensagem,
        createdAt: new Date(),
        read: false,
        notificacoes: {
          create: {
            user_id: pacienteUserId,
          },
        },
      },
      include: {
        notificacoes: true,
      },
    });

    const socketId = userSockets[String(pacienteUserId)];
    if (socketId) {
      iovariable.to(socketId).emit("notification", {
        mensagem: notificacao.mensagem,
        createdAt: notificacao.createdAt,
      });
    }
  }
}

export function iniciarCronsAgendamento(intervaloMs = 60_000) {
  const executarTarefas = async () => {
    try {
      await processarLembretesPreConsulta();
    } catch (err) {
      console.error("[Cron Lembrete] Erro:", err);
    }
  };

  executarTarefas();
  return setInterval(executarTarefas, intervaloMs);
}