import { Prisma } from "@prisma/client";
import { extractText, getDocumentProxy } from "unpdf";
import { prisma } from "./db";
import { MARCA_FIN, MARCA_INICIO, MAX_PDF_BYTES } from "./instructivos";
import { borrarArchivo, leerArchivo } from "./instructivos-storage";

export function esPdf(bytes: Uint8Array) {
  return Buffer.from(bytes.subarray(0, 5)).toString("latin1") === "%PDF-";
}

export async function extraerTexto(bytes: Uint8Array) {
  const pdf = await getDocumentProxy(bytes);
  const { totalPages, text } = await extractText(pdf, { mergePages: false });
  const paginas = text.map((t) => t.replace(/\u0000/g, "").replace(/\s+/g, " ").trim());
  const caracteres = paginas.reduce((n, t) => n + t.length, 0);
  return { totalPages, paginas, sinTexto: caracteres < 50 };
}

// Reemplaza el texto indexado de un instructivo y recalcula los vectores de búsqueda.
// Título y palabras clave pesan más (A) que el módulo (B) y el contenido (C).
export async function indexar(instructivoId: string, paginas?: string[]) {
  await prisma.$transaction([
    ...(paginas
      ? [
          prisma.instructivoPagina.deleteMany({ where: { instructivoId } }),
          prisma.instructivoPagina.createMany({
            data: paginas.map((texto, i) => ({ instructivoId, pagina: i + 1, texto })).filter((p) => p.texto),
          }),
          prisma.$executeRaw`UPDATE "InstructivoPagina" SET tsv = setweight(to_tsvector('es_unaccent', texto), 'C') WHERE "instructivoId" = ${instructivoId}`,
        ]
      : []),
    prisma.$executeRaw`
      UPDATE "Instructivo" SET tsv =
        setweight(to_tsvector('es_unaccent', titulo), 'A') ||
        setweight(to_tsvector('es_unaccent', coalesce("palabrasClave", '')), 'A') ||
        setweight(to_tsvector('es_unaccent', modulo), 'B')
      WHERE id = ${instructivoId}`,
  ]);
}

export interface ResultadoBusqueda {
  id: string;
  pagina: number | null;
  fragmento: string | null;
}

// Devuelve el mejor resultado por instructivo: la página más relevante y un
// fragmento con los términos marcados entre MARCA_INICIO / MARCA_FIN.
// Primero exige todos los términos; si no hay resultados, acepta cualquiera.
export async function buscar(consulta: string, modulo: string | null): Promise<ResultadoBusqueda[]> {
  for (const modo of ["todos", "alguno"] as const) {
    const q =
      modo === "todos"
        ? Prisma.sql`plainto_tsquery('es_unaccent', ${consulta})`
        : Prisma.sql`replace(plainto_tsquery('es_unaccent', ${consulta})::text, '&', '|')::tsquery`;
    const filas = await prisma.$queryRaw<ResultadoBusqueda[]>`
      WITH q AS (SELECT ${q} AS q),
      hits AS (
        SELECT i.id, p.pagina, p.texto,
               ts_rank(coalesce(p.tsv, ''::tsvector) || coalesce(i.tsv, ''::tsvector), q.q) AS rank
        FROM "Instructivo" i
        LEFT JOIN "InstructivoPagina" p ON p."instructivoId" = i.id
        CROSS JOIN q
        WHERE (coalesce(p.tsv, ''::tsvector) || coalesce(i.tsv, ''::tsvector)) @@ q.q
          AND (${modulo}::text IS NULL OR i.modulo = ${modulo})
      ),
      mejor AS (
        SELECT DISTINCT ON (id) id, pagina, texto, rank FROM hits ORDER BY id, rank DESC
      )
      SELECT m.id, m.pagina,
             CASE WHEN m.texto IS NULL THEN NULL ELSE ts_headline('es_unaccent', m.texto, q.q,
               ${`StartSel=${MARCA_INICIO}, StopSel=${MARCA_FIN}, MaxFragments=2, MinWords=8, MaxWords=22, FragmentDelimiter=" … "`}) END AS fragmento
      FROM mejor m CROSS JOIN q
      ORDER BY m.rank DESC
      LIMIT 50`;
    if (filas.length || modo === "alguno") return filas;
  }
  return [];
}

// Valida el PDF recién subido al almacenamiento y extrae su texto.
// Si no es válido, lo borra y devuelve el motivo.
export async function procesarSubida(pathname: string) {
  const archivo = await leerArchivo(pathname);
  const rechazar = async (error: string) => {
    await borrarArchivo(pathname);
    return { error } as const;
  };
  if (!archivo) return rechazar("No se encontró el archivo subido");
  if (archivo.tamano > MAX_PDF_BYTES) return rechazar("El PDF supera los 20 MB");
  if (!esPdf(archivo.bytes)) return rechazar("El archivo no es un PDF válido");
  try {
    return { tamano: archivo.tamano, ...(await extraerTexto(archivo.bytes)) };
  } catch {
    return rechazar("No se pudo leer el PDF (¿está dañado o protegido con contraseña?)");
  }
}
