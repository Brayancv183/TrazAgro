import { PLAN_LIST, STAGE_NAMES, type Stage } from "@trazagro/shared";
import { api } from "../api";
import { date, Kpi, Loading, money, num, Page, phone, today, useCan, useLoad, whatsapp } from "../ui";

const SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export function Resumen() {
  const stats = useLoad(() => api.stats(), []);
  const follow = useLoad(() => api.followups(), []);
  const can = useCan();
  const s = stats.data;
  const t = today();
  const due = (follow.data ?? []).filter((f) => f.nextContact <= t);
  const soon = (follow.data ?? []).filter((f) => f.nextContact > t);
  const max = Math.max(1, ...(s?.weekly ?? []).map(([, n]) => n));
  const paid = s ? PLAN_LIST.filter((p) => p.id !== "gratis").reduce((n, p) => n + s.plans[p.id], 0) : 0;

  return (
    <Page title="Resumen" sub="Cómo va TrazAgro hoy.">
      <Loading error={stats.error} loading={stats.loading}>
        {s ? (
          <div className="stack">
            <div className="grid cols-4">
              <Kpi label="Cuentas" value={num(s.users)} hint={`${num(s.new7)} nuevas esta semana · ${num(s.new30)} en 30 días`} href="#/clientes" />
              <Kpi label="Usaron la app (7 días)" value={num(s.active7)} hint={`${num(s.active30)} en los últimos 30 días`} href="#/clientes?sort=actividad" />
              {s.mrr !== undefined
                ? <Kpi label="Ingreso mensual" value={money(s.mrr)} hint={`${num(Math.max(0, paid - s.trials))} con plan de pago · ${num(s.trials)} en prueba`} href="#/planes" />
                : <Kpi label="Con plan de pago" value={num(Math.max(0, paid - s.trials))} hint={`${num(s.trials)} en prueba`} href="#/clientes" />}
              <Kpi label="Fincas y animales" value={num(s.farms)} hint={`${num(s.animals)} animales activos en la nube`} />
            </div>
            <div className="grid cols-4">
              <Kpi label="Por contactar hoy" value={num(s.followUps)} hint="Clientes y prospectos con fecha vencida" alert={s.followUps > 0} href="#/seguimiento" />
              {can("soporte") ? <Kpi label="Casos de soporte abiertos" value={num(s.openCases)} alert={s.openCases > 0} href="#/soporte" /> : null}
              {can("pedidos") ? <Kpi label="Pedidos nuevos" value={num(s.newOrders)} hint="De la Tienda, sin cotizar" alert={s.newOrders > 0} href="#/pedidos" /> : null}
              {can("veterinarios") ? <Kpi label="Veterinarios por revisar" value={num(s.vetsPending)} alert={s.vetsPending > 0} href="#/veterinarios" /> : null}
              {can("prospectos") ? <Kpi label="Prospectos sin cuenta" value={num(s.leads)} hint="De ferias, referidos y comités" href="#/prospectos" /> : null}
            </div>

            <div className="split">
              <div className="card">
                <div className="card-head"><h2>Cuentas nuevas por semana</h2><span className="muted small">Últimas 12 semanas</span></div>
                <div className="bars" role="img" aria-label={`Cuentas nuevas por semana: ${s.weekly.map(([d, n]) => `${date(d)}: ${n}`).join(", ")}`}>
                  {s.weekly.map(([d, n], i) => (
                    <div key={d} className={`bar${i === s.weekly.length - 1 ? " now" : ""}`} title={`Semana del ${date(d)}: ${n}`}>
                      <b>{n}</b>
                      <i style={{ height: `${Math.round((n / max) * 110)}px` }} />
                      <span>{Number(d.slice(8))} {SHORT[Number(d.slice(5, 7)) - 1]}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="card">
                <div className="card-head"><h2>Planes hoy</h2>{can("planes") ? <a href="#/planes" className="small">Ver planes</a> : null}</div>
                <div className="stack" style={{ gap: 10 }}>
                  {PLAN_LIST.map((p) => (
                    <div key={p.id} className="stack" style={{ gap: 4 }}>
                      <div className="row small"><b>{p.name}</b><span className="grow" /><span className="mono">{num(s.plans[p.id])}</span></div>
                      <div className="meter"><i style={{ width: `${s.users ? Math.round((s.plans[p.id] / s.users) * 100) : 0}%` }} /></div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="split">
              <div className="card">
                <div className="card-head"><h2>Para contactar</h2><a href="#/seguimiento" className="small">Ver todo</a></div>
                <Loading error={follow.error} loading={follow.loading}>
                  {due.length + soon.length === 0 ? <div className="empty">Nadie pendiente. Pon una fecha de próximo contacto en la ficha de un cliente o prospecto.</div> : (
                    <table>
                      <tbody>
                        {[...due, ...soon].slice(0, 8).map((f) => (
                          <tr key={`${f.type}-${f.id}`} className="click" onClick={() => { location.hash = f.type === "client" ? `#/clientes/${f.id}` : `#/prospectos/${f.id}`; }}>
                            <td><div className="name">{f.name ?? phone(f.phone)}</div><div className="sub">{f.type === "client" ? "Cliente" : "Prospecto"}{f.stage ? ` · ${STAGE_NAMES[f.stage as Stage] ?? f.stage}` : ""}</div></td>
                            <td className={f.nextContact < t ? "small" : "small muted"} style={f.nextContact <= t ? { color: "var(--warn)", fontWeight: 700 } : undefined}>{f.nextContact === t ? "Hoy" : date(f.nextContact)}</td>
                            <td className="num">{f.phone ? <a className="btn light small" href={whatsapp(f.phone)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>WhatsApp</a> : null}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </Loading>
              </div>
              <div className="card">
                <h2>Uso del servicio</h2>
                <dl className="facts">
                  <dt>Preguntas a VetConecta (30 días)</dt><dd className="mono">{num(s.vetQuestions30)}</dd>
                  <dt>Códigos SMS enviados (24 h)</dt><dd className="mono">{num(s.sms24)}</dd>
                  <dt>Pruebas gratis activas</dt><dd className="mono">{num(s.trials)}</dd>
                </dl>
              </div>
            </div>
          </div>
        ) : null}
      </Loading>
    </Page>
  );
}
