import { prisma } from "../../../lib/prisma.ts";
import { Request, Response } from "express";
import { iovariable, userSockets } from "../../server.ts";
import { ApiError } from "../../error-handler/api-error.ts";

export const CreateNotification = async (
  req: Request,
  res: Response,
): Promise<any> => {
  const { user_id } = req.params;
  const { mensagem } = req.body;

  const notificacao = await prisma.notificacao.create({
    data: {
      mensagem,
      read:false,
      createdAt:new Date(),
      notificacoes: {
        create: {
          user_id:String(user_id)
        }
      },
    },
    include: {
      notificacoes: true,
    },
  });

  iovariable.to(userSockets[String(user_id)]).emit("notification", {
    message: `apenas ${user_id} pode ver essa notificação`,
  });
  return res.status(201).json("ok");
};

export const UnreadNotification = async (
  req: Request,
  res: Response,
): Promise<any> => {

  try{

    const { id } = req.user;
    const notReadNotification = await prisma.userNotificacao.findMany({
      where: {
        user_id: id,
        notificacao: { read: false },
      },
      orderBy: {
        notificacao:{createdAt: "desc"}
      },
      include:{
        notificacao:true
      }
    });
    return res.status(200).json(notReadNotification);
  } catch(error) {
        if (error instanceof ApiError) {
        return res.status(500).json({ message: error.message });
      }
        console.error("Erro ao criar agendamento:", error);
        return res.status(500).json({
          mensagem: "Erro interno ao criar agendamento.",
        });
      }
};

export const ReadNotification = async (
  req: Request,
  res: Response,
): Promise<any> => {


  try{

   const { id } = req.user;
   const ReadNotifation = await prisma.userNotificacao.updateMany({
    where: {
      user_id: id,
      notificacao: {
        read: false,
      },
    },
    data: {
      read: true, // Nota: Se o campo 'read' estiver na tabela 'Notificacao', veja a observação abaixo
    },
  });
    return res.status(200).json("ok");
  } catch(error) {
   
      if (error instanceof ApiError) {
      return res.status(500).json({ message: error.message });
    }
      console.error("Erro ao criar agendamento:", error);
      return res.status(500).json({
        mensagem: "Erro interno ao criar agendamento.",
      });
    }
};

 //const notificacao=await sendNotification({destinatario:agendamento.paciente_id, mensagem:"Agendamento solicitado com sucesso."})