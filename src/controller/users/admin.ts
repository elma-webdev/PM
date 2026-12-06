import { Request, Response } from "express";
import { prisma } from "../../../lib/prisma.js";
import { createLog } from "../../../utils/fcuntion.log.js";
import { ApiError, Conflict } from "../../error-handler/api-error.js";
import { createHash } from "node:crypto";
import { userSchema } from "./types/types.users.js";
import z from "zod";
import { uploadToSupabase } from "../../provider/supabase.file.ts";

export async function createAdmin(
  req: Request,
  res: Response,
): Promise<any> {
  try {


    if (req.body.user && typeof req.body.user === "string") {
      req.body.user = JSON.parse(req.body.user);
    }
    const users = userSchema.safeParse(req.body);

    if (!users.success) {
          return res.status(400).json({
            message: "Erro de validação.",
            errors: z.flattenError(users.error).fieldErrors,
          });
        }
    const { nome, email, password, sobrenome, photo } = users.data;

    const doesUserExist = await prisma.user.findFirst({
      where: {
        email: email,
      },
    });

    if (doesUserExist) {
      throw new Conflict("Usuário já cadastrado no sistema.");
    }

     const file: any = req.file;
        let image = null;
        if (file) {
          image = await uploadToSupabase(file);
        }

    const hashPassword = createHash("sha256").update(password).digest("hex");
    const user = await prisma.user.create({
      data: {
        email,
        password: hashPassword,
        role:2,
        nome,
        photo: image,
        sobrenome,
      },
    });

    console.log(user);
    return res.status(201).json(user);
  }  catch(error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({
          mensagem: "Dados inválidos.",
          erros: error.message
        });
      }
      if (error instanceof ApiError) {
      return res.status(500).json({ message: error.message });
    }
      console.error("Erro ao criar agendamento:", error);
      return res.status(500).json({
        mensagem: "Erro interno ao criar agendamento.",
      });
    }
}
