import { prisma } from "../../../lib/prisma.ts";
import { Request, Response } from "express";
import { sendActivationProfileEmail } from "../../provider/transporter.ts";
import { ApiError } from "../../error-handler/api-error.ts";
export async function AcceptPsichologist(
  req: Request,
  res: Response,
): Promise<any> {
  const {user_id} = req.params;
  try {

    const psicologo = await prisma.psicologo.update({
      where: { user_id:String(user_id) },
      data: { status: 1 }
    });

    await sendActivationProfileEmail("psicologo@example.com");

    return res.json(psicologo);
  }  catch(error) {
      if (error instanceof ApiError) {
      return res.status(500).json({ message: error.message });
    }
      console.error("Erro ao criar agendamento:", error);
      return res.status(500).json({
        mensagem: "Erro interno ao criar agendamento.",
      });
    }
}

export async function RejectPsichologist(
  req: Request,
  res: Response,
): Promise<any> {
  const {user_id} = req.params;
  try {

  const psicologo = await prisma.psicologo.update({
      where: { user_id:String(user_id) },
      data: { status: 0 }
    });

    return res.json(psicologo);
  }  catch(error) {
        if (error instanceof ApiError) {
        return res.status(500).json({ message: error.message });
      }
        console.error("Erro ao criar agendamento:", error);
        return res.status(500).json({
          mensagem: "Erro interno ao criar agendamento.",
        });
      }
}


export async function getPsichologistRequest(
  req: Request,
  res: Response,
): Promise<any> {

  try {
      const psicologos = await prisma.psicologo.findMany({
        where: { status: 2 },
        select: {
          user_id: true,
          createdAt: true,
          numero_ordem: true,
          especialidade: true,
          bio: true,
          avaliacao: true,
          user: {
            select: {
              email: true,
              nome: true,
              photo: true,
              sobrenome: true,
            },
          },
        },
      });

    return res.json(psicologos);
  }  catch(error) {
        if (error instanceof ApiError) {
        return res.status(500).json({ message: error.message });
      }
        console.error("Erro ao criar agendamento:", error);
        return res.status(500).json({
          mensagem: "Erro interno ao criar agendamento.",
        });
      }
}