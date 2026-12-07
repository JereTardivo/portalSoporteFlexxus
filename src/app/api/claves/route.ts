import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function calcularClaves(usuario: string, fecha: Date) {
  const diaNum = fecha.getDate();
  const mesNum = fecha.getMonth() + 1;
  const anioNum = fecha.getFullYear();

  const diaStr = pad2(diaNum);
  const mesStr = pad2(mesNum);
  const anioStr = String(anioNum);

  const sumaDiaMes = diaNum + mesNum;
  const userUpper = usuario.toUpperCase();

  const claveNueva = `${anioStr}*${sumaDiaMes}*${userUpper}`;

  const sumaTotal = diaNum + mesNum + anioNum;
  const claveActual = `${sumaTotal}!${userUpper}`;

  const primeraLetra = userUpper.charAt(0);
  const ultimaLetra = userUpper.charAt(userUpper.length - 1);
  const claveVieja = `${ultimaLetra}${primeraLetra}${mesStr}${diaStr}X${sumaDiaMes}`;

  return { nueva: claveNueva, actual: claveActual, vieja: claveVieja };
}

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const { usuario, fecha } = await request.json();
  const user = typeof usuario === "string" ? usuario.trim() : "";
  const match = typeof fecha === "string" ? fecha.match(/^(\d{4})-(\d{2})-(\d{2})$/) : null;
  if (!user || user.length > 50 || !match) {
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  }

  const [, y, m, d] = match.map(Number);
  const claves = calcularClaves(user, new Date(y, m - 1, d));
  return NextResponse.json(claves, { headers: { "Cache-Control": "no-store" } });
}
