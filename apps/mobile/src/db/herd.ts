/** Animals and their events: registration, health records, exits, transfers between own farms, ICA reports. Re-exported by ./repo. */
import type { SQLiteDatabase } from "expo-sqlite";
import { randomUUID } from "expo-crypto";
import { appliedProduct, newerStamp, type Animal, type AnimalEvent, type AnimalOrigin, type AnimalSex, type EventType, type Farm, type NoveltyKind, type Symptom, type WeightMethod } from "@trazagro/shared";
import { type Row, outbox, toAnimal, toEvent, toProduct } from "./core";
import { getFarm } from "./farms";
import { insertMovement } from "./money";

export async function listAnimals(db: SQLiteDatabase, farmId: string): Promise<Animal[]> {
  const rows = await db.getAllAsync<Row>(
    "SELECT * FROM animals WHERE farm_id = ? AND status = 'activo' ORDER BY COALESCE(tag_visual, name)",
    farmId,
  );
  return rows.map(toAnimal);
}

export async function getAnimal(db: SQLiteDatabase, id: string): Promise<Animal | null> {
  const r = await db.getFirstAsync<Row>("SELECT * FROM animals WHERE id = ?", id);
  return r ? toAnimal(r) : null;
}

/** Calves of a cow or of a bull of the herd. */
export async function listChildren(db: SQLiteDatabase, parentId: string): Promise<Animal[]> {
  const rows = await db.getAllAsync<Row>("SELECT * FROM animals WHERE mother_id = ? OR father_id = ? ORDER BY birth_date", parentId, parentId);
  return rows.map(toAnimal);
}

export async function findByTag(db: SQLiteDatabase, farmId: string, code: string): Promise<Animal | null> {
  const r = await db.getFirstAsync<Row>(
    "SELECT * FROM animals WHERE farm_id = ? AND (tag_visual = ? OR REPLACE(rfid,' ','') = REPLACE(?,' ','')) ORDER BY status = 'activo' DESC",
    farmId, code, code,
  );
  return r ? toAnimal(r) : null;
}

export async function listEvents(db: SQLiteDatabase, animalId: string): Promise<AnimalEvent[]> {
  const rows = await db.getAllAsync<Row>("SELECT * FROM events WHERE animal_id = ? AND deleted = 0 ORDER BY date DESC, created_at DESC", animalId);
  return rows.map(toEvent);
}

/** Events of every animal in a farm — used to compute withdrawal and weights for lists. */
export async function listFarmEvents(db: SQLiteDatabase, farmId: string): Promise<AnimalEvent[]> {
  const rows = await db.getAllAsync<Row>("SELECT * FROM events WHERE farm_id = ? AND deleted = 0", farmId);
  return rows.map(toEvent);
}

/** Writes an event whole, new or corrected, with its outbox row. Runs inside the caller's transaction. */
export async function putEvent(db: SQLiteDatabase, e: AnimalEvent, op: "insert" | "update"): Promise<void> {
  await db.runAsync(
    `INSERT INTO events (id,farm_id,animal_id,type,date,product_id,product_name,withdrawal_milk_days,withdrawal_meat_days,dose,quantity,weight_kg,weight_method,calf_id,sire_id,symptom,notes,created_by,created_at,updated_at,deleted)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET date=excluded.date, product_id=excluded.product_id, product_name=excluded.product_name, withdrawal_milk_days=excluded.withdrawal_milk_days,
       withdrawal_meat_days=excluded.withdrawal_meat_days, dose=excluded.dose, quantity=excluded.quantity, weight_kg=excluded.weight_kg, weight_method=excluded.weight_method,
       sire_id=excluded.sire_id, symptom=excluded.symptom, notes=excluded.notes, updated_at=excluded.updated_at, deleted=excluded.deleted`,
    e.id, e.farmId, e.animalId, e.type, e.date, e.productId ?? null, e.productName ?? null, e.withdrawalMilkDays ?? null, e.withdrawalMeatDays ?? null, e.dose ?? null, e.quantity ?? null,
    e.weightKg ?? null, e.weightMethod ?? null, e.calfId ?? null, e.sireId ?? null, e.symptom ?? null, e.notes ?? null, e.createdBy ?? null, e.createdAt, e.updatedAt ?? null, e.deleted ? 1 : 0,
  );
  await outbox(db, e.farmId, "events", e.id, op, e);
}

