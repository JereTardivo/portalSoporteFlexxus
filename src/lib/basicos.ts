const EQUIPOS_CANONICOS = [
  "Equipo 1",
  "Equipo 2",
  "Equipo 3",
  "Equipo 4",
  "Equipo 5",
  "Equipo Corralón",
];

export function normalizarEquipo(raw: string): string {
  const sinParentesis = raw.replace(/\s*\(.*?\)\s*/g, "").trim();
  const lower = sinParentesis.toLowerCase().replace(/\s+/g, " ");
  const match = EQUIPOS_CANONICOS.find(
    (eq) => eq.toLowerCase() === lower || eq.toLowerCase().replace("ó", "o") === lower.replace("ó", "o")
  );
  return match ?? sinParentesis;
}

export function normalizarEmpresa(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}
