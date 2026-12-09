import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import bcrypt from "bcryptjs";
import { BCRYPT_ROUNDS, validatePassword } from "@/lib/crypto";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== "admin") {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  try {
    const { name, email, password, role, teamId, diasVacaciones, puedeVerInstructivos, puedeGestionarInstructivos } = await request.json();
    const data: Record<string, unknown> = { name, email, role, teamId: teamId || null, diasVacaciones };
    if (typeof puedeGestionarInstructivos === "boolean") data.puedeGestionarInstructivos = puedeGestionarInstructivos;
    if (typeof puedeVerInstructivos === "boolean") data.puedeVerInstructivos = puedeVerInstructivos || puedeGestionarInstructivos === true;
    if (password) {
      const weak = validatePassword(password);
      if (weak) {
        return NextResponse.json({ error: weak }, { status: 400 });
      }
      data.password = await bcrypt.hash(password, BCRYPT_ROUNDS);
    }

    const user = await prisma.user.update({
      where: { id: (await params).id },
      data,
      select: { id: true, name: true, email: true, role: true, teamId: true, diasVacaciones: true, puedeVerInstructivos: true, puedeGestionarInstructivos: true },
    });
    return NextResponse.json(user);
  } catch {
    return NextResponse.json({ error: "Error al actualizar usuario" }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== "admin") {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  if ((await params).id === session.user.id) {
    return NextResponse.json({ error: "No podés eliminarte a vos mismo" }, { status: 400 });
  }

  try {
    await prisma.user.delete({ where: { id: (await params).id } });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Error al eliminar usuario" }, { status: 500 });
  }
}
