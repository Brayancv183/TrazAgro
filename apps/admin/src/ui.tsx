import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ADMIN_PAGE, adminCan, type AdminArea, type AdminRole, PLANS, STAGE_NAMES, type PlanId, type Stage } from "@trazagro/shared";

// ── Formats (Colombia) ───────────────────────────────────────────────────────────────────────
export const money = (n: number) => `$${Math.round(n).toLocaleString("es-CO")}`;
export const num = (n: number) => n.toLocaleString("es-CO");
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
/** "2026-12-17" or an ISO time → "17 dic 2026". */
export function date(d?: string) {
  if (!d) return "—";
  const [y, m, day] = d.slice(0, 10).split("-");
  return `${Number(day)} ${MONTHS[Number(m) - 1]} ${y}`;
}
/** "hace 3 días", "hoy", "hace 2 meses". */
export function ago(d?: string) {
  if (!d) return "Nunca";
  const days = Math.floor((Date.now() - new Date(d).getTime()) / 86_400_000);
  if (days <= 0) return "Hoy";
  if (days === 1) return "Ayer";
  if (days < 30) return `Hace ${days} días`;
  const months = Math.floor(days / 30);
  return months < 12 ? `Hace ${months} ${months === 1 ? "mes" : "meses"}` : `Hace ${Math.floor(months / 12)} años`;
}
/** "+573154440099" → "315 444 0099". */
export const phone = (p?: string) => {
  if (!p) return "—";
  const d = p.replace(/^\+57/, "");
  return d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : p;
};
export const whatsapp = (p: string, text = "") => `https://wa.me/${p.replace(/\D/g, "")}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
export const today = () => new Date().toLocaleDateString("en-CA");

// ── Data loading ─────────────────────────────────────────────────────────────────────────────
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const reload = useCallback(() => {
    const n = ++seq.current;
    setLoading(true);
    fn().then((d) => { if (n === seq.current) { setData(d); setError(undefined); } })
      .catch((e: Error) => { if (n === seq.current) setError(e.message); })
      .finally(() => { if (n === seq.current) setLoading(false); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(reload, [reload]);
  return { data, error, loading, reload, setData };
}

// ── Toast ────────────────────────────────────────────────────────────────────────────────────
let showToast: (t: string) => void = () => undefined;
export const toast = (t: string) => showToast(t);
export function Toaster() {
  const [text, setText] = useState<string>();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    showToast = (t) => { setText(t); clearTimeout(timer); timer = setTimeout(() => setText(undefined), 2600); };
    return () => clearTimeout(timer);
  }, []);
  return text ? <div className="toast" role="status">{text}</div> : null;
}

// ── Pieces ───────────────────────────────────────────────────────────────────────────────────
export function Page({ title, sub, actions, children }: { title: string; sub?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  useEffect(() => { document.title = `${title} · Panel TrazAgro`; }, [title]);
  return (
    <>
      <div className="top">
        <div>
          <h1>{title}</h1>
          {sub ? <p>{sub}</p> : null}
        </div>
        {actions ? <div className="row">{actions}</div> : null}
      </div>
      {children}
    </>
  );
}

export function Loading({ error, loading, children }: { error?: string; loading?: boolean; children?: ReactNode }) {
  if (error) return <div className="notice error" role="alert">{error}</div>;
  if (loading && !children) return <div className="empty">Cargando…</div>;
  return <>{children}</>;
}

export const StageBadge = ({ stage }: { stage: Stage }) => <span className={`badge ${stage}`}>{STAGE_NAMES[stage]}</span>;
export const PlanBadge = ({ plan, trial }: { plan: PlanId; trial?: string }) => (
  <span className="badge plan" title={trial ? `En prueba hasta el ${date(trial)}` : undefined}>{PLANS[plan].name}{trial ? " · prueba" : ""}</span>
);

export function Kpi({ label, value, hint, href, alert }: { label: string; value: ReactNode; hint?: ReactNode; href?: string; alert?: boolean }) {
  const body = (
    <>
      <span className="label">{label}</span>
      <span className="value">{value}</span>
      {hint ? <span className="hint">{hint}</span> : null}
    </>
  );
  return href ? <a className={`card kpi${alert ? " alert" : ""}`} href={href}>{body}</a> : <div className={`card kpi${alert ? " alert" : ""}`}>{body}</div>;
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="card-head" style={{ margin: 0 }}>
          <h2>{title}</h2>
          <button className="btn ghost small" onClick={onClose} aria-label="Cerrar">Cerrar</button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Runs an action with a busy flag and a message; errors show as a toast. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try {
      await fn();
      if (done) toast(done);
      return true;
    } catch (e) {
      toast((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, run };
}

/** Role of whoever is in the panel. It only hides what they can't use: the server refuses it anyway. */
export const RoleContext = createContext<AdminRole>("soporte");
export function useCan() {
  const role = useContext(RoleContext);
  return (area: AdminArea) => adminCan(role, area);
}

/** "51–100 de 230" with the buttons to go on; just the count when everything fits in one page. */
export function Pager({ page, total, one, many, onPage }: { page: number; total: number; one: string; many: string; onPage: (p: number) => void }) {
  if (total <= ADMIN_PAGE) return <span className="muted small">{num(total)} {total === 1 ? one : many}</span>;
  return (
    <div className="row">
      <span className="muted small">{num(page * ADMIN_PAGE + 1)}–{num(Math.min(total, (page + 1) * ADMIN_PAGE))} de {num(total)} {many}</span>
      <span className="grow" />
      <button className="btn ghost small" disabled={page === 0} onClick={() => onPage(page - 1)}>Anteriores</button>
      <button className="btn ghost small" disabled={(page + 1) * ADMIN_PAGE >= total} onClick={() => onPage(page + 1)}>Siguientes</button>
    </div>
  );
}
