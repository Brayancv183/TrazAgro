import { useState } from "react";
import { api } from "../api";
import { date, Loading, Page, Pager, phone, useAction, useLoad, whatsapp } from "../ui";

const TABS = [["pendientes", "Por revisar"], ["verificados", "Verificados"], ["rechazados", "Rechazados"], ["todos", "Todos"]] as const;

/**
 * Vets who signed up in "Veterinarios cerca". Check the tarjeta profesional with the COMVEZCOL (Consejo Profesional de
 * Medicina Veterinaria y Zootecnia) before approving: only verified vets show to farmers.
 */
export function Veterinarios() {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("pendientes");
  const [page, setPage] = useState(0);
  const list = useLoad(() => api.vets(tab, page), [tab, page]);
  const { busy, run } = useAction();
  return (
    <Page title="Veterinarios" sub="Quienes se registraron en «Veterinarios cerca». Solo los verificados les aparecen a los ganaderos.">
      <div className="notice small" style={{ marginBottom: 16 }}>
        Antes de aprobar, confirma la tarjeta profesional en el registro del <a href="https://www.comvezcol.org" target="_blank" rel="noreferrer">COMVEZCOL</a> y que el nombre coincida.
      </div>
      <div className="row" role="tablist" style={{ marginBottom: 14 }}>
        {TABS.map(([id, name]) => <button key={id} role="tab" aria-selected={tab === id} className={`btn small ${tab === id ? "" : "ghost"}`} onClick={() => { setTab(id); setPage(0); }}>{name}</button>)}
      </div>
      <Loading error={list.error} loading={list.loading}>
        {list.data?.total === 0 ? <div className="card empty">No hay veterinarios en esta lista.</div> : null}
        <div className="grid cols-2">
          {(list.data?.rows ?? []).map((v) => (
            <div key={v.id} className="card stack" style={{ gap: 10 }}>
              <div className="card-head" style={{ margin: 0 }}>
                <div><h2 style={{ margin: 0 }}>{v.name}</h2><span className="muted small">{v.place}</span></div>
                {v.verified ? <span className="badge ok">Verificado</span> : v.reviewedAt ? <span className="badge bad">Rechazado</span> : <span className="badge en_prueba">Por revisar</span>}
              </div>
              <dl className="facts">
                <dt>Tarjeta profesional</dt><dd className="mono">{v.license}</dd>
                <dt>Celular de contacto</dt><dd>{phone(v.phone)}</dd>
                <dt>Cuenta</dt><dd>{phone(v.userPhone)}</dd>
                <dt>Servicios</dt><dd>{v.services.length ? v.services.join(", ") : "—"}</dd>
                <dt>Se registró</dt><dd>{date(v.createdAt)}</dd>
                {v.reviewedAt ? <><dt>Revisado</dt><dd>{date(v.reviewedAt)}{v.reviewNote ? ` · ${v.reviewNote}` : ""}</dd></> : null}
              </dl>
              <div className="row">
                <a className="btn ghost small" href={whatsapp(v.phone, `Hola ${v.name.split(" ")[0]}, te escribimos de TrazAgro sobre tu registro en Veterinarios cerca.`)} target="_blank" rel="noreferrer">WhatsApp</a>
                <span className="grow" />
                {!v.verified ? <button className="btn small" disabled={busy} onClick={() => run(() => api.reviewVet(v.id, true), `${v.name} ya aparece a los ganaderos`).then(list.reload)}>Verificar</button> : null}
                {v.verified || !v.reviewedAt ? <button className="btn danger small" disabled={busy} onClick={() => {
                  const note = prompt("¿Por qué no se aprueba? (lo verás en el registro)", "La tarjeta profesional no coincide");
                  if (note !== null) run(() => api.reviewVet(v.id, false, note.trim() || undefined), "Rechazado").then(list.reload);
                }}>{v.verified ? "Quitar verificación" : "Rechazar"}</button> : null}
              </div>
            </div>
          ))}
        </div>
        {list.data && list.data.total > list.data.rows.length ? <Pager page={page} total={list.data.total} one="veterinario" many="veterinarios" onPage={setPage} /> : null}
      </Loading>
    </Page>
  );
}
