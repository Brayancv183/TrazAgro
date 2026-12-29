import { useState } from "react";
import { View } from "react-native";
import { useSQLiteContext } from "expo-sqlite";
import { appliedProduct, colors, doseAmount, num, plural, shortDate, todayDay, type AnimalEvent, type EventType, type Product } from "@trazagro/shared";
import { deleteEvents, sameBatch, updateEvents, type EventFix } from "../../db/repo";
import { useDbQuery } from "../../lib/useDb";
import { DateField, splitDay, toDay } from "../DateField";
import { Button, Chip, Field, Sheet, Txt } from "../kit";

const NAME: Partial<Record<EventType, string>> = {
  vacuna: "vacuna", tratamiento: "tratamiento", desparasitacion: "desparasitación", pesaje: "pesaje", nota: "nota",
  servicio: "servicio", diagnostico: "palpación", secado: "secado", aborto: "aborto",
};
const FEMININE: EventType[] = ["vacuna", "desparasitacion", "nota", "diagnostico"];
const KIND: Partial<Record<EventType, Product["kind"]>> = { vacuna: "vacuna", tratamiento: "medicina", desparasitacion: "medicina" };
const decimal = (t: string) => Number(t.replace(",", ".")) || 0;
const clean = (t: string) => t.replace(/[^\d,.]/g, "").replace(".", ",");
const show = (n?: number) => (n === undefined ? "" : String(n).replace(".", ","));

/** «Corregir registro»: fixes or deletes a vaccine, treatment, weighing or note already saved, on one animal or on all of the same job. */
export function EventFixSheet({ event, products, onClose, onSaved }: { event?: AnimalEvent; products: Product[]; onClose: () => void; onSaved: (message: string) => void }) {
  const title = event ? `Corregir ${NAME[event.type] ?? "registro"}` : "";
  return (
    <Sheet open={!!event} onClose={onClose} title={title}>
      {event ? <FixForm key={event.id} e={event} products={products} onSaved={onSaved} /> : null}
    </Sheet>
  );
}

function FixForm({ e, products, onSaved }: { e: AnimalEvent; products: Product[]; onSaved: (message: string) => void }) {
  const db = useSQLiteContext();
  const today = todayDay();
  const { data: batch } = useDbQuery((d) => sameBatch(d, e), [e.id]);
  const startDose = show(e.quantity ?? (e.dose ? doseAmount(e.dose) : undefined));
  const [all, setAll] = useState(false);
  const [date, setDate] = useState(splitDay(e.date));
  const [kg, setKg] = useState(show(e.weightKg));
  const [productId, setProductId] = useState(e.productId);
  const [dose, setDose] = useState(startDose);
  const [notes, setNotes] = useState(e.notes ?? "");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const options = products.filter((p) => p.kind === KIND[e.type]);
  const product = products.find((p) => p.id === productId);
  const applied = appliedProduct(e, products);
  const hasNotes = ["vacuna", "tratamiento", "desparasitacion", "pesaje", "nota", "aborto"].includes(e.type);
  const others = (batch?.length ?? 1) - 1;
  const targets = all && batch ? batch : [e];
  const word = NAME[e.type] ?? "registro";

  async function run(work: () => Promise<void>, message: string) {
    setBusy(true);
    try {
      await work();
      onSaved(message);
    } catch {
      setError("No se pudo guardar. Intenta de nuevo.");
      setBusy(false);
    }
  }

  function save() {
    const day = toDay(date);
    if (!day || day > today) return setError("Revisa la fecha: no puede ser futura.");
    const fix: EventFix = { date: day };
    if (e.type === "pesaje") {
      if (!(decimal(kg) > 0 && decimal(kg) < 2000)) return setError("Revisa el peso, en kilos.");
      if (!all) fix.weightKg = decimal(kg);
    }
    if (e.type === "nota" && !notes.trim()) return setError("Escribe la nota, o borra el registro.");
    if (hasNotes) fix.notes = notes.trim() || undefined;
    if (product && (product.id !== e.productId || dose !== startDose)) {
      const quantity = decimal(dose);
      if (!(quantity > 0)) return setError(`Escribe la dosis por animal, en ${product.unit}.`);
      // What these records had already taken from the same product counts as available.
      const had = targets.reduce((n, x) => n + (x.productId === product.id ? x.quantity ?? 0 : 0), 0);
      if (quantity * targets.length > product.stock + had) return setError(`No alcanza: hay ${num(product.stock + had)} ${product.unit} de ${product.name}.`);
      Object.assign(fix, { productId: product.id, quantity, dose: `${num(quantity, 2)} ${product.unit}` });
    }
    return run(() => updateEvents(db, targets, fix), targets.length > 1 ? `Corregidos ${targets.length} registros` : "Registro corregido");
  }

  function remove() {
    if (!confirm) return setConfirm(true);
    return run(() => deleteEvents(db, targets), targets.length > 1 ? `Borrados ${targets.length} registros` : "Registro borrado");
  }

  return (
    <View style={{ gap: 12 }}>
      <Txt size={14} color={colors.textMuted}>{[applied?.name, e.dose, shortDate(e.date, today)].filter(Boolean).join(" · ")}</Txt>
      {others > 0 ? (
        <View style={{ gap: 6 }}>
          <Txt w="semibold" size={14} color={colors.textMuted}>{`Se anotó igual en ${plural(others, "animal más", "animales más")}. ¿Qué corriges?`}</Txt>
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            <Chip label="Solo este animal" active={!all} onPress={() => { setAll(false); setConfirm(false); }} />
            <Chip label={`Los ${others + 1} animales`} active={all} onPress={() => { setAll(true); setConfirm(false); }} />
          </View>
        </View>
      ) : null}
      <DateField label="Fecha" value={date} onChange={(v) => { setError(undefined); setDate(v); }} />
      {e.type === "pesaje" && !all ? <Field label="Peso (kg)" value={kg} onChangeText={(t) => { setError(undefined); setKg(clean(t)); }} keyboardType="decimal-pad" /> : null}
      {e.productId && options.length ? (
        <>
          <Txt w="semibold" size={14} color={colors.textMuted}>Producto</Txt>
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            {options.map((p) => <Chip key={p.id} label={p.name} active={p.id === productId} onPress={() => { setError(undefined); setProductId(p.id); }} />)}
          </View>
          {product ? <Field label={`Dosis por animal (${product.unit})`} value={dose} onChangeText={(t) => { setError(undefined); setDose(clean(t)); }} keyboardType="decimal-pad" /> : null}
        </>
      ) : null}
      {hasNotes ? <Field label={e.type === "nota" ? "Nota" : "Nota (opcional)"} value={notes} onChangeText={(t) => { setError(undefined); setNotes(t); }} multiline maxLength={1000} /> : null}
      {error ? <Txt w="semibold" size={13} color={colors.danger}>{error}</Txt> : null}
      <Button label="Guardar corrección" disabled={busy} onPress={save} />
      <Button kind={confirm ? "danger" : "ghost"} icon="trash" disabled={busy} onPress={remove}
        label={confirm ? (targets.length > 1 ? `Sí, borrar los ${targets.length} registros` : `Sí, borrar est${FEMININE.includes(e.type) ? "a" : "e"} ${word}`) : "Borrar registro"} />
      <Txt size={12} color={confirm ? colors.danger : colors.textMuted} style={{ textAlign: "center" }}>
        {confirm ? `Se borra también en los demás celulares de la finca.${e.productId ? " Lo que se usó vuelve al inventario." : ""}` : "El inventario, los días de retiro y los reportes se ajustan solos."}
      </Txt>
    </View>
  );
}
