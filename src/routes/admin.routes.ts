import { Router } from "express";
import { createAdmin } from "../controller/users/admin.js";
import {ApenasAdmin} from "../controller/logActividade/teste.js";
import { Auth } from "../middleware/Auth.js";
import { getAllUsers } from "../controller/dashboard/users.js";
import { AcceptPsichologist, getPsichologistRequest, RejectPsichologist } from "../controller/_admin/ManagingPsichologistAccess.ts";

import {
  UnreadNotification,
  ReadNotification,
} from "../controller/notificacoes/notificacao.ts";
const adminRouter = Router();


import multer from "multer";
const upload = multer({ storage:multer.memoryStorage() });

adminRouter.post("/admin", upload.single('photo'), createAdmin)
adminRouter.get("/dashboard/users", getAllUsers)
adminRouter.get("/apenasAdmin", Auth, ApenasAdmin)


adminRouter.get("/notification/unread", Auth, UnreadNotification)
adminRouter.patch("/notification/read", Auth, ReadNotification)



adminRouter.patch("/psicologo/:user_id/accept", Auth, AcceptPsichologist )
adminRouter.patch("/psicologo/:user_id/reject", Auth, RejectPsichologist )
adminRouter.get("/psicologo/requests", Auth, getPsichologistRequest)

export {adminRouter};