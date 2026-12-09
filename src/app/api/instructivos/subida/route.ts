import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { MAX_PDF_BYTES, permisosInstructivos } from "@/lib/instructivos";
import { crearUrlDeSubida } from "@/lib/instructivos-storage";

// Devuelve un link de subida directa al almacenamiento, válido 15 minutos,
// limitado a un único PDF de hasta 20 MB.
export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!permisosInstructivos(session).gestionar) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const { tamano } = await request.json();
  if (typeof tamano !== "number" || tamano <= 0) {
    return NextResponse.json({ error: "Archivo inválido" }, { status: 400 });
  }
  if (tamano > MAX_PDF_BYTES) {
    return NextResponse.json({ error: "El PDF supera los 20 MB" }, { status: 400 });
  }

  try {
    return NextResponse.json(await crearUrlDeSubida());
  } catch {
    return NextResponse.json({ error: "No se pudo preparar la subida" }, { status: 500 });
  }
}
