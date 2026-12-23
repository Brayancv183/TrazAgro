import { useState } from "react";
import { ORDER_STATUS_NAMES, ORDER_STATUSES, orderTotal, type AdminOrder, type OrderStatus } from "@trazagro/shared";
import { api } from "../api";
import { date, Loading, money, num, Page, Pager, phone, useAction, useLoad, whatsapp } from "../ui";

const TONE: Record<OrderStatus, string> = { nuevo: "en_prueba", cotizado: "contactado", entregado: "ok", cancelado: "bad" };

/** What to write to the client about their order: the lines as they asked for them. */
const message = (o: AdminOrder) => [
  `Hola${o.name ? ` ${o.name.split(" ")[0]}` : ""}, te escribimos de TrazAgro por tu pedido del ${date(o.createdAt)}:`,
  ...o.lines.map((l) => `• ${num(l.qty)} × ${l.name}`), ...o.quoted.map((q) => `• ${q}`),
].join("\n");

/** Orders sent from the Tienda of the app. The prices are the ones the person saw: confirm them before charging. */
export function Pedidos() {
  const [q, setQ] = useState({ q: "", status: "nuevo", page: 0 });
  const [typed, setTyped] = useState("");
  const list = useLoad(() => api.orders(q), [q.q, q.status, q.page]);
  return (
    <Page title="Pedidos" sub="Lo que piden desde la Tienda de la app. Cotiza por WhatsApp y cambia el estado: el ganadero lo ve en su celular.">
      <div className="card stack" style={{ marginBottom: 16 }}>
        <form className="row" onSubmit={(e) => { e.preventDefault(); setQ({ ...q, q: typed, page: 0 }); }}>
          <input className="input search grow" type="search" placeholder="Buscar por nombre, celular, finca o municipio" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Buscar pedidos" />
          <select className="input" style={{ width: "auto" }} value={q.status} onChange={(e) => setQ({ ...q, status: e.target.value, page: 0 })} aria-label="Estado">
            <option value="">Todos los estados</option>
            {ORDER_STATUSES.map((s) => <option key={s} value={s}>{ORDER_STATUS_NAMES[s]}</option>)}
          </select>
          <button className="btn">Buscar</button>
        </form>
      </div>
      <Loading error={list.error} loading={list.loading}>
        {list.data?.total === 0 ? <div className="card empty">{q.status === "nuevo" && !q.q ? "No hay pedidos nuevos." : "No hay pedidos con esos filtros."}</div> : null}
        <div className="stack">
          {(list.data?.rows ?? []).map((o) => <OrderCard key={o.id} o={o} changed={list.reload} />)}
          {list.data?.total ? <Pager page={q.page} total={list.data.total} one="pedido" many="pedidos" onPage={(page) => setQ({ ...q, page })} /> : null}
        </div>
      </Loading>
    </Page>
  );
}

function OrderCard({ o, changed }: { o: AdminOrder; changed: () => void }) {
  const [note, setNote] = useState(o.note ?? "");
  const { busy, run } = useAction();
  const total = orderTotal(o);
  const move = (status: OrderStatus) => run(() => api.editOrder(o.id, { status }), `Pedido ${ORDER_STATUS_NAMES[status].toLowerCase()}`).then((ok) => ok && changed());
  return (
    <article className="card stack" style={{ gap: 12 }} aria-label={`Pedido de ${o.name ?? phone(o.phone)}`}>
      <div className="card-head" style={{ margin: 0 }}>
        <div>
          <h2 style={{ margin: 0 }}><a href={`#/clientes/${o.clientId}`}>{o.name ?? phone(o.phone)}</a></h2>
          <span className="muted small">{[phone(o.phone), o.farmName, o.place, date(o.createdAt)].filter(Boolean).join(" · ")}</span>
        </div>
        <span className={`badge ${TONE[o.status]}`}>{ORDER_STATUS_NAMES[o.status]}</span>
      </div>
      <table>
        <tbody>
          {o.lines.map((l, i) => (
            <tr key={`${l.id}-${i}`}><td>{l.name}</td><td className="num">{num(l.qty)} {l.unit}</td><td className="num">{money(l.qty * l.unitPrice)}</td></tr>
          ))}
          {o.quoted.map((t, i) => <tr key={i}><td>{t}</td><td /><td className="num muted">Por cotizar</td></tr>)}
          {o.lines.length ? <tr><td><b>Total que vio en la app</b></td><td /><td className="num"><b>{money(total)}</b></td></tr> : null}
        </tbody>
      </table>
      {o.received ? <p className="small muted" style={{ margin: 0 }}>La finca marcó que le llegó el {date(o.received)}.</p> : null}
      <form className="row" onSubmit={(e) => { e.preventDefault(); run(() => api.editOrder(o.id, { note }), "El ganadero verá ese mensaje").then((ok) => ok && changed()); }}>
        <input className="input grow" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="Mensaje para el ganadero: «Llega el jueves por Coordinadora»" aria-label="Mensaje para el ganadero" />
        <button className="btn ghost small" disabled={busy || note.trim() === (o.note ?? "")}>Guardar mensaje</button>
      </form>
      <div className="row">
        <a className="btn small" href={whatsapp(o.phone, message(o))} target="_blank" rel="noreferrer">Escribir por WhatsApp</a>
        <span className="grow" />
        {o.status === "nuevo" ? <button className="btn light small" disabled={busy} onClick={() => move("cotizado")}>Ya lo coticé</button> : null}
        {o.status !== "entregado" && o.status !== "cancelado" ? <button className="btn light small" disabled={busy} onClick={() => move("entregado")}>Entregado</button> : null}
        {o.status !== "entregado" && o.status !== "cancelado"
          ? <button className="btn danger small" disabled={busy} onClick={() => { if (confirm("¿Cancelar este pedido? El ganadero lo verá cancelado.")) move("cancelado"); }}>Cancelar</button>
          : !o.received ? <button className="btn ghost small" disabled={busy} onClick={() => move("nuevo")}>Volver a nuevo</button> : null}
      </div>
    </article>
  );
}
