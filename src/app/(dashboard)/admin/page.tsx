"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";

interface Team {
  id: string;
  name: string;
}

interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  teamId: string | null;
  diasVacaciones: number;
  lockedUntil?: string | null;
  puedeVerInstructivos?: boolean;
  puedeGestionarInstructivos?: boolean;
  team?: { id: string; name: string } | null;
}

interface CupoVacaciones {
  id: string;
  year: number;
  dias: number;
}

const EMPTY_FORM = {
  name: "",
  email: "",
  password: "",
  role: "agent",
  teamId: "",
  diasVacaciones: 15,
  puedeVerInstructivos: false,
  puedeGestionarInstructivos: false,
};

export default function AdminPage() {
  const { data: session } = useSession();
  const router = useRouter();

  const [users, setUsers] = useState<User[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");

  // ── Cupos de vacaciones por año (renovación anual) ──
  const [cupos, setCupos] = useState<CupoVacaciones[]>([]);
  const [cuposLoading, setCuposLoading] = useState(false);
  const [newCupoYear, setNewCupoYear] = useState(new Date().getFullYear() + 1);
  const [newCupoDias, setNewCupoDias] = useState(15);
  const [savingCupo, setSavingCupo] = useState(false);
  const [cupoError, setCupoError] = useState("");

  // ── Rotación de claves iniciales (seed) ──
  const [showRotate, setShowRotate] = useState(false);
  const [rotateOld, setRotateOld] = useState("flexxus2024");
  const [rotateChecking, setRotateChecking] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [rotatePreview, setRotatePreview] = useState<{ name: string; email: string }[] | null>(null);
  const [rotateResult, setRotateResult] = useState<{ name: string; email: string; newPassword: string }[] | null>(null);
  const [rotateError, setRotateError] = useState("");

  useEffect(() => {
    if (session && session.user.role !== "admin") {
      router.replace("/dashboard");
    }
  }, [session, router]);

  useEffect(() => {
    Promise.all([
      fetch("/api/users").then((r) => r.json()),
      fetch("/api/teams").then((r) => r.json()),
    ]).then(([usersData, teamsData]) => {
      setUsers(usersData);
      setTeams(teamsData);
    }).finally(() => setLoading(false));
  }, []);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(""), 2500);
  }

  function openCreate() {
    setEditingUser(null);
    setForm(EMPTY_FORM);
    setError("");
    setCupos([]);
    setShowModal(true);
  }

  function openEdit(u: User) {
    setEditingUser(u);
    setForm({
      name: u.name,
      email: u.email,
      password: "",
      role: u.role,
      teamId: u.teamId ?? "",
      diasVacaciones: u.diasVacaciones,
      puedeVerInstructivos: u.puedeVerInstructivos ?? false,
      puedeGestionarInstructivos: u.puedeGestionarInstructivos ?? false,
    });
    setError("");
    setCupoError("");
    setNewCupoYear(new Date().getFullYear() + 1);
    setNewCupoDias(u.diasVacaciones);
    setShowModal(true);
    loadCupos(u.id);
  }

  function loadCupos(userId: string) {
    setCuposLoading(true);
    fetch(`/api/users/${userId}/cupos-vacaciones`)
      .then((r) => r.json())
      .then((data: CupoVacaciones[]) => setCupos(Array.isArray(data) ? data : []))
      .finally(() => setCuposLoading(false));
  }

  async function saveCupo(year: number, dias: number) {
    if (!editingUser) return;
    setSavingCupo(true);
    setCupoError("");
    const res = await fetch(`/api/users/${editingUser.id}/cupos-vacaciones`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ year, dias }),
    });
    if (res.ok) {
      const updated: CupoVacaciones = await res.json();
      setCupos((prev) => {
        const idx = prev.findIndex((c) => c.year === updated.year);
        const next = idx >= 0 ? prev.map((c) => (c.year === updated.year ? updated : c)) : [...prev, updated];
        return next.sort((a, b) => b.year - a.year);
      });
      showToast(`Cupo ${year} guardado`);
    } else {
      const d = await res.json();
      setCupoError(d.error ?? "Error al guardar el cupo");
    }
    setSavingCupo(false);
  }

  async function deleteCupo(year: number) {
    if (!editingUser) return;
    if (!confirm(`¿Quitar el cupo específico del año ${year}? Volverá a usar el valor por defecto.`)) return;
    const res = await fetch(`/api/users/${editingUser.id}/cupos-vacaciones?year=${year}`, { method: "DELETE" });
    if (res.ok) {
      setCupos((prev) => prev.filter((c) => c.year !== year));
      showToast(`Cupo ${year} eliminado`);
    }
  }

  async function saveUser() {
    setSaving(true);
    setError("");
    const body = { ...form, teamId: form.teamId || null };

    if (editingUser) {
      const res = await fetch(`/api/users/${editingUser.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        const updated: User = await res.json();
        setUsers((prev) => prev.map((u) => (u.id === editingUser.id ? { ...u, ...updated, team: teams.find(t => t.id === updated.teamId) ?? null } : u)));
        showToast("Usuario actualizado");
        setShowModal(false);
      } else {
        const d = await res.json();
        setError(d.error ?? "Error al guardar");
      }
    } else {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        const created: User = await res.json();
        setUsers((prev) => [...prev, { ...created, team: teams.find(t => t.id === created.teamId) ?? null }]);
        showToast("Usuario creado");
        setShowModal(false);
      } else {
        const d = await res.json();
        setError(d.error ?? "Error al crear");
      }
    }
    setSaving(false);
  }

  async function checkRotate() {
    setRotateChecking(true);
    setRotateError("");
    const res = await fetch("/api/users/rotate-passwords", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ oldPassword: rotateOld, dryRun: true }),
    });
    const d = await res.json();
    if (res.ok) setRotatePreview(d.users);
    else setRotateError(d.error ?? "Error al verificar");
    setRotateChecking(false);
  }

  async function runRotate() {
    if (!confirm(`¿Rotar las claves de ${rotatePreview?.length ?? "los"} usuarios afectados? Cada uno recibirá una clave nueva que vas a tener que distribuir.`)) return;
    setRotating(true);
    setRotateError("");
    const res = await fetch("/api/users/rotate-passwords", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ oldPassword: rotateOld }),
    });
    const d = await res.json();
    if (res.ok) {
      setRotateResult(d.users);
      setRotatePreview(null);
    } else {
      setRotateError(d.error ?? "Error al rotar");
    }
    setRotating(false);
  }

  function copyRotated() {
    if (!rotateResult) return;
    const text = rotateResult.map((u) => `${u.name}\t${u.email}\t${u.newPassword}`).join("\n");
    navigator.clipboard.writeText(text);
    showToast("Claves copiadas al portapapeles");
  }

  function isLocked(u: User) {
    return !!u.lockedUntil && new Date(u.lockedUntil) > new Date();
  }

  async function unlockUser(id: string, name: string) {
    const res = await fetch(`/api/users/${id}/unlock`, { method: "POST" });
    if (res.ok) {
      setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, lockedUntil: null } : u)));
      showToast(`${name} desbloqueado`);
    }
  }

  async function deleteUser(id: string, name: string) {
    if (!confirm(`¿Eliminar al usuario "${name}"? Esta acción no se puede deshacer.`)) return;
    const res = await fetch(`/api/users/${id}`, { method: "DELETE" });
    if (res.ok) {
      setUsers((prev) => prev.filter((u) => u.id !== id));
      showToast("Usuario eliminado");
    }
  }

  if (session?.user?.role !== "admin") return null;

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">Gestión de Usuarios</h1>
          <p className="text-slate-500 dark:text-slate-400 mt-1 text-sm">Administrá los agentes y sus configuraciones</p>
        </div>
        <div className="flex items-center gap-2">
          {session?.user?.email === "jeremiast@flexxus.com.ar" && (
          <button
            onClick={() => { setShowRotate(true); setRotatePreview(null); setRotateResult(null); setRotateError(""); }}
            className="flex items-center gap-2 border border-amber-300 text-amber-700 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-400 dark:hover:bg-amber-900/20 text-sm font-semibold px-4 py-2 rounded-lg transition"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
            </svg>
            Rotar claves iniciales
          </button>
          )}
          <button
            onClick={openCreate}
            className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-4 py-2 rounded-lg transition"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            Nuevo usuario
          </button>
        </div>
      </div>

      {loading ? (
        <div className="text-center py-12 text-slate-400">Cargando usuarios...</div>
      ) : (
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="px-5 py-3 text-left font-semibold text-slate-600 dark:text-slate-300">Nombre</th>
                <th className="px-5 py-3 text-left font-semibold text-slate-600 dark:text-slate-300">Email</th>
                <th className="px-5 py-3 text-left font-semibold text-slate-600 dark:text-slate-300">Rol</th>
                <th className="px-5 py-3 text-left font-semibold text-slate-600 dark:text-slate-300">Equipo</th>
                <th className="px-5 py-3 text-center font-semibold text-slate-600 dark:text-slate-300">Días Vac.</th>
                <th className="px-5 py-3 text-right font-semibold text-slate-600 dark:text-slate-300">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-b border-slate-100 dark:border-slate-700 last:border-0 hover:bg-slate-50 dark:hover:bg-slate-700/40">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-full bg-blue-100 flex items-center justify-center text-xs font-bold text-blue-700">
                        {u.name.charAt(0)}
                      </div>
                      <span className="font-medium text-slate-800 dark:text-slate-100">{u.name}</span>
                      {isLocked(u) && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-400" title={`Bloqueado hasta las ${new Date(u.lockedUntil!).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })}`}>
                          Bloqueado
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{u.email}</td>
                  <td className="px-5 py-3">
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${u.role === "admin" ? "bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-400" : "bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300"}`}>
                      {u.role === "admin" ? "Admin" : "Agente"}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{u.team?.name ?? <span className="text-slate-400 italic">Sin equipo</span>}</td>
                  <td className="px-5 py-3 text-center">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">{u.diasVacaciones}</span>
                  </td>
                  <td className="px-5 py-3 text-right">
                    {isLocked(u) && (
                      <button
                        onClick={() => unlockUser(u.id, u.name)}
                        className="p-1.5 text-red-500 hover:text-green-600 hover:bg-green-50 rounded-lg transition mr-1"
                        title="Desbloquear"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 11V7a4 4 0 118 0m-4 8v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2z" />
                        </svg>
                      </button>
                    )}
                    <button
                      onClick={() => openEdit(u)}
                      className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition mr-1"
                      title="Editar"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                      </svg>
                    </button>
                    {u.id !== session?.user?.id && (
                      <button
                        onClick={() => deleteUser(u.id, u.name)}
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                        title="Eliminar"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-md">
            <div className="flex items-center justify-between p-5 border-b dark:border-slate-700">
              <h3 className="font-bold text-slate-800 dark:text-slate-100">{editingUser ? "Editar usuario" : "Nuevo usuario"}</h3>
              <button onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-600">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Nombre completo</label>
                <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Email</label>
                <input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Contraseña {editingUser && <span className="text-slate-400 dark:text-slate-500 font-normal">(dejar vacío para no cambiar)</span>}
                </label>
                <input type="password" value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                  placeholder={editingUser ? "••••••••" : "Contraseña inicial"}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Rol</label>
                  <select value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                    <option value="agent">Agente</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Días de vacaciones</label>
                  <input type="number" min={0} max={60} value={form.diasVacaciones}
                    onChange={(e) => setForm((f) => ({ ...f, diasVacaciones: parseInt(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                  <p className="text-[11px] text-slate-400 mt-1">Valor por defecto para años sin un cupo propio (ver abajo)</p>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Equipo</label>
                <select value={form.teamId} onChange={(e) => setForm((f) => ({ ...f, teamId: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                  <option value="">Sin equipo</option>
                  {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Instructivos</label>
                {form.role === "admin" ? (
                  <p className="text-[11px] text-slate-400">Los admins pueden ver y gestionar instructivos siempre.</p>
                ) : (
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                      <input type="checkbox" checked={form.puedeVerInstructivos || form.puedeGestionarInstructivos}
                        disabled={form.puedeGestionarInstructivos}
                        onChange={(e) => setForm((f) => ({ ...f, puedeVerInstructivos: e.target.checked }))} />
                      Ver instructivos
                    </label>
                    <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                      <input type="checkbox" checked={form.puedeGestionarInstructivos}
                        onChange={(e) => setForm((f) => ({ ...f, puedeGestionarInstructivos: e.target.checked, puedeVerInstructivos: f.puedeVerInstructivos || e.target.checked }))} />
                      Gestionar instructivos <span className="text-[11px] text-slate-400">(subir, editar y borrar)</span>
                    </label>
                  </div>
                )}
              </div>

              {/* Cupos de vacaciones por año — renovación anual sin afectar años anteriores */}
              {editingUser && (
                <div className="border-t border-slate-100 dark:border-slate-700 pt-4">
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Cupo de vacaciones por año</label>
                  <p className="text-[11px] text-slate-400 mb-2">
                    Para renovar las vacaciones (ej. cada octubre), agregá el cupo del año siguiente. Los años anteriores y los días ya marcados no se modifican.
                  </p>

                  {cuposLoading ? (
                    <p className="text-xs text-slate-400 py-1">Cargando cupos...</p>
                  ) : (
                    <>
                      {cupos.length > 0 && (
                        <div className="space-y-1.5 mb-3">
                          {cupos.map((c) => (
                            <div key={c.year} className="flex items-center justify-between bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5">
                              <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{c.year}</span>
                              <div className="flex items-center gap-2">
                                <span className="text-sm text-slate-600 dark:text-slate-300">{c.dias} días</span>
                                <button
                                  type="button"
                                  onClick={() => deleteCupo(c.year)}
                                  className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition"
                                  title="Quitar cupo de este año"
                                >
                                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                  </svg>
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex items-end gap-2">
                        <div>
                          <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Año</label>
                          <input type="number" value={newCupoYear}
                            onChange={(e) => setNewCupoYear(parseInt(e.target.value) || new Date().getFullYear())}
                            className="w-24 px-2 py-1.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Días</label>
                          <input type="number" min={0} max={60} value={newCupoDias}
                            onChange={(e) => setNewCupoDias(parseInt(e.target.value) || 0)}
                            className="w-20 px-2 py-1.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                        </div>
                        <button
                          type="button"
                          disabled={savingCupo}
                          onClick={() => saveCupo(newCupoYear, newCupoDias)}
                          className="px-3 py-1.5 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg"
                        >
                          {savingCupo ? "Guardando..." : "Guardar cupo"}
                        </button>
                      </div>
                      {cupoError && <p className="text-xs text-red-600 mt-1.5">{cupoError}</p>}
                    </>
                  )}
                </div>
              )}

              {error && (
                <div className="text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-sm">{error}</div>
              )}
            </div>
            <div className="flex justify-end gap-2 p-5 border-t dark:border-slate-700">
              <button onClick={() => setShowModal(false)} className="px-4 py-2 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50">
                Cancelar
              </button>
              <button
                onClick={saveUser}
                disabled={saving || !form.name || !form.email || (!editingUser && !form.password)}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg"
              >
                {saving ? "Guardando..." : "Guardar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal rotación de claves */}
      {showRotate && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-lg">
            <div className="flex items-center justify-between p-5 border-b dark:border-slate-700">
              <h3 className="font-bold text-slate-800 dark:text-slate-100">Rotar claves iniciales</h3>
              <button onClick={() => setShowRotate(false)} className="text-slate-400 hover:text-slate-600">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {!rotateResult ? (
              <>
                <div className="p-5 space-y-4">
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    Detecta los usuarios que siguen usando la clave inicial y les genera una clave aleatoria nueva.
                    Los usuarios que ya la cambiaron no se tocan.
                  </p>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Clave vieja a detectar</label>
                    <input value={rotateOld} onChange={(e) => { setRotateOld(e.target.value); setRotatePreview(null); }}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                  </div>

                  {rotatePreview && (
                    <div className="border border-slate-200 dark:border-slate-700 rounded-lg">
                      <p className="px-3 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 border-b dark:border-slate-700">
                        {rotatePreview.length === 0
                          ? "Ningún usuario sigue usando esa clave"
                          : `${rotatePreview.length} usuario${rotatePreview.length === 1 ? "" : "s"} afectado${rotatePreview.length === 1 ? "" : "s"}`}
                      </p>
                      {rotatePreview.length > 0 && (
                        <ul className="max-h-48 overflow-y-auto px-3 py-2 text-sm text-slate-600 dark:text-slate-300 space-y-0.5">
                          {rotatePreview.map((u) => <li key={u.email}>{u.name} <span className="text-slate-400">({u.email})</span></li>)}
                        </ul>
                      )}
                    </div>
                  )}

                  {rotateError && (
                    <div className="text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-sm">{rotateError}</div>
                  )}
                </div>
                <div className="flex justify-end gap-2 p-5 border-t dark:border-slate-700">
                  <button onClick={checkRotate} disabled={rotateChecking || !rotateOld}
                    className="px-4 py-2 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50">
                    {rotateChecking ? "Verificando..." : "Ver afectados"}
                  </button>
                  <button onClick={runRotate} disabled={rotating || !rotateOld || rotatePreview === null || rotatePreview.length === 0}
                    className="px-5 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg">
                    {rotating ? "Rotando..." : "Ejecutar rotación"}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="p-5 space-y-4">
                  <div className="text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-sm dark:text-amber-300 dark:bg-amber-900/20 dark:border-amber-800">
                    Se rotaron {rotateResult.length} claves. <strong>Guardá esta lista ahora</strong>: por seguridad no se puede volver a consultar.
                  </div>
                  <div className="border border-slate-200 dark:border-slate-700 rounded-lg max-h-64 overflow-y-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 dark:bg-slate-900/50 sticky top-0">
                        <tr>
                          <th className="px-3 py-2 text-left font-semibold text-slate-600 dark:text-slate-300">Nombre</th>
                          <th className="px-3 py-2 text-left font-semibold text-slate-600 dark:text-slate-300">Email</th>
                          <th className="px-3 py-2 text-left font-semibold text-slate-600 dark:text-slate-300">Nueva clave</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rotateResult.map((u) => (
                          <tr key={u.email} className="border-t border-slate-100 dark:border-slate-700">
                            <td className="px-3 py-1.5 text-slate-800 dark:text-slate-100">{u.name}</td>
                            <td className="px-3 py-1.5 text-slate-600 dark:text-slate-300">{u.email}</td>
                            <td className="px-3 py-1.5 font-mono text-slate-800 dark:text-slate-100">{u.newPassword}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                <div className="flex justify-end gap-2 p-5 border-t dark:border-slate-700">
                  <button onClick={copyRotated}
                    className="px-4 py-2 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50">
                    Copiar todo
                  </button>
                  <button onClick={() => setShowRotate(false)}
                    className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg">
                    Cerrar
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-6 right-6 bg-green-600 text-white px-5 py-3 rounded-xl shadow-lg text-sm font-medium">
          ✓ {toast}
        </div>
      )}
    </div>
  );
}
