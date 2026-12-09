import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { permisosInstructivos } from "@/lib/instructivos";
import { abrirArchivo } from "@/lib/instructivos-storage";

// Verifica el permiso y entrega el PDF en streaming para verlo en el navegador.
// Para abrirlo en una página, el link agrega #page=N.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!permisosInstructivos(session).ver) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const instructivo = await prisma.instructivo.findUnique({
    where: { id: (await params).id },
    select: { archivo: true, nombreArchivo: true },
  });
  if (!instructivo) return NextResponse.json({ error: "Instructivo inexistente" }, { status: 404 });

  const result = await abrirArchivo(instructivo.archivo, request.headers.get("if-none-match") ?? undefined);
  if (!result) return NextResponse.json({ error: "Archivo no encontrado" }, { status: 404 });

  const headers = { ETag: result.blob.etag, "Cache-Control": "private, no-cache" };
  if (result.statusCode === 304) return new NextResponse(null, { status: 304, headers });

  return new NextResponse(result.stream, {
    headers: {
      ...headers,
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(instructivo.nombreArchivo)}`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
