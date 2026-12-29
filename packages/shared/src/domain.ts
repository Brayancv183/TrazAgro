/**
 * Domain model. Dates are ISO calendar dates ("YYYY-MM-DD"); timestamps are ISO strings.
 * Every id is a UUID generated on the device, so records can be created offline and synced later.
 */

export type Role = "dueno" | "administrador" | "tecnico" | "vaquero" | "solo_ver";

export type AnimalSex = "hembra" | "macho";

/** Papers kept in an animal's profile, as a photo or a PDF (backed up like photos). */
export const ANIMAL_DOCS = {
  pureza: "Certificado de pureza",
  registro: "Registro genealógico",
  otro: "Otro documento",
} as const;
export type AnimalDoc = keyof typeof ANIMAL_DOCS;
export const animalDocLabel = (d?: string | null) => (d && d in ANIMAL_DOCS ? ANIMAL_DOCS[d as AnimalDoc] : "Documento");

/** Days a deleted photo stays in the farm's Papelera before it's gone for good. */
export const TRASH_DAYS = 30;

/** "trasladado": moved to another of the owner's farms, where it continues as a new record. */
export type AnimalStatus = "activo" | "vendido" | "muerto" | "sacrificado" | "perdido" | "trasladado";

export type AnimalOrigin = "nacido" | "comprado";

