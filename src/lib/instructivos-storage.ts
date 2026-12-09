// Almacenamiento de los PDF de instructivos. Todo el acceso al proveedor
// (hoy Vercel Blob, store privado) pasa por este archivo, para poder cambiarlo
// sin tocar el resto.
import crypto from "crypto";
import { del, get, head, issueSignedToken, presignUrl } from "@vercel/blob";
import { MAX_PDF_BYTES } from "./instructivos";

const PATH_RE = /^instructivos\/[0-9a-f-]{36}\.pdf$/;

export function esRutaValida(pathname: unknown): pathname is string {
  return typeof pathname === "string" && PATH_RE.test(pathname);
}

export async function crearUrlDeSubida() {
  const pathname = `instructivos/${crypto.randomUUID()}.pdf`;
  const limites = { allowedContentTypes: ["application/pdf"], maximumSizeInBytes: MAX_PDF_BYTES };
  const token = await issueSignedToken({
    pathname,
    operations: ["put"],
    validUntil: Date.now() + 15 * 60_000,
    ...limites,
  });
  const { presignedUrl } = await presignUrl(token, {
    operation: "put",
    pathname,
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: false,
    ...limites,
  });
  return { pathname, uploadUrl: presignedUrl };
}

// Lectura para entregar el PDF al navegador. Si el navegador ya tiene la misma
// versión (ETag), devuelve statusCode 304 sin transferir el archivo.
export function abrirArchivo(pathname: string, ifNoneMatch?: string) {
  return get(pathname, { access: "private", ifNoneMatch });
}

export async function leerArchivo(pathname: string): Promise<{ bytes: Uint8Array; tamano: number } | null> {
  const meta = await head(pathname).catch(() => null);
  if (!meta) return null;
  if (meta.size > MAX_PDF_BYTES) return { bytes: new Uint8Array(), tamano: meta.size };
  const res = await get(pathname, { access: "private" });
  if (res?.statusCode !== 200) return null;
  return { bytes: new Uint8Array(await new Response(res.stream).arrayBuffer()), tamano: meta.size };
}

export async function borrarArchivo(pathname: string) {
  await del(pathname).catch(() => {});
}
