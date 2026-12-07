import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { BCRYPT_ROUNDS } from "@/lib/crypto";

const ROTATION_ADMIN_EMAIL = "jeremiast@flexxus.com.ar";

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== "admin" || session.user.email !== ROTATION_ADMIN_EMAIL) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const { oldPassword, dryRun } = await request.json();
  if (!oldPassword) {
    return NextResponse.json({ error: "Indicá la clave vieja a detectar" }, { status: 400 });
  }

  try {
    const users = await prisma.user.findMany({
      select: { id: true, name: true, email: true, password: true },
      orderBy: { name: "asc" },
    });

    const affected: Array<{ name: string; email: string; newPassword?: string }> = [];

    for (const user of users) {
      const matches = await bcrypt.compare(oldPassword, user.password);
      if (!matches) continue;

      if (dryRun) {
        affected.push({ name: user.name, email: user.email });
        continue;
      }

      const newPassword = crypto.randomBytes(9).toString("base64url");
      const hashed = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
      await prisma.user.update({
        where: { id: user.id },
        data: { password: hashed },
      });
      affected.push({ name: user.name, email: user.email, newPassword });
    }

    return NextResponse.json({ count: affected.length, users: affected });
  } catch {
    return NextResponse.json({ error: "Error al rotar claves" }, { status: 500 });
  }
}
