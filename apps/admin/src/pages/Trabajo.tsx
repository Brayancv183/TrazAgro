import { useState } from "react";
import { STAGE_NAMES, type Stage } from "@trazagro/shared";
import { api } from "../api";
import { date, Loading, Page, Pager, phone, today, useAction, useLoad, whatsapp } from "../ui";

/** Everyone with a next-contact date due or in the coming week, clients and prospects together. */
export function Seguimiento() {
  const list = useLoad(() => api.followups(), []);
  const t = today();
  const groups = [
    { title: "Vencidos y para hoy", rows: (list.data ?? []).filter((f) => f.nextContact <= t) },
    { title: "Próximos 7 días", rows: (list.data ?? []).filter((f) => f.nextContact > t) },
  ];
  return (
    <Page title="Seguimiento" sub="A quién llamar o escribir. La fecha se pone en la ficha de cada cliente o prospecto.">
      <Loading error={list.error} loading={list.loading}>
        <div className="stack">
          {groups.map((g) => (
            <div key={g.title} className="card">
              <h2>{g.title} <span className="muted small">({g.rows.length})</span></h2>
              {g.rows.length === 0 ? <div className="empty">Nadie.</div> : (
                <table>
                  <thead><tr><th>Persona</th><th>Tipo</th><th>Etapa</th><th>Fecha</th><th /></tr></thead>
                  <tbody>
                    {g.rows.map((f) => (
                      <tr key={`${f.type}-${f.id}`} className="click" onClick={() => { location.hash = f.type === "client" ? `#/clientes/${f.id}` : `#/prospectos/${f.id}`; }}>
                        <td><div className="name">{f.name ?? phone(f.phone)}</div><div className="sub">{phone(f.phone)}</div></td>
                        <td className="small">{f.type === "client" ? "Cliente" : "Prospecto"}</td>
                        <td className="small">{f.stage ? STAGE_NAMES[f.stage as Stage] ?? f.stage : "—"}</td>
                        <td className="small" style={f.nextContact < t ? { color: "var(--warn)", fontWeight: 700 } : undefined}>{f.nextContact === t ? "Hoy" : date(f.nextContact)}</td>
                        <td className="num">{f.phone ? <a className="btn light small" href={whatsapp(f.phone)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>WhatsApp</a> : null}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          ))}
        </div>
      </Loading>
    </Page>
  );
}

/** Support cases: open from a client's or prospect's file ("Caso de soporte"), closed here once solved. */
export function Soporte() {
  const [all, setAll] = useState(false);
  const [page, setPage] = useState(0);
  const list = useLoad(() => api.cases(all, page), [all, page]);
  const { busy, run } = useAction();
  return (
    <Page title="Soporte" sub="Los casos que abriste desde la ficha de un cliente: quedan aquí hasta que los marques resueltos."
      actions={<label className="check"><input type="checkbox" checked={all} onChange={(e) => { setAll(e.target.checked); setPage(0); }} /> Ver también los resueltos</label>}>
      <Loading error={list.error} loading={list.loading}>
        <div className="card">
          {list.data?.total === 0 ? <div className="empty">{all ? "No hay casos." : "No hay casos abiertos. Bien."}</div> : (
            <div className="timeline">
              {(list.data?.rows ?? []).map((n) => {
                const who = n.client ? { href: `#/clientes/${n.client.id}`, name: n.client.name ?? phone(n.client.phone), phone: n.client.phone } : n.lead ? { href: `#/prospectos/${n.lead.id}`, name: n.lead.name, phone: n.lead.phone } : undefined;
                return (
                  <div key={n.id} className={`note case${n.resolved ? " done" : ""}`}>
                    <div className="meta">
                      <span className={`badge ${n.resolved ? "ok" : "bad"}`}>{n.resolved ? "Resuelto" : "Abierto"}</span>
                      {who ? <a href={who.href}><b>{who.name}</b></a> : null}
                      <span>{new Date(n.createdAt).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
                      <span className="grow" />
                      {who?.phone ? <a className="btn light small" href={whatsapp(who.phone)} target="_blank" rel="noreferrer">WhatsApp</a> : null}
                      <button className="btn small" disabled={busy} onClick={() => run(() => api.editNote(n.id, { resolved: !n.resolved }), n.resolved ? "Caso reabierto" : "Caso resuelto").then(list.reload)}>{n.resolved ? "Reabrir" : "Marcar resuelto"}</button>
                    </div>
                    <p>{n.text}</p>
                  </div>
                );
              })}
            </div>
          )}
          {list.data?.total ? <Pager page={page} total={list.data.total} one="caso" many="casos" onPage={setPage} /> : null}
        </div>
      </Loading>
    </Page>
  );
}
