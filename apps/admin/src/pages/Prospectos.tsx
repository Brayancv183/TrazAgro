import { useEffect, useState } from "react";
import { SOURCE_NAMES, SOURCES, STAGE_NAMES, STAGES, addDays, type Lead, type Source, type Stage } from "@trazagro/shared";
import { api } from "../api";
import { Notes } from "./Notes";
import { date, Loading, Modal, num, Page, Pager, phone, StageBadge, today, useAction, useLoad, whatsapp } from "../ui";

/** Stages a prospect can be in (an account takes over once they sign up). */
const LEAD_STAGES = STAGES.filter((s) => ["prospecto", "contactado", "en_prueba", "perdido"].includes(s));

export function Prospectos() {
  const [q, setQ] = useState({ q: "", stage: "", page: 0 });
  const [typed, setTyped] = useState("");
  const [adding, setAdding] = useState<"one" | "many">();
  const list = useLoad(() => api.leads(q), [q.q, q.stage, q.page]);
  const t = today();
  return (
    <Page title="Prospectos" sub="Ganaderos que todavía no tienen cuenta: los de la feria, referidos y comités."
      actions={<>
        <button className="btn ghost" onClick={() => setAdding("many")}>Pegar lista de la feria</button>
        <button className="btn" onClick={() => setAdding("one")}>Agregar prospecto</button>
      </>}>
      <div className="card stack">
        <form className="row" onSubmit={(e) => { e.preventDefault(); setQ({ ...q, q: typed, page: 0 }); }}>
          <input className="input search grow" type="search" placeholder="Buscar por nombre, celular o municipio" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Buscar prospectos" />
          <select className="input" style={{ width: "auto" }} value={q.stage} onChange={(e) => setQ({ ...q, stage: e.target.value, page: 0 })} aria-label="Etapa">
            <option value="">Todas las etapas</option>
            {LEAD_STAGES.map((s) => <option key={s} value={s}>{STAGE_NAMES[s]}</option>)}
          </select>
          <button className="btn">Buscar</button>
        </form>
        <Loading error={list.error} loading={list.loading}>
          {list.data?.total === 0 ? <div className="empty">{q.q || q.stage ? "No hay prospectos con esos filtros." : "No hay prospectos. Agrega los contactos de la feria para hacerles seguimiento."}</div> : null}
          {list.data?.rows.length ? (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Prospecto</th><th>Lugar</th><th>Origen</th><th>Etapa</th><th className="num">Animales</th><th>Próximo contacto</th><th /></tr></thead>
                <tbody>
                  {list.data.rows.map((l: Lead) => (
                    <tr key={l.id} className="click" tabIndex={0} onClick={() => { location.hash = `#/prospectos/${l.id}`; }} onKeyDown={(e) => { if (e.key === "Enter") location.hash = `#/prospectos/${l.id}`; }}>
                      <td><div className="name">{l.name}</div><div className="sub">{l.phone ? phone(l.phone) : "Sin celular"}</div></td>
                      <td className="small">{l.place ?? "—"}</td>
                      <td className="small">{SOURCE_NAMES[l.source]}</td>
                      <td>{l.clientId ? <span className="badge ok">Ya tiene cuenta</span> : <StageBadge stage={l.stage} />}</td>
                      <td className="num">{l.animals !== undefined ? num(l.animals) : "—"}</td>
                      <td className="small" style={l.nextContact && l.nextContact <= t ? { color: "var(--warn)", fontWeight: 700 } : undefined}>{l.nextContact ? date(l.nextContact) : "—"}</td>
                      <td className="num">{l.phone ? <a className="btn light small" href={whatsapp(l.phone)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>WhatsApp</a> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {list.data?.total ? <Pager page={q.page} total={list.data.total} one="prospecto" many="prospectos" onPage={(page) => setQ({ ...q, page })} /> : null}
        </Loading>
      </div>
      {adding === "one" ? <AddLead onClose={() => setAdding(undefined)} done={list.reload} /> : null}
      {adding === "many" ? <PasteLeads onClose={() => setAdding(undefined)} done={list.reload} /> : null}
    </Page>
  );
}

function AddLead({ onClose, done }: { onClose: () => void; done: () => void }) {
  const [f, setF] = useState({ name: "", phone: "", place: "", source: "feria" as Source, animals: "", nextContact: addDays(today(), 3) });
  const { busy, run } = useAction();
  return (
    <Modal title="Agregar prospecto" onClose={onClose}>
      <form className="stack" style={{ gap: 12 }} onSubmit={async (e) => {
        e.preventDefault();
        const ok = await run(() => api.addLead({ name: f.name, phone: f.phone || undefined, place: f.place || undefined, source: f.source, animals: f.animals ? Number(f.animals) : undefined, nextContact: f.nextContact || undefined }), "Prospecto agregado");
        if (ok) { onClose(); done(); }
      }}>
        <label className="field">Nombre<input className="input" required autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <div className="grid cols-2">
          <label className="field">Celular<input className="input" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="300 000 0000" /></label>
          <label className="field">Municipio<input className="input" value={f.place} onChange={(e) => setF({ ...f, place: e.target.value })} placeholder="Neiva, Huila" /></label>
          <label className="field">De dónde llegó
            <select className="input" value={f.source} onChange={(e) => setF({ ...f, source: e.target.value as Source })}>{SOURCES.map((s) => <option key={s} value={s}>{SOURCE_NAMES[s]}</option>)}</select>
          </label>
          <label className="field">Animales (aprox.)<input className="input" inputMode="numeric" value={f.animals} onChange={(e) => setF({ ...f, animals: e.target.value.replace(/\D/g, "") })} /></label>
        </div>
        <label className="field">Próximo contacto<input className="input" type="date" value={f.nextContact} onChange={(e) => setF({ ...f, nextContact: e.target.value })} /></label>
        <div className="row"><span className="grow" /><button type="button" className="btn ghost" onClick={onClose}>Cancelar</button><button className="btn" disabled={busy}>Agregar</button></div>
      </form>
    </Modal>
  );
}

/** One per line: "Nombre, celular, municipio" (as copied from the feria sheet or Excel, with commas or tabs). */
function PasteLeads({ onClose, done }: { onClose: () => void; done: () => void }) {
  const [text, setText] = useState("");
  const [source, setSource] = useState<Source>("feria");
  const { busy, run } = useAction();
  const rows = text.split(/\r?\n/).map((l) => l.split(/\t|;|,/).map((c) => c.trim())).filter((c) => c[0] && c[0].length >= 2)
    .map(([name, ph, ...rest]) => ({ name: name!, phone: ph || undefined, place: rest.filter(Boolean).join(", ") || undefined }));
  return (
    <Modal title="Pegar lista de prospectos" onClose={onClose}>
      <p className="small muted" style={{ margin: 0 }}>Una persona por línea: <b>nombre, celular, municipio</b>. Sirve copiar las columnas desde Excel. Los celulares que ya están en la lista no se repiten.</p>
      <textarea className="input" style={{ minHeight: 180 }} autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={"Pedro Pérez, 315 444 0099, Neiva\nMaría Gómez, 320 111 2233, Garzón"} aria-label="Lista" />
      <div className="row">
        <label className="field" style={{ minWidth: 200 }}>De dónde llegaron
          <select className="input" value={source} onChange={(e) => setSource(e.target.value as Source)}>{SOURCES.map((s) => <option key={s} value={s}>{SOURCE_NAMES[s]}</option>)}</select>
        </label>
        <span className="grow" />
        <span className="muted small">{rows.length} persona{rows.length === 1 ? "" : "s"}</span>
        <button className="btn" disabled={busy || !rows.length || rows.length > 500} onClick={async () => {
          let msg = "";
          const ok = await run(async () => { const r = await api.addLeads(source, rows); msg = `${r.added} agregados${r.skipped ? ` · ${r.skipped} omitidos (repetidos o celular no válido)` : ""}`; });
          if (ok) { alert(msg); onClose(); done(); }
        }}>Agregar {rows.length || ""}</button>
      </div>
    </Modal>
  );
}

export function Prospecto({ id }: { id: string }) {
  const l = useLoad(() => api.lead(id), [id]);
  const d = l.data;
  return (
    <>
      <a className="back" href="#/prospectos">← Prospectos</a>
      <Loading error={l.error} loading={l.loading}>
        {d ? (
          <Page title={d.name} sub={<>{d.phone ? phone(d.phone) : "Sin celular"}{d.place ? ` · ${d.place}` : ""} · {SOURCE_NAMES[d.source]} · Agregado el {date(d.createdAt)}</>}
            actions={d.phone ? <>
              <a className="btn" href={whatsapp(d.phone, `Hola ${d.name.split(" ")[0]}, te escribimos de TrazAgro.`)} target="_blank" rel="noreferrer">Escribir por WhatsApp</a>
              <a className="btn ghost" href={`tel:${d.phone}`}>Llamar</a>
            </> : undefined}>
            {d.clientId ? <div className="notice" style={{ marginBottom: 16 }}>Ya creó su cuenta en la app. <a href={`#/clientes/${d.clientId}`}>Ver su ficha de cliente</a></div> : null}
            <div className="split">
              <Notes notes={d.notes ?? []} add={(kind, text) => api.addLeadNote(d.id, kind, text)} changed={l.reload} />
              <LeadForm d={d} changed={l.reload} />
            </div>
          </Page>
        ) : null}
      </Loading>
    </>
  );
}

function LeadForm({ d, changed }: { d: Lead; changed: () => void }) {
  const init = () => ({ name: d.name, phone: d.phone ?? "", place: d.place ?? "", source: d.source, stage: d.stage, animals: d.animals !== undefined ? String(d.animals) : "", nextContact: d.nextContact ?? "" });
  const [f, setF] = useState(init);
  useEffect(() => setF(init()), [d]); // eslint-disable-line react-hooks/exhaustive-deps
  const { busy, run } = useAction();
  return (
    <form className="card stack" style={{ gap: 12 }} onSubmit={(e) => {
      e.preventDefault();
      run(() => api.editLead(d.id, { name: f.name, phone: f.phone || null, place: f.place || null, source: f.source, stage: f.stage, animals: f.animals ? Number(f.animals) : null, nextContact: f.nextContact || null }), "Guardado").then((ok) => ok && changed());
    }}>
      <div className="card-head" style={{ margin: 0 }}><h2>Datos y seguimiento</h2><StageBadge stage={d.stage} /></div>
      <label className="field">Nombre<input className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
      <label className="field">Celular<input className="input" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
      <label className="field">Municipio<input className="input" value={f.place} onChange={(e) => setF({ ...f, place: e.target.value })} /></label>
      <label className="field">Etapa
        <select className="input" value={f.stage} onChange={(e) => setF({ ...f, stage: e.target.value as Stage })}>{LEAD_STAGES.map((s) => <option key={s} value={s}>{STAGE_NAMES[s]}</option>)}</select>
      </label>
      <label className="field">De dónde llegó
        <select className="input" value={f.source} onChange={(e) => setF({ ...f, source: e.target.value as Source })}>{SOURCES.map((s) => <option key={s} value={s}>{SOURCE_NAMES[s]}</option>)}</select>
      </label>
      <label className="field">Animales (aprox.)<input className="input" inputMode="numeric" value={f.animals} onChange={(e) => setF({ ...f, animals: e.target.value.replace(/\D/g, "") })} /></label>
      <label className="field">Próximo contacto
        <div className="row"><input className="input grow" type="date" value={f.nextContact} onChange={(e) => setF({ ...f, nextContact: e.target.value })} /><button type="button" className="btn ghost small" onClick={() => setF({ ...f, nextContact: addDays(today(), 7) })}>En 1 semana</button></div>
      </label>
      <div className="row">
        <button type="button" className="btn danger small" disabled={busy} onClick={async () => {
          if (confirm(`¿Borrar a ${d.name} y su historial? No se puede deshacer.`) && (await run(() => api.deleteLead(d.id), "Prospecto borrado"))) location.hash = "#/prospectos";
        }}>Borrar</button>
        <span className="grow" />
        <button className="btn" disabled={busy}>Guardar</button>
      </div>
    </form>
  );
}
