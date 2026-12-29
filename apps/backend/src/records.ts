import { z } from "zod";
import type { SyncTable } from "@trazagro/shared";

/**
 * Shape check for synced records, table by table (domain.ts). Every phone of a farm downloads what one member
 * uploads, so a bad record (a number as text, a 1 MB note, a list where a name goes) could break the app of the
 * whole team. Known fields must have the right type and a sane size; unknown fields are kept (newer app versions
 * may add some), but the record as a whole has a size limit.
 */
const id = z.string().min(1).max(64);
const text = (max = 200) => z.string().max(max);
const day = z.string().max(40);
const num = z.number().finite();
const opt = <T extends z.ZodTypeAny>(t: T) => t.nullish();

const base = { id, createdAt: opt(day), updatedAt: opt(day), deleted: opt(z.boolean()) };
const inFarm = { ...base, farmId: id };

const SCHEMAS: Record<SyncTable, z.ZodTypeAny> = {
  farms: z.object({
    ...base, name: text(120), municipality: opt(text(120)), department: opt(text(120)), hectares: opt(num.min(0).max(1_000_000)),
    icaRegistration: opt(text(60)), milkPrice: opt(num.min(0).max(1_000_000)), milkAutoFrom: opt(day), isDemo: opt(z.union([z.boolean(), num])),
  }).passthrough(),
  lots: z.object({ ...inFarm, name: text(120), purpose: opt(text(60)), maxDays: opt(num), restDays: opt(num), hectares: opt(num.min(0).max(1_000_000)), capacity: opt(num.min(0).max(100_000)) }).passthrough(),
  animals: z.object({
    ...inFarm, lotId: opt(text(64)), tagVisual: opt(text(40)), rfid: opt(text(40)), name: opt(text(80)), sex: opt(text(20)),
    breed: opt(text(80)), birthDate: opt(day), origin: opt(text(20)), motherId: opt(text(64)), fatherId: opt(text(64)),
    sireNote: opt(text(200)), priorCalvings: opt(num.min(0).max(30)), tags: opt(z.array(text(40)).max(30)), status: opt(text(20)),
  }).passthrough(),
  products: z.object({
    ...inFarm, name: text(120), kind: opt(text(30)), unit: opt(text(30)), stock: opt(num), withdrawalMilkDays: opt(num.min(0).max(3650)),
    withdrawalMeatDays: opt(num.min(0).max(3650)), expiresOn: opt(day), minStock: opt(num), mlPerDose: opt(num), packSize: opt(num), packName: opt(text(60)),
  }).passthrough(),
  stock: z.object({ ...inFarm, productId: id, quantity: num.min(-1e9).max(1e9), date: day, note: opt(text(200)), createdBy: opt(text(80)) }).passthrough(),
  events: z.object({
    ...inFarm, animalId: id, type: text(30), date: day, productId: opt(text(64)), productName: opt(text(120)),
    withdrawalMilkDays: opt(num.min(0).max(3650)), withdrawalMeatDays: opt(num.min(0).max(3650)), dose: opt(text(60)), quantity: opt(num),
    weightKg: opt(num.min(0).max(5000)), weightMethod: opt(text(20)), calfId: opt(text(64)), sireId: opt(text(64)), symptom: opt(text(30)), notes: opt(text(2000)), createdBy: opt(text(80)),
  }).passthrough(),
  movements: z.object({
    ...inFarm, kind: text(20), category: text(80), amount: num.min(-1e12).max(1e12), date: day, description: opt(text(300)),
    animalId: opt(text(64)), receiptUri: opt(text(500)), liters: opt(num.min(0).max(10_000_000)), unitPrice: opt(num.min(0).max(1e9)), milkFrom: opt(day), createdBy: opt(text(80)),
  }).passthrough(),
  milk: z.object({ ...inFarm, date: day, session: opt(text(10)), animalId: opt(text(64)), liters: num.min(0).max(100_000), use: opt(z.enum(["venta", "terneros", "casa"])), createdBy: opt(text(80)) }).passthrough(),
  notes: z.object({ ...inFarm, title: text(200), date: day, time: text(5), shared: opt(z.boolean()), createdBy: opt(text(80)) }).passthrough(),
};

/** Largest record accepted, as JSON. The biggest real ones (an event with a long note) are ~3 KB. */
const MAX_BYTES = 16_000;

/** Undefined when the record is fine; otherwise a short reason for the person who sent it. */
export function badRecord(table: SyncTable, payload: Record<string, unknown>): string | undefined {
  if (JSON.stringify(payload).length > MAX_BYTES) return "El registro es demasiado grande";
  const r = SCHEMAS[table].safeParse(payload);
  if (r.success) return undefined;
  const issue = r.error.issues[0]!;
  return `Dato no válido en «${issue.path.join(".") || table}»`;
}
