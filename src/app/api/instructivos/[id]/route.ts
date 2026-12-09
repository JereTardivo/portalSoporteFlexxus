import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { SELECT_INSTRUCTIVO, permisosInstructivos, validarDatos } from "@/lib/instructivos";
import { indexar, procesarSubida } from "@/lib/instructivos-indice";
import { borrarArchivo, esRutaValida } from "@/lib/instructivos-storage";

export const maxDuration = 60;

// Edita los datos y, si se envía pathname, reemplaza el PDF y lo reindexa.
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!permisosInstructivos(session).gestionar) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const { id } = await params;
  const body = await request.json();
  const nuevoArchivo: string | null = body.pathname ?? null;
  if (nuevoArchivo !== null && !esRutaValida(nuevoArchivo)) {
    return NextResponse.json({ error: "Archivo inválido" }, { status: 400 });
  }
  const descartar = async (error: string, status: number) => {
    if (nuevoArchivo) await borrarArchivo(nuevoArchivo);
    return NextResponse.json({ error }, { status });
  };

  const actual = await prisma.instructivo.findUnique({ where: { id }, select: { archivo: true } });
  if (!actual) return descartar("Instructivo inexistente", 404);
  const validacion = validarDatos(body);
  if ("error" in validacion) return descartar(validacion.error, 400);

  let archivo = {};
  let paginas: string[] | undefined;
  if (nuevoArchivo) {
    const pdf = await procesarSubida(nuevoArchivo);
    if ("error" in pdf) return NextResponse.json({ error: pdf.error }, { status: 400 });
    archivo = {
      archivo: nuevoArchivo,
      nombreArchivo: typeof body.nombreArchivo === "string" ? body.nombreArchivo.slice(0, 200) : "instructivo.pdf",
      tamano: pdf.tamano,
      paginas: pdf.totalPages,
      sinTexto: pdf.sinTexto,
    };
    paginas = pdf.paginas;
  }

  try {
    await prisma.instructivo.update({ where: { id }, data: { ...validacion.datos, ...archivo } });
    await indexar(id, paginas);
  } catch {
    return descartar("Error al guardar el instructivo", 500);
  }
  if (nuevoArchivo) await borrarArchivo(actual.archivo);

  return NextResponse.json(await prisma.instructivo.findUnique({ where: { id }, select: SELECT_INSTRUCTIVO }));
}

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!permisosInstructivos(session).gestionar) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const { id } = await params;
  const instructivo = await prisma.instructivo.findUnique({ where: { id }, select: { archivo: true } });
  if (!instructivo) return NextResponse.json({ error: "Instructivo inexistente" }, { status: 404 });

  await prisma.instructivo.delete({ where: { id } });
  await borrarArchivo(instructivo.archivo);
  return NextResponse.json({ ok: true });
}
