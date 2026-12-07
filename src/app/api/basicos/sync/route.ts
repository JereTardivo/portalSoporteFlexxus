import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/db";
import { normalizarEmpresa, normalizarEquipo } from "@/lib/basicos";

// Si una sincronización eliminaría más de esta proporción de clientes,
// se rechaza salvo que se envíe force: true (protege contra un SQL roto
// o una base que devuelve datos parciales).
const MAX_DELETE_RATIO = 0.5;

function tokenValido(header: string | null): boolean {
  const expected = process.env.BASICOS_SYNC_TOKEN;
  if (!expected || !header?.startsWith("Bearer ")) return false;
  const a = crypto.createHash("sha256").update(header.slice(7)).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  if (!tokenValido(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const { clientes, dryRun, force } = await request.json();
  if (!Array.isArray(clientes) || clientes.length === 0 || clientes.length > 10000) {
    return NextResponse.json({ error: "Lista de clientes vacía o inválida" }, { status: 400 });
  }

  const entrantes = new Map<string, string>();
  for (const c of clientes) {
    const empresa = typeof c?.empresa === "string" ? normalizarEmpresa(c.empresa) : "";
    const equipo = typeof c?.equipo === "string" ? normalizarEquipo(c.equipo.trim()) : "";
    if (empresa && equipo) entrantes.set(empresa, equipo);
  }
  if (entrantes.size === 0) {
    return NextResponse.json({ error: "Ningún cliente válido (requiere empresa y equipo)" }, { status: 400 });
  }

  const existentes = await prisma.clienteBasico.findMany({
    select: { id: true, empresa: true, equipo: true, _count: { select: { llamadas: true } } },
  });
  const porEmpresa = new Map(existentes.map((e) => [normalizarEmpresa(e.empresa), e]));

  const nuevos = [...entrantes].filter(([empresa]) => !porEmpresa.has(empresa));
  const cambios = [...entrantes].filter(([empresa, equipo]) => {
    const e = porEmpresa.get(empresa);
    return e && e.equipo !== equipo;
  });
  const aEliminar = existentes.filter((e) => !entrantes.has(normalizarEmpresa(e.empresa)));

  const resumen = {
    total: entrantes.size,
    agregadas: nuevos.length,
    actualizadas: cambios.length,
    eliminadas: aEliminar.length,
    detalleEliminadas: aEliminar.map((e) => ({ empresa: e.empresa, equipo: e.equipo, llamadas: e._count.llamadas })),
    detalleAgregadas: nuevos.map(([empresa, equipo]) => ({ empresa, equipo })),
  };

  if (!force && existentes.length >= 10 && aEliminar.length > existentes.length * MAX_DELETE_RATIO) {
    return NextResponse.json(
      {
        error: `Se eliminarían ${aEliminar.length} de ${existentes.length} clientes (más del ${MAX_DELETE_RATIO * 100}%). Revisá el SQL o reenviá con force.`,
        ...resumen,
      },
      { status: 409 }
    );
  }

  if (dryRun) return NextResponse.json({ dryRun: true, ...resumen });

  await prisma.$transaction([
    prisma.clienteBasico.deleteMany({ where: { id: { in: aEliminar.map((e) => e.id) } } }),
    prisma.clienteBasico.createMany({ data: nuevos.map(([empresa, equipo]) => ({ empresa, equipo })) }),
    ...cambios.map(([empresa, equipo]) => prisma.clienteBasico.update({ where: { id: porEmpresa.get(empresa)!.id }, data: { equipo } })),
  ]);

  return NextResponse.json({ dryRun: false, ...resumen });
}
