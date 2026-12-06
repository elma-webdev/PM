import { prisma } from "../lib/prisma.ts";
import { iovariable, userSockets } from "../src/server.ts";

export interface CreateNotificationInput {
  destinatario: string;
  mensagem: string;
}

export async function notificarPaciente({
  destinatario,
  mensagem,
}: CreateNotificationInput) {
    
const notificacao = await prisma.notificacao.create({
    data: {
      mensagem,
      createdAt: new Date(),
      read:false,
      notificacoes: {
        create: {
          user_id: destinatario,
        },
      },
    },
    include: {
      notificacoes: true,
    },
  });

  const vinculo = notificacao.notificacoes[0];
  const socketId = userSockets[String(destinatario)];

  if (socketId) {
    iovariable.to(socketId).emit("notification", {
      mensagem: notificacao.mensagem,
      createdAt: notificacao.createdAt,
    });
  }

  console.log("Eis aqui a notificacao para o paciente", notificacao)

  return notificacao;
}

export async function notificarPsicologo({
  destinatario,
  mensagem,
}: CreateNotificationInput) {
    
const notificacao = await prisma.notificacao.create({
    data: {
      mensagem,
      createdAt: new Date(),
      read:false,
      notificacoes: {
        create: {
          user_id: destinatario,
        },
      },
    },
    include: {
      notificacoes: {
        include:{
          user:{
            select:{
              nome:true,
              sobrenome:true,
              id:true,
            }
          }
        }
      }
    },
  });

  //const vinculo = notificacao.notificacoes[0];
  const socketId = userSockets[String(destinatario)];

  if (socketId) {
    iovariable.to(socketId).emit("notification", {
      mensagem: notificacao.mensagem,
      createdAt: notificacao.createdAt,
    });
  }

  console.log("Eis aqui a notificacao para o psicologo", notificacao)

  return notificacao;
}


export async function notificarPacientes(mensagem: string) {
 
  const pacientes = await prisma.user.findMany({
    where: {
      role:1, //paciente
    },
  });

  if (pacientes.length === 0) return null;

  // Cria 1 registo de Notificacao ligado a todas as secretárias encontradas
  const notificacao = await prisma.notificacao.create({
    data: {
      mensagem,
      createdAt: new Date(),
      read: false,
      notificacoes: {
        create: pacientes.map((paciente) => ({
          user_id: String(paciente.id)
        })),
      },
    },
    include: {
      notificacoes: true,
    },
  });

  iovariable.to("pacientes").emit("notification", {
    mensagem: notificacao.mensagem,
    createdAt: notificacao.createdAt,
  });

  console.log("Eis a notificacao para pacientes", notificacao)

  return notificacao;
}

export async function notificarSecretarias(mensagem: string) {
 
  const secretarias = await prisma.user.findMany({
    where: {
      role:2, //admin
    },
  });

  if (secretarias.length === 0) return null;

  // Cria 1 registo de Notificacao ligado a todas as secretárias encontradas
  const notificacao = await prisma.notificacao.create({
    data: {
      mensagem,
      createdAt: new Date(),
      read: false,
      notificacoes: {
        create: secretarias.map((sec) => ({
          user_id: String(sec.id)
        })),
      },
    },
    include: {
      notificacoes: true,
    },
  });

  iovariable.to("admins").emit("notification", {
    mensagem: notificacao.mensagem,
    createdAt: notificacao.createdAt,
  });

  console.log("Eis a notificacao para admins/secretarias", notificacao)

  return notificacao;
}