/** Records that can be corrected or deleted by hand. The others (births, exits, lot changes) also changed an animal. */
export const FIXABLE: readonly EventType[] = ["vacuna", "tratamiento", "desparasitacion", "pesaje", "nota", "servicio", "diagnostico", "secado", "aborto"];

/** The same record written for several animals at once (one vaccination day), itself included. */
export async function sameBatch(db: SQLiteDatabase, e: AnimalEvent): Promise<AnimalEvent[]> {
  const rows = await db.getAllAsync<Row>(
    "SELECT * FROM events WHERE farm_id = ? AND type = ? AND date = ? AND created_at = ? AND COALESCE(product_id,'') = ? AND deleted = 0",
    e.farmId, e.type, e.date, e.createdAt, e.productId ?? "");
  return rows.map(toEvent);
}

export type EventFix = Partial<Pick<AnimalEvent, "date" | "dose" | "quantity" | "weightKg" | "notes">> & { productId?: string };

/** Corrects one or several records. A new product brings its own name and withdrawal days. */
export async function updateEvents(db: SQLiteDatabase, events: AnimalEvent[], fix: EventFix): Promise<void> {
  await db.withTransactionAsync(async () => {
    const row = fix.productId ? await db.getFirstAsync<Row>("SELECT * FROM products WHERE id = ?", fix.productId) : null;
    const p = row ? toProduct(row) : undefined;
    for (const e of events) {
      const changed = p && p.id !== e.productId;
      await putEvent(db, {
        ...e, ...fix, productId: fix.productId ?? e.productId,
        ...(changed ? { productName: p.name, withdrawalMilkDays: p.withdrawalMilkDays, withdrawalMeatDays: p.withdrawalMeatDays } : {}),
        updatedAt: newerStamp(e),
      }, "update");
    }
  });
}

/** Deletes records written by mistake (tombstones, so they also go away on the other phones). What they used goes back to the inventory. */
export async function deleteEvents(db: SQLiteDatabase, events: AnimalEvent[]): Promise<void> {
  await db.withTransactionAsync(async () => {
    for (const e of events) await putEvent(db, { ...e, deleted: true, updatedAt: newerStamp(e) }, "update");
  });
}

export interface NewAnimalInput {
  farmId: string;
  lotId?: string;
  tagVisual?: string;
  rfid?: string;
  name?: string;
  sex: AnimalSex;
  breed?: string;
  birthDate: string;
  origin: AnimalOrigin;
  motherId?: string;
  /** The father, when he is one of the farm's animals. */
  fatherId?: string;
  sireNote?: string;
  /** Births from before she was registered. */
  priorCalvings?: number;
  purchase?: { seller: string; price: number; date: string };
}

export class DuplicateTagError extends Error {
  constructor(public existing: Animal) {
    super(`El arete ya está registrado (${existing.name ?? existing.tagVisual})`);
  }
}

/**
 * Registers an animal. A birth also adds a "parto" event to the mother; a purchase adds its
 * expense to the farm's books. Everything runs in one transaction with its outbox rows.
 */
export async function createAnimal(db: SQLiteDatabase, input: NewAnimalInput): Promise<Animal> {
  for (const code of [input.tagVisual, input.rfid]) {
    if (!code) continue;
    // A tag of an animal that already left (sold, dead) can be reused, as when editing.
    const existing = await findByTag(db, input.farmId, code);
    if (existing && existing.status === "activo") throw new DuplicateTagError(existing);
  }
  const now = new Date().toISOString();
  const animal: Animal = {
    id: randomUUID(), farmId: input.farmId, lotId: input.lotId, tagVisual: input.tagVisual || undefined,
    rfid: input.rfid || undefined, name: input.name || undefined, sex: input.sex, breed: input.breed,
    birthDate: input.birthDate, origin: input.origin, motherId: input.origin === "nacido" ? input.motherId : undefined,
    fatherId: input.fatherId, sireNote: input.sireNote, priorCalvings: input.priorCalvings || undefined, status: "activo", createdAt: now, updatedAt: now,
  };
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO animals (id,farm_id,lot_id,tag_visual,rfid,name,sex,breed,birth_date,origin,mother_id,father_id,sire_note,prior_calvings,status,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      animal.id, animal.farmId, animal.lotId ?? null, animal.tagVisual ?? null, animal.rfid ?? null, animal.name ?? null,
      animal.sex, animal.breed ?? null, animal.birthDate, animal.origin, animal.motherId ?? null, animal.fatherId ?? null, animal.sireNote ?? null, animal.priorCalvings ?? null,
      animal.status, now, now,
    );
    await outbox(db, animal.farmId, "animals", animal.id, "insert", animal);

    if (animal.motherId) {
      const birth: AnimalEvent = {
        id: randomUUID(), farmId: animal.farmId, animalId: animal.motherId, type: "parto",
        date: animal.birthDate, calfId: animal.id, createdAt: now,
      };
      await db.runAsync(
        "INSERT INTO events (id,farm_id,animal_id,type,date,calf_id,created_at) VALUES (?,?,?,?,?,?,?)",
        birth.id, birth.farmId, birth.animalId, birth.type, birth.date, birth.calfId!, now,
      );
      await outbox(db, animal.farmId, "events", birth.id, "insert", birth);
    }

    if (input.origin === "comprado" && input.purchase && input.purchase.price > 0) {
      const id = randomUUID();
      const label = animal.name ?? animal.tagVisual ?? "animal";
      const movement = {
        id, farmId: animal.farmId, kind: "gasto", category: "Compra de animales", amount: input.purchase.price,
        date: input.purchase.date, description: `Compra de ${label} a ${input.purchase.seller}`, animalId: animal.id, createdAt: now,
      };
      await db.runAsync(
        "INSERT INTO movements (id,farm_id,kind,category,amount,date,description,animal_id,created_at) VALUES (?,?,?,?,?,?,?,?,?)",
        id, movement.farmId, movement.kind, movement.category, movement.amount, movement.date, movement.description, animal.id, now,
      );
      await outbox(db, animal.farmId, "movements", id, "insert", movement);
    }
  });
  return animal;
}

export type RecordableType = "vacuna" | "tratamiento" | "desparasitacion" | "pesaje" | "nota";

export interface RecordInput {
  farmId: string;
  type: RecordableType;
  date: string;
  animalIds: string[];
  productId?: string;
  /** A product that is not in the inventory: its name and withdrawal days are written by hand and nothing is discounted. */
  product?: { name: string; withdrawalMilkDays: number; withdrawalMeatDays: number };
  dose?: string;
  /** Product used per animal, in the product's unit. */
  quantityEach?: number;
  /** For "pesaje": kilos per animal id. Animals without a weight are skipped. */
  weights?: Record<string, number>;
  weightMethod?: WeightMethod;
  /** For "tratamiento": why the animals are treated. */
  symptom?: Symptom;
  notes?: string;
  /** Optional evidence photo, kept on this phone and tied to each animal's event (Fotos documentales). */
  photo?: { uri: string; note?: string };
}

/** Records the same event for one or many animals in a single transaction. Returns how many were saved. */
export async function recordEvents(db: SQLiteDatabase, input: RecordInput): Promise<number> {
  const now = new Date().toISOString();
  const targets = input.type === "pesaje"
    ? input.animalIds.filter((id) => (input.weights?.[id] ?? 0) > 0)
    : input.animalIds;
  await db.withTransactionAsync(async () => {
    const row = input.productId ? await db.getFirstAsync<Row>("SELECT * FROM products WHERE id = ?", input.productId) : null;
    const p = row ? toProduct(row) : input.product;
    for (const animalId of targets) {
      const e: AnimalEvent = {
        id: randomUUID(), farmId: input.farmId, animalId, type: input.type, date: input.date,
        productId: input.productId, dose: input.dose, quantity: input.productId ? input.quantityEach : undefined,
        productName: p?.name, withdrawalMilkDays: p?.withdrawalMilkDays, withdrawalMeatDays: p?.withdrawalMeatDays,
        weightKg: input.type === "pesaje" ? input.weights![animalId] : undefined,
        weightMethod: input.type === "pesaje" ? input.weightMethod : undefined,
        symptom: input.type === "tratamiento" ? input.symptom : undefined, notes: input.notes, createdAt: now,
      };
      await putEvent(db, e, "insert");
      if (input.photo) {
        // Filed on the event's day so it lines up with the event in the ficha and in Fotos documentales.
        await db.runAsync("INSERT INTO photos (id,farm_id,animal_id,event_id,uri,note,created_at) VALUES (?,?,?,?,?,?,?)",
          randomUUID(), e.farmId, animalId, e.id, input.photo.uri, input.photo.note ?? null, `${input.date}T12:00:00.000Z`);
      }
    }
  });
  return targets.length;
}

/** Every animal of the farm, including those that already left (for ICA novelties and history). */
export async function listAllAnimals(db: SQLiteDatabase, farmId: string): Promise<Animal[]> {
  const rows = await db.getAllAsync<Row>("SELECT * FROM animals WHERE farm_id = ?", farmId);
  return rows.map(toAnimal);
}