export interface Farm {
  id: string;
  name: string;
  municipality: string;
  department: string;
  hectares?: number;
  icaRegistration?: string;
  /** Milk price per liter, and since when each milking adds its income to Costos (unset = not automatic). */
  milkPrice?: number;
  milkAutoFrom?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Lot {
  id: string;
  farmId: string;
  name: string;
  purpose?: string;
  /** Rotation: warn when the cattle have been this many days in the lot. */
  maxDays?: number;
  /** Rotation: days of rest the pasture needs before cattle come back. */
  restDays?: number;
  hectares?: number;
  /** How many animals the lot can hold: warn when there are more. */
  capacity?: number;
}

export interface Animal {
  id: string;
  farmId: string;
  lotId?: string;
  /** Visual DIN ear-tag number, e.g. "00123". */
  tagVisual?: string;
  /** RFID chip code read from the electronic tag. */
  rfid?: string;
  name?: string;
  sex: AnimalSex;
  breed?: string;
  birthDate: string;
  origin: AnimalOrigin;
  motherId?: string;
  fatherId?: string;
  /** Free text when the sire is not in the herd (e.g. semen straw code). */
  sireNote?: string;
  /** Times she calved before being registered here (bought cows, or the app started later). Recorded births are events and add to these. */
  priorCalvings?: number;
  /** Free labels the farmer chooses ("Para venta", "Buena lechera"…). */
  tags?: string[];
  status: AnimalStatus;
  createdAt: string;
  updatedAt: string;
}

/**
 * "baja": the animal left the herd (its `notes` carry the reason, its status the outcome).
 * "reporte_ica": the person confirmed a novelty was reported in SINIGAN (`notes` = novelty kind).
 * "servicio": mating or insemination (`notes` = "monta: …" or "ia: …"; `sireId` when the bull is of the herd).
 * "aborto": the pregnancy was lost; it closes the last service.
 * "diagnostico": pregnancy check (`notes` = "preñada" | "vacia").
 * "secado": the cow stops being milked before calving.
 * "traslado": moved to another lot (`notes` = new lot name).
 */
export type EventType =
  | "vacuna" | "tratamiento" | "desparasitacion" | "pesaje" | "parto" | "servicio" | "diagnostico" | "secado" | "aborto"
  | "traslado" | "baja" | "nota" | "reporte_ica";

/** Why an animal is treated: a short list so the same sickness reads the same in every record. */
export const SYMPTOMS = [
  { id: "diarrea", label: "Diarrea" },
  { id: "respiratorio", label: "Tos o moco" },
  { id: "fiebre", label: "Fiebre o decaído" },
  { id: "cojera", label: "Cojera" },
  { id: "mastitis", label: "Mastitis" },
  { id: "piel", label: "Herida o piel" },
  { id: "aborto", label: "Aborto" },
  { id: "otro", label: "Otro" },
] as const;
export type Symptom = (typeof SYMPTOMS)[number]["id"];
export const symptomLabel = (id?: string) => SYMPTOMS.find((x) => x.id === id)?.label;

export type WeightMethod = "bascula" | "foto" | "manual" | "cinta";

/** What happened to an animal. It can be corrected or deleted (tombstone): the copy with the newest `updatedAt` wins. */
export interface AnimalEvent {
  id: string;
  farmId: string;
  animalId: string;
  type: EventType;
  date: string;
  productId?: string;
  /**
   * The product as it was on the day it was applied. Kept in the event so editing the product later, selling the
   * animal or moving it to another farm never changes its withdrawal days. Older events lack them (see `appliedProduct`).
   */
  productName?: string;
  withdrawalMilkDays?: number;
  withdrawalMeatDays?: number;
  dose?: string;
  /** Amount of the product used, in the product's unit. Inventory is stock minus these. */
  quantity?: number;
  weightKg?: number;
  weightMethod?: WeightMethod;
  /** For "parto": the calf created by this birth. */
  calfId?: string;
  /** For "servicio": the bull, when it is one of the farm's animals. */
  sireId?: string;
  /** For "tratamiento": why the animal is treated (what the outbreak warning counts). */
  symptom?: Symptom;
  notes?: string;
  /** Account that wrote it (set by the server; see the `people` of the farm for the name). */
  createdBy?: string;
  createdAt: string;
  updatedAt?: string;
  deleted?: boolean;
}

export type ProductKind = "vacuna" | "medicina" | "insumo" | "herramienta";

export interface Product {
  id: string;
  farmId: string;
  name: string;
  kind: ProductKind;
  unit: string;
  /** Units available now: the starting amount, plus every StockMove, minus what events have used. */
  stock: number;
  /** Withdrawal period after application, in days. 0 = none. */
  withdrawalMilkDays: number;
  withdrawalMeatDays: number;
  expiresOn?: string;
  /** Optional: warn when the stock gets down to this amount. */
  minStock?: number;
  /** Optional: how many ml one dose is (from the bottle's label). Lets a dose be written in ml or in dosis. */
  mlPerDose?: number;
  /** Optional: how much one container holds, in `unit` (a «frasco de 500 ml» = 500 with unit ml). */
  packSize?: number;
  /** The container's name when `packSize` is set: frasco, bulto, caja, sobre, tarro, galón. */
  packName?: string;
}

/**
 * Units that came in (a purchase, positive) or went out without being applied (damaged, sold, negative). One record
 * each, never a total: two purchases made without signal on two phones are added up instead of one replacing the other.
 */
export interface StockMove {
  id: string;
  farmId: string;
  productId: string;
  quantity: number;
  date: string;
  note?: string;
  createdBy?: string;
  createdAt: string;
  updatedAt?: string;
  deleted?: boolean;
}

/** What a milking was for. Without it, for sale (as before this was asked). */
export const MILK_USES = [
  { id: "venta", label: "Para vender" },
  { id: "terneros", label: "Para los terneros" },
  { id: "casa", label: "Para la casa" },
] as const;
export type MilkUse = (typeof MILK_USES)[number]["id"];
export const isSold = (m: { use?: MilkUse }) => !m.use || m.use === "venta";

/** Milk produced: one cow (`animalId`) or the whole herd's tank (no animal). */
export interface MilkRecord {
  id: string;
  farmId: string;
  date: string;
  session: "manana" | "tarde" | "dia";
  animalId?: string;
  liters: number;
  use?: MilkUse;
  createdBy?: string;
  createdAt: string;
  /** Set when the liters were corrected or the record was deleted (last write wins). */
  updatedAt?: string;
  /** Deleted records stay as a tombstone so the deletion reaches every phone. */
  deleted?: boolean;
}

export type MovementKind = "ingreso" | "gasto";

export interface Movement {
  id: string;
  farmId: string;
  kind: MovementKind;
  category: string;
  amount: number;
  date: string;
  description: string;
  animalId?: string;
  receiptUri?: string;
  /** Milk sales: liters and price per liter. */
  liters?: number;
  unitPrice?: number;
  /** Automatic milk income: counts the milkings of its day and session written from this moment on (milkIncome.ts). */
  milkFrom?: string;
  createdBy?: string;
  createdAt: string;
  updatedAt?: string;
  deleted?: boolean;
}

/** A reminder written by hand in the Agenda: only for who wrote it, or for the whole team (`shared`). */
export interface FarmNote {
  id: string;
  farmId: string;
  title: string;
  date: string;
  /** "HH:MM", local time of the notification. */
  time: string;
  shared?: boolean;
  createdBy?: string;
  createdAt: string;
  updatedAt?: string;
  deleted?: boolean;
}

/** Someone who wrote on the farm, for «quién anotó» (also people who are no longer in the team). */
export interface Person { id: string; name: string }

export interface User {
  id: string;
  phone: string;
  email?: string;
  fullName: string;
  role: Role;
  farmIds: string[];
  createdAt: string;
}

export type PlanTier = "esencial" | "pro" | "empresarial" | "gremio";
