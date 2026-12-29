import type { PlanId } from "./plans";
import type { Offer } from "./catalog";
import type { CloudOrder } from "./orders";

/**
 * TrazAgro admin panel (apps/admin) and its server routes (apps/backend/src/admin.ts): types both sides share.
 * The panel shows counts and contact data, never a farm's animals or money (data minimization, Ley 1581).
 */

/** Where a person is in the relation with TrazAgro. Accounts start in "nuevo", prospects in "prospecto". */
export const STAGES = ["prospecto", "contactado", "nuevo", "en_prueba", "pagando", "en_riesgo", "perdido"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_NAMES: Record<Stage, string> = {
  prospecto: "Prospecto", contactado: "Contactado", nuevo: "Nuevo", en_prueba: "En prueba", pagando: "Pagando", en_riesgo: "En riesgo", perdido: "Perdido",
};

/** Kinds of entry in a client's history. "soporte" entries are cases: open until marked resolved. */
export const NOTE_KINDS = ["nota", "llamada", "whatsapp", "visita", "soporte"] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];
export const NOTE_KIND_NAMES: Record<NoteKind, string> = { nota: "Nota", llamada: "Llamada", whatsapp: "WhatsApp", visita: "Visita", soporte: "Caso de soporte" };

/** Where a client or prospect came from. */
export const SOURCES = ["app", "feria", "referido", "comite", "redes", "pagina", "otro"] as const;
export type Source = (typeof SOURCES)[number];
export const SOURCE_NAMES: Record<Source, string> = {
  app: "Se registró solo", feria: "Feria", referido: "Referido", comite: "Comité / asociación", redes: "Redes sociales", pagina: "Página web", otro: "Otro",
};

/**
 * What each person may do in the panel. The server checks it on every request; the panel only hides the rest.
 * "administrador" does everything; "ventas" sells and follows up; "soporte" helps clients and never sees the revenue.
 */
export const ADMIN_ROLES = ["administrador", "ventas", "soporte"] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];
export const ADMIN_ROLE_NAMES: Record<AdminRole, string> = { administrador: "Administrador", ventas: "Ventas", soporte: "Soporte" };

export const ADMIN_AREAS = ["resumen", "clientes", "seguimiento", "prospectos", "soporte", "pedidos", "veterinarios", "ofertas", "planes", "sesiones", "descargas", "registro"] as const;
export type AdminArea = (typeof ADMIN_AREAS)[number];
const ADMIN_CAN: Record<AdminRole, readonly AdminArea[]> = {
  administrador: ADMIN_AREAS,
  ventas: ["resumen", "clientes", "seguimiento", "prospectos", "pedidos", "ofertas"],
  soporte: ["resumen", "clientes", "seguimiento", "soporte", "veterinarios", "sesiones"],
};
export const adminCan = (role: AdminRole, area: AdminArea) => ADMIN_CAN[role].includes(area);

export interface AdminMe { phone: string; name?: string; role: AdminRole }

/** Lists of the panel come 50 at a time. */
export const ADMIN_PAGE = 50;
export interface Paged<T> { total: number; rows: T[] }

/** An order of the Tienda as the panel sees it. */
export interface AdminOrder extends CloudOrder { phone: string; name?: string; clientId: string; farmName?: string; place?: string }

export interface AdminLoginStep {
  /** Short-lived pass for the second step (5 minutes). */
  ticket: string;
  /** First time: the authenticator key to add (also as an otpauth:// address for the QR). */
  enroll?: { secret: string; uri: string };
}

export interface AdminStats {
  users: number; new7: number; new30: number; active7: number; active30: number;
  farms: number; animals: number;
  plans: Record<PlanId, number>; trials: number;
  /** Monthly revenue of paid plans in force today (COP), trials not counted. Only for administrators. */
  mrr?: number;
  vetsPending: number; openCases: number; followUps: number; leads: number; newOrders: number;
  vetQuestions30: number; sms24: number;
  /** New accounts per week, oldest first: [monday "YYYY-MM-DD", count]. */
  weekly: [string, number][];
}

export interface ClientRow {
  id: string; phone: string; name?: string; createdAt: string; lastSeen?: string;
  plan: PlanId; effective: PlanId; until?: string; trialUntil?: string;
  stage: Stage; source?: Source; nextContact?: string; tags: string[];
  farms: number; animals: number; place?: string; openCases: number;
}

export interface ClientFarm { id: string; name: string; place?: string; role: string; animals: number; members: number; lastSync?: string }

export interface Note { id: string; kind: NoteKind; text: string; resolved?: boolean; by: string; createdAt: string; client?: { id: string; name?: string; phone: string }; lead?: { id: string; name: string; phone?: string } }

export interface ClientDetail extends ClientRow {
  trialUsed: boolean;
  farmsList: ClientFarm[];
  notes: Note[];
  vet?: { id: string; name: string; verified: boolean };
  vetQuestions30: number;
}

export interface Lead {
  id: string; name: string; phone?: string; place?: string; source: Source; stage: Stage;
  animals?: number; nextContact?: string; createdAt: string;
  /** The account with the same phone, once the prospect signs up. */
  clientId?: string;
  notes?: Note[];
}

export interface AdminVet {
  id: string; name: string; license: string; phone: string; place: string; services: string[];
  verified: boolean; reviewedAt?: string; reviewNote?: string; createdAt: string; userPhone: string;
}

export interface AdminOffer extends Offer { active: boolean; position: number; updatedAt?: string; updatedBy?: string }

export interface AuditEntry { id: number; admin: string; action: string; target?: string; detail?: unknown; at: string }

/** Monday of the week of a day, "YYYY-MM-DD". */
export function mondayOf(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
