import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { MODULOS_INSTRUCTIVOS, SELECT_INSTRUCTIVO, permisosInstructivos, validarDatos } from "@/lib/instructivos";
import { buscar, indexar, procesarSubida } from "@/lib/instructivos-indice";
import { borrarArchivo, esRutaValida } from "@/lib/instructivos-storage";

export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!permisosInstructivos(session).ver) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") ?? "").trim().slice(0, 200);
  const moduloParam = searchParams.get("modulo");
  const modulo = moduloParam && (MODULOS_INSTRUCTIVOS as readonly string[]).includes(moduloParam) ? moduloParam : null;

  if (q.length < 2) {
    const instructivos = await prisma.instructivo.findMany({
      where: modulo ? { modulo } : {},
      select: SELECT_INSTRUCTIVO,
      orderBy: [{ modulo: "asc" }, { titulo: "asc" }],
    });
    return NextResponse.json(instructivos);
  }

  const resultados = await buscar(q, modulo);
  const porId = new Map(
    (await prisma.instructivo.findMany({ where: { id: { in: resultados.map((r) => r.id) } }, select: SELECT_INSTRUCTIVO })).map(
      (i) => [i.id, i]
    )
  );
  return NextResponse.json(
    resultados.flatMap((r) => (porId.has(r.id) ? [{ ...porId.get(r.id)!, pagina: r.pagina, fragmento: r.fragmento }] : []))
  );
}

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!permisosInstructivos(session).gestionar) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const body = await request.json();
  if (!esRutaValida(body.pathname)) {
    return NextResponse.json({ error: "Archivo inválido" }, { status: 400 });
  }
  const validacion = validarDatos(body);
  if ("error" in validacion) {
    await borrarArchivo(body.pathname);
    return NextResponse.json({ error: validacion.error }, { status: 400 });
  }

  const pdf = await procesarSubida(body.pathname);
  if ("error" in pdf) return NextResponse.json({ error: pdf.error }, { status: 400 });

  try {
    const { id } = await prisma.instructivo.create({
      data: {
        ...validacion.datos,
        archivo: body.pathname,
        nombreArchivo: typeof body.nombreArchivo === "string" ? body.nombreArchivo.slice(0, 200) : "instructivo.pdf",
        tamano: pdf.tamano,
        paginas: pdf.totalPages,
        sinTexto: pdf.sinTexto,
        subidoPorId: session!.user.id,
      },
      select: { id: true },
    });
    await indexar(id, pdf.paginas);
    return NextResponse.json(await prisma.instructivo.findUnique({ where: { id }, select: SELECT_INSTRUCTIVO }), { status: 201 });
  } catch {
    await borrarArchivo(body.pathname);
    return NextResponse.json({ error: "Error al guardar el instructivo" }, { status: 500 });
  }
}
