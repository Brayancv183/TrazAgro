import { useState } from "react";
import { GPS_MONTHLY, PLAN_LIST, TRIAL_DAYS, YEAR_MONTHS, type AuditEntry } from "@trazagro/shared";
import { api } from "../api";
import { Loading, money, num, Page, phone, useLoad } from "../ui";

const limit = (n: number | null, one: string, many: string) => (n === null ? "Ilimitados" : `${num(n)} ${n === 1 ? one : many}`);

/** The plans as the app and the server apply them (packages/shared/src/plans.ts), with how many accounts are on each. */
export function Planes() {
  const stats = useLoad(() => api.stats(), []);
  const s = stats.data;
  return (
    <Page title="Planes" sub="Precios y límites que aplican la app y el servidor. El plan de cada cliente se cambia en su ficha.">
      <div className="notice warn small" style={{ marginBottom: 16 }}>
        Los precios son provisionales (tabla del 8 dic 2026). Cambiarlos es un cambio de la app: se definen al final, en <code>packages/shared/src/plans.ts</code>.
      </div>
      <Loading error={stats.error} loading={stats.loading}>
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Plan</th><th className="num">Precio al mes</th><th className="num">Al año</th><th>Animales</th><th>Fincas</th><th>VetConecta</th><th className="num">Tienda</th><th className="num">Cuentas hoy</th><th className="num">Ingreso al mes</th></tr></thead>
            <tbody>
              {PLAN_LIST.map((p) => (
                <tr key={p.id}>
                  <td><div className="name">{p.name}</div><div className="sub" style={{ maxWidth: 360 }}>{p.desc}</div></td>
                  <td className="num">{p.month ? `${p.from ? "Desde " : ""}${money(p.month)}${p.per ? ` ${p.per}` : ""}` : "Gratis"}</td>
                  <td className="num">{p.month ? money(p.month * YEAR_MONTHS) : "—"}</td>
                  <td className="small">{limit(p.animals, "animal", "animales")}</td>
                  <td className="small">{limit(p.farms, "finca", "fincas")}</td>
                  <td className="small">{p.aiQuota === null ? "Sin límite" : `${num(p.aiQuota)} preguntas`}</td>
                  <td className="num">{p.storeDiscount ? `${p.storeDiscount} %` : "—"}</td>
                  <td className="num">{s ? num(s.plans[p.id]) : "—"}</td>
                  <td className="num">{s ? money(s.plans[p.id] * p.month) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="grid cols-3" style={{ marginTop: 16 }}>
          <div className="card kpi"><span className="label">Prueba gratis</span><span className="value">{TRIAL_DAYS} días</span><span className="hint">Del plan siguiente, una vez, cuando Gratis se queda sin cupo</span></div>
          <div className="card kpi"><span className="label">Pago anual</span><span className="value">{YEAR_MONTHS} meses</span><span className="hint">Se paga {YEAR_MONTHS} y se usan 12</span></div>
          <div className="card kpi"><span className="label">Servicio GPS</span><span className="value">{money(GPS_MONTHLY)}</span><span className="hint">Por collar al mes, aparte de cualquier plan</span></div>
        </div>
        {s ? <p className="muted small">El ingreso al mes de esta tabla cuenta también las cuentas en prueba; el del Resumen ({money(s.mrr ?? 0)}) solo las que pagan.</p> : null}
      </Loading>
    </Page>
  );
}

/** Everything done or looked at in the panel, newest first. */
export function Registro() {
  const [older, setOlder] = useState<AuditEntry[]>([]);
  const first = useLoad(() => api.audit(), []);
  const rows = [...(first.data ?? []), ...older];
  const [more, setMore] = useState(true);
  return (
    <Page title="Registro" sub="Quién hizo o miró qué en el panel. No se puede borrar desde aquí.">
      <Loading error={first.error} loading={first.loading}>
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Cuándo</th><th>Quién</th><th>Qué</th><th>Sobre</th><th>Detalle</th></tr></thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id}>
                  <td className="small" style={{ whiteSpace: "nowrap" }}>{new Date(a.at).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</td>
                  <td className="small">{phone(a.admin)}</td>
                  <td>{a.action}</td>
                  <td className="small mono">{a.target ? (/^[0-9a-f-]{36}$/.test(a.target) ? <a href={`#/clientes/${a.target}`} onClick={(e) => { if (!a.action.includes("cliente")) e.preventDefault(); }}>{a.target.slice(0, 8)}</a> : a.target) : "—"}</td>
                  <td className="small muted">{a.detail ? JSON.stringify(a.detail) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length >= 100 && more ? (
            <div className="row" style={{ justifyContent: "center", marginTop: 12 }}>
              <button className="btn ghost small" onClick={async () => {
                const next = await api.audit(rows[rows.length - 1]!.id);
                setOlder([...older, ...next]);
                if (next.length < 100) setMore(false);
              }}>Ver más</button>
            </div>
          ) : null}
        </div>
      </Loading>
    </Page>
  );
}
