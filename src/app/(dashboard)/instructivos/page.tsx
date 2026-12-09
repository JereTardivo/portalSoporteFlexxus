"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { MARCA_FIN, MARCA_INICIO, MAX_PDF_BYTES, MODULOS_INSTRUCTIVOS, permisosInstructivos } from "@/lib/instructivos";

interface Instructivo {
  id: string;
  titulo: string;
  modulo: string;
  palabrasClave: string | null;
  nombreArchivo: string;
  tamano: number;
  paginas: number;
  sinTexto: boolean;
  createdAt: string;
  updatedAt: string;
  subidoPor: { name: string } | null;
  pagina?: number | null;
  fragmento?: string | null;
}

const EMPTY_FORM = { titulo: "", modulo: "", palabrasClave: "" };

function formatMB(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function Fragmento({ texto }: { texto: string }) {
  const partes = texto.split(new RegExp(`(${MARCA_INICIO}[^${MARCA_FIN}]*${MARCA_FIN})`));
  return (
    <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 leading-relaxed">
      …
      {partes.map((p, i) =>
        p.startsWith(MARCA_INICIO) ? (
          <mark key={i} className="bg-amber-100 dark:bg-amber-500/20 text-slate-800 dark:text-amber-200 rounded px-0.5">
            {p.slice(1, -1)}
          </mark>
        ) : (
          <span key={i}>{p}</span>
        )
      )}
      …
    </p>
  );
}

export default function InstructivosPage() {
  const { data: session } = useSession();
  const router = useRouter();
  const permisos = permisosInstructivos(session ?? null);

  const [items, setItems] = useState<Instructivo[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [modulo, setModulo] = useState("");

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Instructivo | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");

  useEffect(() => {
    if (session && !permisos.ver) router.replace("/dashboard");
  }, [session, permisos.ver, router]);

  const cargar = useCallback(() => {
    const params = new URLSearchParams();
    if (q.trim().length >= 2) params.set("q", q.trim());
    if (modulo) params.set("modulo", modulo);
    return fetch(`/api/instructivos?${params}`)
      .then((r) => (r.ok ? r.json() : []))
      .then(setItems)
      .finally(() => setLoading(false));
  }, [q, modulo]);

  useEffect(() => {
    const t = setTimeout(cargar, 300);
    return () => clearTimeout(t);
  }, [cargar]);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(""), 2500);
  }

  function abrirModal(i: Instructivo | null) {
    setEditing(i);
    setForm(i ? { titulo: i.titulo, modulo: i.modulo, palabrasClave: i.palabrasClave ?? "" } : EMPTY_FORM);
    setFile(null);
    setError("");
    setShowModal(true);
  }

  function elegirArchivo(f: File | null) {
    setError("");
    if (f && f.type !== "application/pdf" && !f.name.toLowerCase().endsWith(".pdf")) {
      setError("El archivo tiene que ser un PDF");
      return setFile(null);
    }
    if (f && f.size > MAX_PDF_BYTES) {
      setError(`El PDF pesa ${formatMB(f.size)}; el máximo es 20 MB. Probá comprimirlo.`);
      return setFile(null);
    }
    setFile(f);
  }

  async function guardar() {
    setError("");
    let archivo: { pathname: string; nombreArchivo: string } | null = null;

    if (file) {
      setSaving("Subiendo PDF...");
      const res = await fetch("/api/instructivos/subida", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tamano: file.size }),
      });
      const d = await res.json();
      if (!res.ok) {
        setSaving("");
        return setError(d.error ?? "No se pudo preparar la subida");
      }
      const put = await fetch(d.uploadUrl, { method: "PUT", body: file }).catch(() => null);
      if (!put?.ok) {
        setSaving("");
        return setError("No se pudo subir el archivo. Probá de nuevo.");
      }
      archivo = { pathname: d.pathname, nombreArchivo: file.name };
    }

    setSaving(file ? "Indexando contenido..." : "Guardando...");
    const res = await fetch(editing ? `/api/instructivos/${editing.id}` : "/api/instructivos", {
      method: editing ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, ...archivo }),
    });
    const d = await res.json();
    setSaving("");
    if (!res.ok) return setError(d.error ?? "Error al guardar");

    setShowModal(false);
    showToast(
      d.sinTexto
        ? "Guardado, pero el PDF no tiene texto: solo se va a encontrar por título y palabras clave"
        : editing ? "Instructivo actualizado" : "Instructivo subido"
    );
    cargar();
  }

  async function eliminar(i: Instructivo) {
    if (!confirm(`¿Eliminar el instructivo "${i.titulo}"? Se borra también el PDF.`)) return;
    const res = await fetch(`/api/instructivos/${i.id}`, { method: "DELETE" });
    if (res.ok) {
      setItems((prev) => prev.filter((x) => x.id !== i.id));
      showToast("Instructivo eliminado");
    }
  }

  if (!permisos.ver) return null;

  const buscando = q.trim().length >= 2;
  const grupos = buscando
    ? [["", items] as const]
    : MODULOS_INSTRUCTIVOS.map((m) => [m, items.filter((i) => i.modulo === m)] as const).filter(([, l]) => l.length);

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">Instructivos</h1>
          <p className="text-slate-500 dark:text-slate-400 mt-1 text-sm">Buscá en los instructivos de uso de Flexxus e internos</p>
        </div>
        {permisos.gestionar && (
          <button
            onClick={() => abrirModal(null)}
            className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-4 py-2 rounded-lg transition flex-shrink-0"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            Subir instructivo
          </button>
        )}
      </div>

      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <div className="relative flex-1">
          <svg className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="¿Qué necesitás? Ej: anular factura, alta de cliente, cierre de caja…"
            className="w-full pl-9 pr-3 py-2.5 border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <select
          value={modulo}
          onChange={(e) => setModulo(e.target.value)}
          className="sm:w-56 px-3 py-2.5 border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="">Todos los módulos</option>
          {MODULOS_INSTRUCTIVOS.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
      </div>

      {loading ? (
        <div className="text-center py-12 text-slate-400">Cargando instructivos...</div>
      ) : items.length === 0 ? (
        <div className="text-center py-12 text-slate-400">
          {buscando ? "No se encontraron instructivos para esa búsqueda." : "Todavía no hay instructivos cargados."}
        </div>
      ) : (
        <div className="space-y-6">
          {grupos.map(([nombre, lista]) => (
            <div key={nombre || "resultados"}>
              {nombre && <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">{nombre}</h2>}
              {buscando && <p className="text-xs text-slate-400 mb-2">{lista.length} resultado{lista.length === 1 ? "" : "s"}</p>}
              <div className="space-y-2.5">
                {lista.map((i) => (
                  <div key={i.id} className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm p-4">
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-semibold text-slate-800 dark:text-slate-100">{i.titulo}</h3>
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400">{i.modulo}</span>
                          {i.sinTexto && (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400" title="El PDF no tiene texto seleccionable (¿escaneado?); solo se encuentra por título y palabras clave">
                              Sin texto
                            </span>
                          )}
                        </div>
                        {i.fragmento && <Fragmento texto={i.fragmento} />}
                        <p className="text-[11px] text-slate-400 mt-2">
                          {i.paginas} pág. · {formatMB(i.tamano)} · subido por {i.subidoPor?.name ?? "—"} el {new Date(i.createdAt).toLocaleDateString("es-AR")}
                          {i.palabrasClave && <> · {i.palabrasClave}</>}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 flex-shrink-0">
                        <a
                          href={`/api/instructivos/${i.id}/archivo${i.pagina ? `#page=${i.pagina}` : ""}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-500/20 transition whitespace-nowrap"
                        >
                          {i.pagina ? `Abrir en pág. ${i.pagina}` : "Abrir PDF"}
                        </a>
                        {permisos.gestionar && (
                          <>
                            <button onClick={() => abrirModal(i)} className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition" title="Editar">
                              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                              </svg>
                            </button>
                            <button onClick={() => eliminar(i)} className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition" title="Eliminar">
                              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                              </svg>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-md">
            <div className="flex items-center justify-between p-5 border-b dark:border-slate-700">
              <h3 className="font-bold text-slate-800 dark:text-slate-100">{editing ? "Editar instructivo" : "Subir instructivo"}</h3>
              <button onClick={() => !saving && setShowModal(false)} className="text-slate-400 hover:text-slate-600">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Título / asunto</label>
                <input value={form.titulo} onChange={(e) => setForm((f) => ({ ...f, titulo: e.target.value }))}
                  placeholder="Ej: Cómo anular una factura de venta"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Módulo</label>
                <select value={form.modulo} onChange={(e) => setForm((f) => ({ ...f, modulo: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                  <option value="">Elegí un módulo</option>
                  {MODULOS_INSTRUCTIVOS.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Palabras clave <span className="text-slate-400 font-normal">(opcional)</span>
                </label>
                <input value={form.palabrasClave} onChange={(e) => setForm((f) => ({ ...f, palabrasClave: e.target.value }))}
                  placeholder="Ej: NC, nota de crédito, devolución"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                <p className="text-[11px] text-slate-400 mt-1">Términos que la gente buscaría y que quizás no aparecen en el PDF.</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {editing ? <>Reemplazar PDF <span className="text-slate-400 font-normal">(opcional)</span></> : "Archivo PDF"}
                </label>
                <input type="file" accept="application/pdf,.pdf" onChange={(e) => elegirArchivo(e.target.files?.[0] ?? null)}
                  className="w-full text-sm text-slate-600 dark:text-slate-300 file:mr-3 file:px-3 file:py-1.5 file:rounded-lg file:border-0 file:bg-slate-100 dark:file:bg-slate-700 file:text-slate-700 dark:file:text-slate-200 file:text-sm" />
                <p className="text-[11px] text-slate-400 mt-1">
                  {file ? `${file.name} · ${formatMB(file.size)}` : editing ? `Actual: ${editing.nombreArchivo} · ${formatMB(editing.tamano)}` : "Máximo 20 MB. Mejor exportado desde Word que escaneado."}
                </p>
              </div>
              {error && <div className="text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-sm">{error}</div>}
            </div>
            <div className="flex justify-end gap-2 p-5 border-t dark:border-slate-700">
              <button onClick={() => setShowModal(false)} disabled={!!saving} className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-600 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50">
                Cancelar
              </button>
              <button
                onClick={guardar}
                disabled={!!saving || form.titulo.trim().length < 3 || !form.modulo || (!editing && !file)}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg"
              >
                {saving || "Guardar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-6 right-6 max-w-sm bg-green-600 text-white px-5 py-3 rounded-xl shadow-lg text-sm font-medium">
          ✓ {toast}
        </div>
      )}
    </div>
  );
}
