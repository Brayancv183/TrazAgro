import { useState } from "react";
import { PLAN_LIST, STAGE_NAMES, STAGES, type ClientRow } from "@trazagro/shared";
import { api, type ClientQuery } from "../api";
import { ago, date, Loading, num, Page, phone, PlanBadge, StageBadge, today, useAction, useLoad } from "../ui";

export function Clientes({ query }: { query: URLSearchParams }) {
  const [q, setQ] = useState<ClientQuery>({ q: query.get("q") ?? "", stage: query.get("stage") ?? "", plan: query.get("plan") ?? "", sort: query.get("sort") ?? "", page: 0 });
  const [typed, setTyped] = useState(q.q ?? "");
  const list = useLoad(() => api.clients(q), [q.q, q.stage, q.plan, q.sort, q.page]);
  const csv = useAction();
  const set = (patch: Partial<ClientQuery>) => setQ({ ...q, page: 0, ...patch });
  const total = list.data?.total ?? 0;
  const page = q.page ?? 0;
  const t = today();

  return (
    <Page title="Clientes" sub="Todas las cuentas de la app: su plan, en qué etapa van y cuándo volver a llamarlas."
      actions={<button className="btn ghost" disabled={csv.busy} onClick={() => csv.run(() => api.clientsCsv(q), "Lista descargada")}>Descargar Excel (CSV)</button>}>
      <div className="card stack">
        <form className="row" onSubmit={(e) => { e.preventDefault(); set({ q: typed }); }}>
          <input className="input search grow" type="search" placeholder="Buscar por nombre, celular o municipio" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Buscar clientes" />
          <select className="input" style={{ width: "auto" }} value={q.stage} onChange={(e) => set({ stage: e.target.value })} aria-label="Etapa">
            <option value="">Todas las etapas</option>
            {STAGES.filter((s) => s !== "prospecto").map((s) => <option key={s} value={s}>{STAGE_NAMES[s]}</option>)}
          </select>
          <select className="input" style={{ width: "auto" }} value={q.plan} onChange={(e) => set({ plan: e.target.value })} aria-label="Plan">
            <option value="">Todos los planes</option>
            {PLAN_LIST.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <select className="input" style={{ width: "auto" }} value={q.sort} onChange={(e) => set({ sort: e.target.value })} aria-label="Ordenar">
            <option value="">Más recientes</option>
            <option value="actividad">Usaron la app hace poco</option>
            <option value="animales">Más animales</option>
            <option value="contacto">Próximo contacto</option>
          </select>
          <button className="btn">Buscar</button>
        </form>

        <Loading error={list.error} loading={list.loading}>
          {list.data && list.data.rows.length === 0 ? <div className="empty">No hay clientes con esos filtros.</div> : null}
          {list.data && list.data.rows.length > 0 ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>Cliente</th><th>Lugar</th><th>Plan</th><th>Etapa</th><th className="num">Animales</th><th className="num">Fincas</th><th>Usó la app</th><th>Próximo contacto</th></tr>
                </thead>
                <tbody>
                  {list.data.rows.map((c: ClientRow) => (
                    <tr key={c.id} className="click" tabIndex={0} onClick={() => { location.hash = `#/clientes/${c.id}`; }} onKeyDown={(e) => { if (e.key === "Enter") location.hash = `#/clientes/${c.id}`; }}>
                      <td><div className="name">{c.name ?? "Sin nombre"}{c.openCases ? <span className="badge bad" style={{ marginLeft: 6 }}>{c.openCases} caso{c.openCases > 1 ? "s" : ""}</span> : null}</div><div className="sub">{phone(c.phone)}</div></td>
                      <td className="small">{c.place ?? <span className="muted">—</span>}</td>
                      <td><PlanBadge plan={c.effective} trial={c.trialUntil} /></td>
                      <td><StageBadge stage={c.stage} /></td>
                      <td className="num">{num(c.animals)}</td>
                      <td className="num">{num(c.farms)}</td>
                      <td className="small">{ago(c.lastSeen)}</td>
                      <td className="small" style={c.nextContact && c.nextContact <= t ? { color: "var(--warn)", fontWeight: 700 } : undefined}>{c.nextContact ? date(c.nextContact) : <span className="muted">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {total > 50 ? (
            <div className="row">
              <span className="muted small">{num(page * 50 + 1)}–{num(Math.min(total, page * 50 + 50))} de {num(total)}</span>
              <span className="grow" />
              <button className="btn ghost small" disabled={page === 0} onClick={() => setQ({ ...q, page: page - 1 })}>Anteriores</button>
              <button className="btn ghost small" disabled={(page + 1) * 50 >= total} onClick={() => setQ({ ...q, page: page + 1 })}>Siguientes</button>
            </div>
          ) : list.data ? <span className="muted small">{num(total)} cliente{total === 1 ? "" : "s"}</span> : null}
        </Loading>
      </div>
    </Page>
  );
}
