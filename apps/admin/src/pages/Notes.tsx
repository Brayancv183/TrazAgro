import { useState } from "react";
import { NOTE_KIND_NAMES, NOTE_KINDS, type Note, type NoteKind } from "@trazagro/shared";
import { api } from "../api";
import { phone, useAction } from "../ui";

const when = (iso: string) => new Date(iso).toLocaleString("es-CO", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

/** History of a client or prospect: write a note, log a call or open a support case. */
export function Notes({ notes, add, changed }: { notes: Note[]; add: (kind: NoteKind, text: string) => Promise<unknown>; changed: () => void }) {
  const [kind, setKind] = useState<NoteKind>("nota");
  const [text, setText] = useState("");
  const { busy, run } = useAction();

  return (
    <div className="card stack">
      <h2 style={{ margin: 0 }}>Historial</h2>
      <form className="stack" style={{ gap: 8 }} onSubmit={async (e) => {
        e.preventDefault();
        if (!text.trim()) return;
        if (await run(() => add(kind, text.trim()), kind === "soporte" ? "Caso abierto" : "Guardado")) { setText(""); changed(); }
      }}>
        <div className="checks" role="radiogroup" aria-label="Tipo">
          {NOTE_KINDS.map((k) => (
            <label key={k} className="check"><input type="radio" name="kind" checked={kind === k} onChange={() => setKind(k)} /> {NOTE_KIND_NAMES[k]}</label>
          ))}
        </div>
        <textarea className="input" placeholder={kind === "soporte" ? "¿Qué problema tiene? Queda abierto hasta que lo marques resuelto." : "Qué hablaron, qué quedó pendiente…"} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} aria-label="Texto de la nota" />
        <div className="row"><span className="grow" /><button className="btn" disabled={busy || !text.trim()}>{kind === "soporte" ? "Abrir caso" : "Guardar"}</button></div>
      </form>
      {notes.length === 0 ? <div className="empty">Todavía no hay nada escrito.</div> : (
        <div className="timeline">
          {notes.map((n) => (
            <div key={n.id} className={`note${n.kind === "soporte" ? ` case${n.resolved ? " done" : ""}` : ""}`}>
              <div className="meta">
                <span className={`badge${n.kind === "soporte" ? (n.resolved ? " ok" : " bad") : ""}`}>{n.kind === "soporte" ? (n.resolved ? "Caso resuelto" : "Caso abierto") : NOTE_KIND_NAMES[n.kind]}</span>
                <span>{when(n.createdAt)}</span>
                <span>· {phone(n.by)}</span>
                <span className="grow" />
                {n.kind === "soporte" ? (
                  <button className="btn light small" disabled={busy} onClick={() => run(() => api.editNote(n.id, { resolved: !n.resolved }), n.resolved ? "Caso reabierto" : "Caso resuelto").then(changed)}>{n.resolved ? "Reabrir" : "Marcar resuelto"}</button>
                ) : null}
                <button className="btn ghost small" disabled={busy} onClick={() => { if (confirm("¿Borrar esta nota?")) run(() => api.deleteNote(n.id), "Nota borrada").then(changed); }}>Borrar</button>
              </div>
              <p>{n.text}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
