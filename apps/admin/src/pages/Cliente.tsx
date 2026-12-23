import { useEffect, useState } from "react";
import { NEXT_PLAN, PLAN_LIST, PLANS, ROLE_LABEL, SOURCE_NAMES, SOURCES, STAGE_NAMES, STAGES, TRIAL_DAYS, addDays, type ClientDetail, type PlanId, type Role, type Source, type Stage } from "@trazagro/shared";
import { api } from "../api";
import { Notes } from "./Notes";
import { ago, date, Loading, Modal, num, Page, phone, PlanBadge, StageBadge, today, useAction, useCan, useLoad, whatsapp } from "../ui";

export function Cliente({ id }: { id: string }) {
  const c = useLoad(() => api.client(id), [id]);
  const can = useCan();
  const d = c.data;
  return (
    <>
      <a className="back" href="#/clientes">← Clientes</a>
      <Loading error={c.error} loading={c.loading}>
        {d ? (
          <Page title={d.name ?? phone(d.phone)} sub={<>{phone(d.phone)}{d.place ? ` · ${d.place}` : ""} · Se registró el {date(d.createdAt)}</>}
            actions={<>
              <a className="btn" href={whatsapp(d.phone, `Hola${d.name ? ` ${d.name.split(" ")[0]}` : ""}, te escribimos de TrazAgro.`)} target="_blank" rel="noreferrer">Escribir por WhatsApp</a>
              <a className="btn ghost" href={`tel:${d.phone}`}>Llamar</a>
            </>}>
            <div className="split">
              <div className="stack">
                <div className="grid cols-3">
                  <div className="card kpi"><span className="label">Animales activos</span><span className="value">{num(d.animals)}</span><span className="hint">En sus fincas como dueño</span></div>
                  <div className="card kpi"><span className="label">Usó la app</span><span className="value" style={{ fontSize: 22 }}>{ago(d.lastSeen)}</span><span className="hint">{d.lastSeen ? date(d.lastSeen) : "No ha abierto la app con cuenta"}</span></div>
                  <div className="card kpi"><span className="label">VetConecta</span><span className="value">{num(d.vetQuestions30)}</span><span className="hint">Preguntas en 30 días</span></div>
                </div>
                <div className="card">
                  <h2>Fincas</h2>
                  {d.farmsList.length === 0 ? <div className="empty">Todavía no tiene fincas en la nube.</div> : (
                    <div className="table-wrap">
                      <table>
                        <thead><tr><th>Finca</th><th>Su rol</th><th className="num">Animales</th><th className="num">Personas</th><th>Última copia</th></tr></thead>
                        <tbody>
                          {d.farmsList.map((f) => (
                            <tr key={f.id}>
                              <td><div className="name">{f.name}</div><div className="sub">{f.place ?? "—"}</div></td>
                              <td className="small">{ROLE_LABEL[f.role as Role] ?? f.role}</td>
                              <td className="num">{num(f.animals)}</td>
                              <td className="num">{num(f.members)}</td>
                              <td className="small">{ago(f.lastSync)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <p className="muted small" style={{ marginBottom: 0 }}>Por privacidad el panel muestra solo cuántos animales hay, no sus datos.</p>
                </div>
                <Notes notes={d.notes} add={(kind, text) => api.addClientNote(d.id, kind, text)} changed={c.reload} />
              </div>
              <div className="stack">
                <FollowCard d={d} changed={c.reload} />
                <PlanCard d={d} changed={c.reload} edit={can("planes")} />
                {can("sesiones") ? <SafetyCard d={d} /> : null}
              </div>
            </div>
          </Page>
        ) : null}
      </Loading>
    </>
  );
}

function FollowCard({ d, changed }: { d: ClientDetail; changed: () => void }) {
  const [stage, setStage] = useState<Stage | "">("");
  const [source, setSource] = useState<Source | "">(d.source ?? "");
  const [next, setNext] = useState(d.nextContact ?? "");
  const [tags, setTags] = useState(d.tags.join(", "));
  const { busy, run } = useAction();
  useEffect(() => { setSource(d.source ?? ""); setNext(d.nextContact ?? ""); setTags(d.tags.join(", ")); setStage(""); }, [d]);
  return (
    <form className="card stack" style={{ gap: 12 }} onSubmit={(e) => {
      e.preventDefault();
      run(() => api.setCrm(d.id, {
        ...(stage ? { stage } : {}),
        source: source || null, nextContact: next || null, tags: tags.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 10),
      }), "Seguimiento guardado").then((ok) => ok && changed());
    }}>
      <div className="card-head" style={{ margin: 0 }}><h2>Seguimiento</h2><StageBadge stage={d.stage} /></div>
      <label className="field">Etapa
        <select className="input" value={stage} onChange={(e) => setStage(e.target.value as Stage)}>
          <option value="">Dejar como está ({STAGE_NAMES[d.stage]})</option>
          {STAGES.filter((s) => s !== "prospecto").map((s) => <option key={s} value={s}>{STAGE_NAMES[s]}</option>)}
        </select>
      </label>
      <label className="field">De dónde llegó
        <select className="input" value={source} onChange={(e) => setSource(e.target.value as Source)}>
          <option value="">Sin saber</option>
          {SOURCES.map((s) => <option key={s} value={s}>{SOURCE_NAMES[s]}</option>)}
        </select>
      </label>
      <label className="field">Próximo contacto
        <div className="row">
          <input className="input grow" type="date" value={next} onChange={(e) => setNext(e.target.value)} />
          <button type="button" className="btn ghost small" onClick={() => setNext(addDays(today(), 7))}>En 1 semana</button>
        </div>
      </label>
      <label className="field">Etiquetas (separadas por coma)
        <input className="input" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="leche, Huila, comité" />
      </label>
      <div className="row">
        <button type="button" className="link-btn" style={{ color: "var(--hoja)" }} disabled={busy} onClick={() => run(() => api.setCrm(d.id, { stage: null }), "La etapa vuelve a calcularse sola").then((ok) => ok && changed())}>Etapa automática</button>
        <span className="grow" />
        <button className="btn" disabled={busy}>Guardar</button>
      </div>
    </form>
  );
}

function PlanCard({ d, changed, edit }: { d: ClientDetail; changed: () => void; edit: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="card stack" style={{ gap: 10 }}>
      <div className="card-head" style={{ margin: 0 }}><h2>Plan</h2><PlanBadge plan={d.effective} trial={d.trialUntil} /></div>
      <dl className="facts">
        <dt>Plan pagado</dt><dd>{PLANS[d.plan].name}{d.until ? ` hasta el ${date(d.until)}` : d.plan === "gratis" ? "" : " sin fecha de fin"}</dd>
        <dt>Prueba gratis</dt><dd>{d.trialUntil ? `Hasta el ${date(d.trialUntil)}` : d.trialUsed ? "Ya la usó" : "No la ha usado"}</dd>
        <dt>Fincas propias</dt><dd>{num(d.farms)}{PLANS[d.effective].farms !== null ? ` de ${PLANS[d.effective].farms}` : ""}</dd>
        <dt>Animales</dt><dd>{num(d.animals)}{PLANS[d.effective].animals !== null ? ` de ${PLANS[d.effective].animals}` : ""}</dd>
      </dl>
      {edit ? <button className="btn light" onClick={() => setOpen(true)}>Cambiar plan</button> : <p className="muted small" style={{ margin: 0 }}>Solo un administrador cambia el plan.</p>}
      {open ? <PlanModal d={d} onClose={() => setOpen(false)} changed={changed} /> : null}
    </div>
  );
}

function PlanModal({ d, onClose, changed }: { d: ClientDetail; onClose: () => void; changed: () => void }) {
  const [plan, setPlan] = useState<PlanId>(d.plan);
  const [until, setUntil] = useState(d.until ?? addDays(today(), 30));
  const [trial, setTrial] = useState<"keep" | "give" | "end">("keep");
  const { busy, run } = useAction();
  const trialPlan = NEXT_PLAN[d.plan] ?? "esencial";
  return (
    <Modal title="Cambiar plan" onClose={onClose}>
      <div className="notice warn small">Mientras no estén los pagos por Google Play, el plan se pone a mano cuando el cliente paga por transferencia o convenio. Queda en el registro con tu número.</div>
      <label className="field">Plan
        <select className="input" value={plan} onChange={(e) => setPlan(e.target.value as PlanId)}>
          {PLAN_LIST.map((p) => <option key={p.id} value={p.id}>{p.month ? `${p.name} · $${p.month.toLocaleString("es-CO")} al mes${p.per ? ` ${p.per}` : ""}` : p.name}</option>)}
        </select>
      </label>
      {plan !== "gratis" ? (
        <label className="field">Pagado hasta
          <div className="row">
            <input className="input grow" type="date" value={until} onChange={(e) => setUntil(e.target.value)} required />
            <button type="button" className="btn ghost small" onClick={() => setUntil(addDays(today(), 30))}>1 mes</button>
            <button type="button" className="btn ghost small" onClick={() => setUntil(addDays(today(), 365))}>1 año</button>
          </div>
        </label>
      ) : null}
      <div className="field">Prueba gratis
        <div className="checks">
          <label className="check"><input type="radio" checked={trial === "keep"} onChange={() => setTrial("keep")} /> Dejarla como está</label>
          <label className="check"><input type="radio" checked={trial === "give"} onChange={() => setTrial("give")} /> Dar {TRIAL_DAYS} días de {PLANS[trialPlan].name}</label>
          {d.trialUntil ? <label className="check"><input type="radio" checked={trial === "end"} onChange={() => setTrial("end")} /> Terminarla hoy</label> : null}
        </div>
      </div>
      <div className="row">
        <span className="grow" />
        <button className="btn ghost" onClick={onClose}>Cancelar</button>
        <button className="btn" disabled={busy || (plan !== "gratis" && !until)} onClick={async () => {
          const ok = await run(() => api.setPlan(d.id, {
            plan, until: plan === "gratis" ? null : until,
            ...(trial === "give" ? { trial: { plan: trialPlan, until: addDays(today(), TRIAL_DAYS) } } : trial === "end" ? { trial: null } : {}),
          }), "Plan cambiado");
          if (ok) { onClose(); changed(); }
        }}>Guardar plan</button>
      </div>
    </Modal>
  );
}

function SafetyCard({ d }: { d: ClientDetail }) {
  const { busy, run } = useAction();
  return (
    <div className="card stack" style={{ gap: 10 }}>
      <h2 style={{ margin: 0 }}>Cuenta</h2>
      {d.vet ? <p className="small" style={{ margin: 0 }}>Es veterinario en VetConecta: <b>{d.vet.name}</b> {d.vet.verified ? <span className="badge ok">Verificado</span> : <a href="#/veterinarios">Por revisar</a>}</p> : null}
      <p className="small muted" style={{ margin: 0 }}>Si perdió o le robaron el celular, cierra sus sesiones: tendrá que entrar otra vez con el código SMS. Sus datos no se borran.</p>
      <button className="btn danger" disabled={busy} onClick={() => {
        if (confirm(`¿Cerrar la sesión de ${d.name ?? phone(d.phone)} en todos sus celulares?`)) run(() => api.endSessions(d.id), "Sesiones cerradas");
      }}>Cerrar sus sesiones</button>
    </div>
  );
}
