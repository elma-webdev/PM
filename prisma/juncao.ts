import bcrypt from "bcrypt";
import { prisma } from "../lib/prisma.ts";

async function main() {

    const deleteTable=await prisma.pagamento.deleteMany({})
    //const id_paciente=await prisma.paciente.findMany()
 
    //console.table(id_paciente)
    console.table(deleteTable)
}

main()
  .catch((error) => {
    console.error("Erro ao executar seed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });