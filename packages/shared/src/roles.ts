import type { Role } from "./domain";
import type { PlanId } from "./plans";
import { SYNC_TABLES, type SyncTable } from "./sync";

export const ROLES: Role[] = ["dueno", "administrador", "tecnico", "vaquero", "solo_ver"];

export const ROLE_LABEL: Record<Role, string> = {
  dueno: "Dueño",
  administrador: "Administrador",
  tecnico: "Técnico o veterinario",
  vaquero: "Vaquero",
  solo_ver: "Solo ver",
};

export const ROLE_DETAIL: Record<Role, string> = {
  dueno: "Todo, incluido el equipo y la plata",
  administrador: "Todo, menos cambiar al dueño",
  tecnico: "Animales, sanidad, inventario y leche. No ve la plata",
  vaquero: "Animales, vacunas, pesajes y leche. No ve la plata",
  solo_ver: "Consulta sin cambiar nada (socio, banco, comprador)",
};

/** Synced tables each role may write. The server enforces it; the app hides what a role can't do. */
const WRITES: Record<Role, readonly SyncTable[]> = {
  dueno: SYNC_TABLES,
  administrador: SYNC_TABLES,
  tecnico: ["animals", "events", "products", "stock", "milk", "lots", "notes"],
  vaquero: ["animals", "events", "milk", "notes"],
  // Only their own reminders: the server refuses the ones for the whole team.
  solo_ver: ["notes"],
};

export const canWrite = (role: Role, table: SyncTable) => WRITES[role].includes(table);
export const canManageTeam = (role: Role) => role === "dueno" || role === "administrador";
export const canSeeMoney = (role: Role) => role === "dueno" || role === "administrador";

export interface Member {
  userId: string;
  phone: string;
  fullName?: string;
  role: Role;
}

/** Someone invited to a farm who hasn't answered yet. */
export interface FarmInvite { id: string; phone: string; fullName?: string; role: Role; createdAt: string }

/** What waits for this person's answer: an invitation to a team, or a farm its owner wants to hand over. */
export interface MyInvite {
  id: string;
  kind: "equipo" | "dueno";
  farmId: string;
  farmName: string;
  /** Who sends it. */
  from: string;
  role: Role;
  createdAt: string;
}

/** The farm's owner is passing it to someone, who hasn't accepted yet. */
export interface Handover { id: string; phone: string; createdAt: string }

export interface MyFarm {
  farmId: string;
  role: Role;
}

/**
 * The plan behind a farm the person works on but doesn't own: always its owner's, never the one of whoever works there.
 */
export interface FarmPlan {
  farmId: string;
  /** The owner's name, when they wrote one. */
  owner?: string;
  /** In force today, the trial included. */
  plan: PlanId;
  /** Only for administrators: the owner's free trial, running or already over with nothing bought since. */
  trial?: { plan: PlanId; until: string };
  /** Active animals that still fit (null = unlimited), counting the trial the owner would get on passing Gratis. */
  room: number | null;
}