export type ExitReason = "murio" | "venta_cria" | "venta_carne" | "sacrificio" | "perdido";

const EXIT_STATUS: Record<ExitReason, Animal["status"]> = {
  murio: "muerto", venta_cria: "vendido", venta_carne: "vendido", sacrificio: "sacrificado", perdido: "perdido",
};

const EXIT_LABEL: Record<ExitReason, string> = {
  murio: "Murió", venta_cria: "Vendido para cría o leche", venta_carne: "Vendido para carne", sacrificio: "Sacrificio", perdido: "Perdido o robado",
};

export interface ExitInput {
  animal: Animal;
  reason: ExitReason;
  date: string;
  /** Sale price; when present, the income goes to the farm's books. */
  price?: number;
  buyer?: string;
  notes?: string;
}

/**
 * Takes an animal out of the herd: a "baja" event, the new status and, for a sale, its income.
 * The caller must have checked withdrawal periods with exitCheck() first.
 */
export async function recordExit(db: SQLiteDatabase, input: ExitInput): Promise<void> {
  const now = new Date().toISOString();
  const a = input.animal;
  const updated: Animal = { ...a, status: EXIT_STATUS[input.reason], updatedAt: now };
  const notes = [EXIT_LABEL[input.reason], input.buyer && `a ${input.buyer}`, input.notes].filter(Boolean).join(" · ");
  const e: AnimalEvent = { id: randomUUID(), farmId: a.farmId, animalId: a.id, type: "baja", date: input.date, notes, createdAt: now };
  await db.withTransactionAsync(async () => {
    await db.runAsync("INSERT INTO events (id,farm_id,animal_id,type,date,notes,created_at) VALUES (?,?,?,?,?,?,?)", e.id, e.farmId, e.animalId, e.type, e.date, notes, now);
    await outbox(db, a.farmId, "events", e.id, "insert", e);
    await db.runAsync("UPDATE animals SET status = ?, updated_at = ? WHERE id = ?", updated.status, now, a.id);
    await outbox(db, a.farmId, "animals", a.id, "update", updated);
    if ((input.reason === "venta_cria" || input.reason === "venta_carne") && input.price && input.price > 0) {
      await insertMovement(db, {
        farmId: a.farmId, kind: "ingreso", category: "Venta de animales", amount: input.price, date: input.date, animalId: a.id,
        description: `Venta de ${a.name ?? `#${a.tagVisual ?? ""}`}${input.buyer ? ` a ${input.buyer}` : ""}`,
      });
    }
  });
}

/**
 * Moves an animal to another of the person's farms: it leaves the origin herd (status "trasladado", with a
 * "baja" event) and starts a new record at the destination with the same tags and labels and a copy of its history
 * (vaccines, treatments with their withdrawal days, weighings, births), linked by a note.
 * Two records keep each farm's history and permissions separate.
 */
