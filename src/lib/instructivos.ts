import type { Session } from "next-auth";

export const MODULOS_INSTRUCTIVOS = [
  "Archivos",
  "Ventas",
  "Compras",
  "Contabilidad",
  "Fondos",
  "Informes",
  "Stock",
  "RRHH",
  "Producción",
  "Logística y Reparto",
  "RMA / Reparaciones",
  "Usuarios",
  "Calidad",
  "Centro de Costos",
  "Gastos por Proyectos",
] as const;

export const MAX_PDF_BYTES = 20 * 1024 * 1024;

// Delimitan los términos encontrados dentro del fragmento de cada resultado.
export const MARCA_INICIO = "⟦";
export const MARCA_FIN = "⟧";

export function permisosInstructivos(session: Session | null) {
  if (!session) return { ver: false, gestionar: false };
  const admin = session.user.role === "admin";
  const gestionar = admin || session.user.puedeGestionarInstructivos === true;
  return { gestionar, ver: gestionar || session.user.puedeVerInstructivos === true };
}

type DatosInstructivo = { titulo: string; modulo: string; palabrasClave: string | null };

export function validarDatos(body: {
  titulo?: unknown;
  modulo?: unknown;
  palabrasClave?: unknown;
}): { error: string } | { datos: DatosInstructivo } {
  const titulo = typeof body.titulo === "string" ? body.titulo.trim() : "";
  const modulo = typeof body.modulo === "string" ? body.modulo : "";
  const palabrasClave = typeof body.palabrasClave === "string" ? body.palabrasClave.trim() : "";
  if (titulo.length < 3 || titulo.length > 200) return { error: "El título debe tener entre 3 y 200 caracteres" };
  if (!(MODULOS_INSTRUCTIVOS as readonly string[]).includes(modulo)) return { error: "Módulo inválido" };
  if (palabrasClave.length > 300) return { error: "Las palabras clave no pueden superar los 300 caracteres" };
  return { datos: { titulo, modulo, palabrasClave: palabrasClave || null } };
}

export const SELECT_INSTRUCTIVO = {
  id: true,
  titulo: true,
  modulo: true,
  palabrasClave: true,
  nombreArchivo: true,
  tamano: true,
  paginas: true,
  sinTexto: true,
  createdAt: true,
  updatedAt: true,
  subidoPor: { select: { name: true } },
} as const;
