import type {
  AdminLoginStep, AdminMe, AdminOffer, AdminOrder, OrderStatus, Paged, AdminStats, AdminVet, AuditEntry, ClientDetail, ClientRow, Lead, Note, NoteKind, Offer, PlanId, Source, Stage,
} from "@trazagro/shared";

/**
 * The API of the panel (apps/backend/src/admin.ts). The session lives in this tab only (sessionStorage): closing the
 * tab or the browser signs out, and it expires on the server after 8 hours anyway.
 */
export const API_URL: string = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? "http://localhost:4000" : "");

const KEY = "trazagro.admin";
export const getToken = () => sessionStorage.getItem(KEY);
export const setToken = (t: string | null) => (t ? sessionStorage.setItem(KEY, t) : sessionStorage.removeItem(KEY));

let onExpired: () => void = () => undefined;
export const whenExpired = (fn: () => void) => { onExpired = fn; };

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function call<T>(path: string, init: { method?: string; body?: unknown; auth?: boolean } = {}): Promise<T> {
  if (!API_URL) throw new ApiError(0, "Este panel no tiene servidor configurado (VITE_API_URL)");
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: init.method ?? "GET",
      headers: { ...(init.body !== undefined ? { "content-type": "application/json" } : {}), ...(init.auth !== false && token ? { authorization: `Bearer ${token}` } : {}) },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Sin conexión con el servidor");
  }
  if (res.status === 401 && init.auth !== false) {
    setToken(null);
    onExpired();
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (body as { error?: string }).error ?? "Error del servidor");
  return body as T;
}

/** A file from the API (the CSV of clients), downloaded with the session. */
async function download(path: string, name: string) {
  const res = await fetch(`${API_URL}${path}`, { headers: { authorization: `Bearer ${getToken()}` } });
  if (!res.ok) throw new ApiError(res.status, "No se pudo descargar");
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface FollowUp { type: "client" | "lead"; id: string; name?: string; phone?: string; nextContact: string; stage?: string }
export type ClientQuery = { q?: string; stage?: string; plan?: string; sort?: string; page?: number };
const qs = (o: Record<string, string | number | undefined>) =>
  new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)])).toString();

export const api = {
  requestCode: (phone: string) => call<{ ok: true; devCode?: string }>("/auth/otp/request", { method: "POST", body: { phone }, auth: false }),
  verify: (phone: string, code: string) => call<AdminLoginStep>("/admin/auth/verify", { method: "POST", body: { phone, code }, auth: false }),
  totp: (ticket: string, code: string) => call<{ token: string }>("/admin/auth/totp", { method: "POST", body: { ticket, code }, auth: false }),
  logoutAll: () => call<{ ok: true }>("/admin/auth/logout", { method: "POST" }),
  me: () => call<AdminMe>("/admin/me"),

  stats: () => call<AdminStats>("/admin/stats"),
  followups: () => call<FollowUp[]>("/admin/followups"),

  clients: (q: ClientQuery) => call<{ total: number; rows: ClientRow[] }>(`/admin/clients?${qs(q)}`),
  clientsCsv: (q: ClientQuery) => download(`/admin/clients.csv?${qs(q)}`, `clientes-trazagro-${new Date().toISOString().slice(0, 10)}.csv`),
  client: (id: string) => call<ClientDetail>(`/admin/clients/${id}`),
  setCrm: (id: string, crm: { stage?: Stage | null; source?: Source | null; nextContact?: string | null; tags?: string[] }) =>
    call<{ ok: true }>(`/admin/clients/${id}/crm`, { method: "PATCH", body: crm }),
  setPlan: (id: string, p: { plan: PlanId; until: string | null; trial?: { plan: PlanId; until: string } | null }) =>
    call<{ ok: true }>(`/admin/clients/${id}/plan`, { method: "PATCH", body: p }),
  endSessions: (id: string) => call<{ ok: true }>(`/admin/clients/${id}/logout`, { method: "POST" }),
  addClientNote: (id: string, kind: NoteKind, text: string) => call<Note>(`/admin/clients/${id}/notes`, { method: "POST", body: { kind, text } }),

  editNote: (id: string, e: { resolved?: boolean; text?: string }) => call<{ ok: true }>(`/admin/notes/${id}`, { method: "PATCH", body: e }),
  deleteNote: (id: string) => call<{ ok: true }>(`/admin/notes/${id}`, { method: "DELETE" }),
  cases: (all: boolean, page = 0) => call<Paged<Note>>(`/admin/cases?status=${all ? "todos" : "abiertos"}&page=${page}`),

  orders: (q: { q?: string; status?: string; page?: number }) => call<Paged<AdminOrder>>(`/admin/orders?${qs(q)}`),
  editOrder: (id: string, e: { status?: OrderStatus; note?: string }) => call<{ ok: true }>(`/admin/orders/${encodeURIComponent(id)}`, { method: "PATCH", body: e }),

  leads: (q: { q?: string; stage?: string; page?: number }) => call<Paged<Lead>>(`/admin/leads?${qs(q)}`),
  lead: (id: string) => call<Lead>(`/admin/leads/${id}`),
  addLead: (l: Partial<Lead> & { name: string }) => call<{ id: string }>("/admin/leads", { method: "POST", body: l }),
  addLeads: (source: Source, rows: { name: string; phone?: string; place?: string }[]) =>
    call<{ added: number; skipped: number }>("/admin/leads/bulk", { method: "POST", body: { source, rows } }),
  editLead: (id: string, l: Partial<Omit<Lead, "phone" | "place" | "nextContact" | "animals">> & { phone?: string | null; place?: string | null; nextContact?: string | null; animals?: number | null }) =>
    call<{ ok: true }>(`/admin/leads/${id}`, { method: "PATCH", body: l }),
  deleteLead: (id: string) => call<{ ok: true }>(`/admin/leads/${id}`, { method: "DELETE" }),
  addLeadNote: (id: string, kind: NoteKind, text: string) => call<Note>(`/admin/leads/${id}/notes`, { method: "POST", body: { kind, text } }),

  vets: (status: string, page = 0) => call<Paged<AdminVet>>(`/admin/vets?status=${status}&page=${page}`),
  reviewVet: (id: string, verified: boolean, note?: string) => call<{ ok: true }>(`/admin/vets/${id}/review`, { method: "POST", body: { verified, note } }),

  offers: () => call<AdminOffer[]>("/admin/offers"),
  saveOffer: (o: Offer & { active: boolean }) => call<{ ok: true }>("/admin/offers", { method: "POST", body: o }),
  orderOffers: (ids: string[]) => call<{ ok: true }>("/admin/offers/order", { method: "POST", body: { ids } }),
  deleteOffer: (id: string) => call<{ ok: true }>(`/admin/offers/${encodeURIComponent(id)}`, { method: "DELETE" }),

  audit: (before?: number) => call<AuditEntry[]>(`/admin/audit${before ? `?before=${before}` : ""}`),
};
