import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { BCRYPT_ROUNDS } from "../src/lib/crypto";

const prisma = new PrismaClient();

// Clave vieja a detectar. Por defecto la del seed original;
// se puede sobreescribir con OLD_SEED_PASSWORD.
const OLD_PASSWORD = process.env.OLD_SEED_PASSWORD ?? "flexxus2024";
const DRY_RUN = process.argv.includes("--dry-run");

function generatePassword(): string {
  return crypto.randomBytes(9).toString("base64url");
}

async function main() {
  const users = await prisma.user.findMany({
    select: { id: true, email: true, name: true, password: true },
    orderBy: { email: "asc" },
  });

  const rotated: Array<{ name: string; email: string; newPassword: string }> = [];

  for (const user of users) {
    const stillUsesSeed = await bcrypt.compare(OLD_PASSWORD, user.password);
    if (!stillUsesSeed) continue;

    if (DRY_RUN) {
      rotated.push({ name: user.name, email: user.email, newPassword: "(sin cambios — dry run)" });
      continue;
    }

    const newPassword = generatePassword();
    const hashed = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    await prisma.user.update({
      where: { id: user.id },
      data: { password: hashed },
    });
    rotated.push({ name: user.name, email: user.email, newPassword });
  }

  if (rotated.length === 0) {
    console.log("Ningún usuario sigue usando la clave del seed. Nada para rotar.");
    return;
  }

  console.log(
    DRY_RUN
      ? `${rotated.length} usuarios siguen usando la clave vieja (dry run, sin cambios):\n`
      : `Se rotaron ${rotated.length} claves. Distribuí cada una de forma segura:\n`
  );
  for (const r of rotated) {
    console.log(`${r.name} <${r.email}>\n  nueva clave: ${r.newPassword}\n`);
  }
  console.log("Recordá pedirles que la cambien desde /perfil al ingresar.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
