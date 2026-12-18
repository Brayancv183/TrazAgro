import { useState } from "react";
import { BUILT_IN_OFFER_IDS, CATALOG, OFFER_ICONS, OFFER_PLACE_NAMES, OFFER_PLACES, QUOTED, addDays, type AdminOffer, type OfferPlace } from "@trazagro/shared";
import { api } from "../api";
import { date, Loading, Modal, money, Page, today, useAction, useLoad } from "../ui";

const ICON_NAMES: Record<(typeof OFFER_ICONS)[number], string> = {
  tag: "Arete", scan: "Lector", syringe: "Jeringa", milk: "Leche", box: "Caja", drop: "Gota", gps: "GPS", scale: "Báscula", layers: "Cerca",
};

type Draft = Omit<AdminOffer, "position" | "updatedAt" | "updatedBy">;
const blank = (): Draft => ({ id: "", pct: 10, title: "", detail: "", until: addDays(today(), 30), where: ["inicio"], action: "", ask: "Pedir", icon: "tag", active: true });

/** Offers the app shows on Inicio, in the Tienda and inside each module. The app picks up changes when it opens with signal. */
export function Ofertas() {
  const list = useLoad(() => api.offers(), []);
  const [edit, setEdit] = useState<{ draft: Draft; isNew: boolean }>();
  const { busy, run } = useAction();
  const t = today();
  const offers = list.data ?? [];
  const move = (i: number, by: number) => {
    const ids = offers.map((o) => o.id);
    const [x] = ids.splice(i, 1);
    ids.splice(i + by, 0, x!);
    run(() => api.orderOffers(ids)).then(list.reload);
  };
  return (
    <Page title="Ofertas" sub="Lo que la app les muestra a los ganaderos en Inicio, la Tienda y cada módulo. Los cambios llegan cuando abren la app con señal."
      actions={<button className="btn" onClick={() => setEdit({ draft: blank(), isNew: true })}>Nueva oferta</button>}>
      <Loading error={list.error} loading={list.loading}>
        <div className="card">
          {offers.length === 0 ? <div className="empty">No hay ofertas.</div> : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Orden</th><th>Oferta</th><th>Producto</th><th>Dónde aparece</th><th>Hasta</th><th>Estado</th><th /></tr></thead>
                <tbody>
                  {offers.map((o, i) => {
                    const product = o.productId ? CATALOG.find((c) => c.id === o.productId) : undefined;
                    const quote = o.quoteId ? QUOTED.find((c) => c.id === o.quoteId) : undefined;
                    const state = !o.active ? ["Pausada", "perdido"] : o.until < t ? ["Vencida", "bad"] : ["Publicada", "ok"];
                    return (
                      <tr key={o.id}>
                        <td className="small">
                          <div className="row" style={{ gap: 4, flexWrap: "nowrap" }}>
                            <button className="btn ghost small" aria-label="Subir" disabled={busy || i === 0} onClick={() => move(i, -1)}>↑</button>
                            <button className="btn ghost small" aria-label="Bajar" disabled={busy || i === offers.length - 1} onClick={() => move(i, 1)}>↓</button>
                          </div>
                        </td>
                        <td><div className="name">{o.title}</div><div className="sub">{o.detail}</div></td>
                        <td className="small">{product ? <>{product.name}<div className="sub">{o.pct ? `${money(product.price)} → ${money(Math.round((product.price * (100 - o.pct)) / 10000) * 100)}` : money(product.price)}</div></> : quote ? <>{quote.name}<div className="sub">Por cotizar</div></> : "Lista para reponer"}</td>
                        <td className="small">{o.where.length ? o.where.map((w) => OFFER_PLACE_NAMES[w]).join(", ") : "Solo en la Tienda"}</td>
                        <td className="small">{o.until >= "2099" ? "Sin fin" : date(o.until)}</td>
                        <td><span className={`badge ${state[1]}`}>{state[0]}</span></td>
                        <td className="num">
                          <div className="row" style={{ justifyContent: "flex-end", gap: 6 }}>
                            <button className="btn light small" disabled={busy} onClick={() => run(() => api.saveOffer({ ...strip(o), active: !o.active }), o.active ? "Oferta pausada" : "Oferta publicada").then(list.reload)}>{o.active ? "Pausar" : "Publicar"}</button>
                            <button className="btn small" onClick={() => setEdit({ draft: { ...strip(o), active: o.active }, isNew: false })}>Editar</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Loading>
      {edit ? <OfferForm start={edit.draft} isNew={edit.isNew} onClose={() => setEdit(undefined)} done={list.reload} /> : null}
    </Page>
  );
}

const strip = ({ position: _p, updatedAt: _u, updatedBy: _b, ...o }: AdminOffer) => o;

function OfferForm({ start, isNew, onClose, done }: { start: Draft; isNew: boolean; onClose: () => void; done: () => void }) {
  const [o, setO] = useState<Draft>(start);
  const { busy, run } = useAction();
  const kind = o.productId ? "producto" : o.quoteId ? "cotizar" : "reponer";
  const builtIn = BUILT_IN_OFFER_IDS.includes(o.id);
  const set = (patch: Partial<Draft>) => setO({ ...o, ...patch });
  const togglePlace = (w: OfferPlace) => set({ where: o.where.includes(w) ? o.where.filter((x) => x !== w) : [...o.where, w] });
  return (
    <Modal title={isNew ? "Nueva oferta" : "Editar oferta"} onClose={onClose}>
      <form className="stack" style={{ gap: 12 }} onSubmit={async (e) => {
        e.preventDefault();
        const ok = await run(() => api.saveOffer({ ...o, productId: kind === "producto" ? o.productId : undefined, quoteId: kind === "cotizar" ? o.quoteId : undefined, pct: kind === "producto" ? o.pct : 0 }), "Oferta guardada");
        if (ok) { onClose(); done(); }
      }}>
        {isNew ? (
          <label className="field">Código (no se puede cambiar después)
            <input className="input" required pattern="[a-z0-9-]{3,40}" value={o.id} onChange={(e) => set({ id: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })} placeholder="of-navidad" />
          </label>
        ) : builtIn ? <div className="notice small">Esta oferta la pide una pantalla de la app por su código: si la pausas, deja de salir ahí.</div> : null}
        <div className="field">Qué se ofrece
          <div className="checks">
            <label className="check"><input type="radio" checked={kind === "producto"} onChange={() => set({ productId: CATALOG[0]!.id, quoteId: undefined })} /> Producto con descuento</label>
            <label className="check"><input type="radio" checked={kind === "cotizar"} onChange={() => set({ quoteId: QUOTED[0]!.id, productId: undefined, pct: 0 })} /> Insumo por cotizar</label>
            <label className="check"><input type="radio" checked={kind === "reponer"} onChange={() => set({ productId: undefined, quoteId: undefined, pct: 0 })} /> Lista para reponer</label>
          </div>
        </div>
        {kind === "producto" ? (
          <div className="grid cols-2">
            <label className="field">Producto
              <select className="input" value={o.productId} onChange={(e) => set({ productId: e.target.value })}>{CATALOG.map((c) => <option key={c.id} value={c.id}>{c.name} · {money(c.price)}</option>)}</select>
            </label>
            <label className="field">Descuento (%)
              <input className="input" type="number" min={0} max={90} value={o.pct} onChange={(e) => set({ pct: Math.max(0, Math.min(90, Number(e.target.value) || 0)) })} />
            </label>
          </div>
        ) : kind === "cotizar" ? (
          <label className="field">Insumo
            <select className="input" value={o.quoteId} onChange={(e) => set({ quoteId: e.target.value })}>{QUOTED.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          </label>
        ) : null}
        <label className="field">Título (máx. 60)<input className="input" required maxLength={60} value={o.title} onChange={(e) => set({ title: e.target.value })} placeholder="Kit de aretes con 10 % menos" /></label>
        <label className="field">Detalle (máx. 90)<input className="input" required maxLength={90} value={o.detail} onChange={(e) => set({ detail: e.target.value })} /></label>
        <label className="field">Qué hacer, dentro del módulo (máx. 140)<input className="input" required maxLength={140} value={o.action} onChange={(e) => set({ action: e.target.value })} placeholder="Identifícalos con el kit de aretes con chip" /></label>
        <div className="grid cols-3">
          <label className="field">Botón (máx. 30)<input className="input" required maxLength={30} value={o.ask} onChange={(e) => set({ ask: e.target.value })} /></label>
          <label className="field">Ícono
            <select className="input" value={o.icon} onChange={(e) => set({ icon: e.target.value })}>{OFFER_ICONS.map((i) => <option key={i} value={i}>{ICON_NAMES[i]}</option>)}</select>
          </label>
          <label className="field">Hasta<input className="input" type="date" required value={o.until} onChange={(e) => set({ until: e.target.value })} /></label>
        </div>
        <div className="field">Dónde aparece (además de la Tienda)
          <div className="checks">
            {OFFER_PLACES.map((w) => <label key={w} className="check"><input type="checkbox" checked={o.where.includes(w)} onChange={() => togglePlace(w)} /> {OFFER_PLACE_NAMES[w]}</label>)}
          </div>
        </div>
        <label className="check" style={{ justifySelf: "start" }}><input type="checkbox" checked={o.active} onChange={(e) => set({ active: e.target.checked })} /> Publicada</label>
        <div className="row">
          {!isNew ? <button type="button" className="btn danger small" disabled={busy} onClick={async () => {
            if (confirm(`¿Borrar la oferta «${o.title}»? Para quitarla un tiempo es mejor pausarla.`) && (await run(() => api.deleteOffer(o.id), "Oferta borrada"))) { onClose(); done(); }
          }}>Borrar</button> : null}
          <span className="grow" />
          <button type="button" className="btn ghost" onClick={onClose}>Cancelar</button>
          <button className="btn" disabled={busy}>Guardar</button>
        </div>
      </form>
    </Modal>
  );
}
