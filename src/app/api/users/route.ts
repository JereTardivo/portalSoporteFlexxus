import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import bcrypt from "bcryptjs";
import { BCRYPT_ROUNDS, validatePassword } from "@/lib/crypto";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== "admin") {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  try {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        teamId: true,
        diasVacaciones: true,
        team: { select: { id: true, name: true } },
        createdAt: true,
        lockedUntil: true,
        puedeVerInstructivos: true,
        puedeGestionarInstructivos: true,
      },
      orderBy: { name: "asc" },
    });
    return NextResponse.json(users);
  } catch {
    return NextResponse.json({ error: "Error al obtener usuarios" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== "admin") {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  try {
    const { name, email, password, role, teamId, diasVacaciones, puedeVerInstructivos, puedeGestionarInstructivos } = await request.json();
    const weak = validatePassword(password ?? "");
    if (weak) {
      return NextResponse.json({ error: weak }, { status: 400 });
    }
    const hashed = await bcrypt.hash(password, BCRYPT_ROUNDS);

    const user = await prisma.user.create({
      data: {
        name,
        email,
        password: hashed,
        role: role ?? "agent",
        teamId: teamId || null,
        diasVacaciones: diasVacaciones ?? 15,
        puedeVerInstructivos: puedeVerInstructivos === true || puedeGestionarInstructivos === true,
        puedeGestionarInstructivos: puedeGestionarInstructivos === true,
      },
      select: {
        id: true, name: true, email: true, role: true,
        teamId: true, diasVacaciones: true, puedeVerInstructivos: true, puedeGestionarInstructivos: true,
      },
    });
    return NextResponse.json(user);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "";
    if (msg.includes("Unique constraint")) {
      return NextResponse.json({ error: "El email ya está en uso" }, { status: 409 });
    }
    return NextResponse.json({ error: "Error al crear usuario" }, { status: 500 });
  }
}