export async function transferAnimal(db: SQLiteDatabase, a: Animal, to: Farm, date: string, lotId?: string): Promise<Animal> {
  const now = new Date().toISOString();
  const from = await getFarm(db, a.farmId);
  const moved: Animal = { ...a, status: "trasladado", updatedAt: now };
  const copy: Animal = { ...a, id: randomUUID(), farmId: to.id, lotId, motherId: undefined, fatherId: undefined, origin: "comprado", status: "activo", createdAt: now, updatedAt: now,
    sireNote: a.sireNote };
  const out: AnimalEvent = { id: randomUUID(), farmId: a.farmId, animalId: a.id, type: "baja", date, notes: `Trasladado a ${to.name}`, createdAt: now };
  // The products stay in the other farm's inventory: the copy keeps their name and withdrawal days.
  const products = (await db.getAllAsync<Row>("SELECT * FROM products WHERE farm_id = ?", a.farmId)).map(toProduct);
  const history: AnimalEvent[] = (await listEvents(db, a.id)).filter((e) => e.type !== "baja" && e.type !== "reporte_ica" && e.type !== "traslado").map((e) => {
    const p = appliedProduct(e, products);
    return {
      ...e, id: randomUUID(), farmId: to.id, animalId: copy.id, productId: undefined, quantity: undefined, calfId: undefined, sireId: undefined, updatedAt: undefined,
      productName: p?.name, withdrawalMilkDays: p?.withdrawalMilkDays, withdrawalMeatDays: p?.withdrawalMeatDays,
    };
  });
  const arrived: AnimalEvent = { id: randomUUID(), farmId: to.id, animalId: copy.id, type: "nota", date, notes: `Llegó de ${from?.name ?? "otra finca"}`, createdAt: now };
  await db.withTransactionAsync(async () => {
    await db.runAsync("UPDATE animals SET status = ?, updated_at = ? WHERE id = ?", moved.status, now, a.id);
    await outbox(db, a.farmId, "animals", a.id, "update", moved);
    await db.runAsync(
      `INSERT INTO animals (id,farm_id,lot_id,tag_visual,rfid,name,sex,breed,birth_date,origin,sire_note,prior_calvings,tags,status,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      copy.id, copy.farmId, copy.lotId ?? null, copy.tagVisual ?? null, copy.rfid ?? null, copy.name ?? null, copy.sex, copy.breed ?? null,
      copy.birthDate, copy.origin, copy.sireNote ?? null, copy.priorCalvings ?? null, copy.tags ? JSON.stringify(copy.tags) : null, copy.status, now, now,
    );
    await outbox(db, to.id, "animals", copy.id, "insert", copy);
    for (const e of [out, ...history, arrived]) await putEvent(db, e, "insert");
  });
  return copy;
}

/** The person confirms a novelty was registered in SINIGAN. */
export async function markReported(db: SQLiteDatabase, farmId: string, animalId: string, kind: NoveltyKind): Promise<void> {
  const e: AnimalEvent = { id: randomUUID(), farmId, animalId, type: "reporte_ica", date: new Date().toISOString().slice(0, 10), notes: kind, createdAt: new Date().toISOString() };
  await db.withTransactionAsync(async () => {
    await db.runAsync("INSERT INTO events (id,farm_id,animal_id,type,date,notes,created_at) VALUES (?,?,?,?,?,?,?)", e.id, farmId, animalId, e.type, e.date, kind, e.createdAt);
    await outbox(db, farmId, "events", e.id, "insert", e);
  });
}

export interface AnimalEdit {
  tagVisual?: string;
  rfid?: string;
  name?: string;
  sex: AnimalSex;
  breed?: string;
  birthDate: string;
  lotId?: string;
  sireNote?: string;
  origin: Animal["origin"];
  motherId?: string;
  priorCalvings?: number;
  tags?: string[];
}

/** Corrects an animal's record. Ear tag and RFID must stay unique among the farm's other active animals. */
export async function updateAnimal(db: SQLiteDatabase, a: Animal, edit: AnimalEdit): Promise<void> {
  for (const code of [edit.tagVisual, edit.rfid]) {
    if (!code) continue;
    const existing = await findByTag(db, a.farmId, code);
    if (existing && existing.id !== a.id && existing.status === "activo") throw new DuplicateTagError(existing);
  }
  const now = new Date().toISOString();
  const updated: Animal = {
    ...a, tagVisual: edit.tagVisual || undefined, rfid: edit.rfid || undefined, name: edit.name || undefined, sex: edit.sex,
    breed: edit.breed || undefined, birthDate: edit.birthDate, lotId: edit.lotId, sireNote: edit.sireNote || undefined,
    origin: edit.origin, motherId: edit.motherId || undefined, priorCalvings: edit.priorCalvings || undefined, tags: edit.tags?.length ? edit.tags : undefined, updatedAt: now,
  };
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      "UPDATE animals SET tag_visual=?, rfid=?, name=?, sex=?, breed=?, birth_date=?, lot_id=?, sire_note=?, origin=?, mother_id=?, prior_calvings=?, tags=?, updated_at=? WHERE id=?",
      updated.tagVisual ?? null, updated.rfid ?? null, updated.name ?? null, updated.sex, updated.breed ?? null, updated.birthDate,
      updated.lotId ?? null, updated.sireNote ?? null, updated.origin, updated.motherId ?? null, updated.priorCalvings ?? null, updated.tags ? JSON.stringify(updated.tags) : null, now, a.id,
    );
    await outbox(db, a.farmId, "animals", a.id, "update", updated);
  });
}

/** Events without product or weight: service (with its bull when he is of the herd), pregnancy check, abortion, dry-off or a note. */
export async function recordSimple(db: SQLiteDatabase, farmId: string, animalIds: string[], type: EventType, date: string, notes?: string, sireId?: string): Promise<void> {
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    for (const animalId of animalIds) {
      const e: AnimalEvent = { id: randomUUID(), farmId, animalId, type, date, notes, sireId, createdAt: now };
      await putEvent(db, e, "insert");
    }
  });
}

