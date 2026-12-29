import Constants from "expo-constants";
import { Platform } from "react-native";
import { SYNC_VERSION, type CloudOrder, type FarmInvite, type FarmPlan, type Handover, type MyInvite, type OrderLine, type Person, type Member, type MyFarm, type PlanId, type ReferralInfo, type OtpRequestResponse, type OtpVerifyResponse, type PullResponse, type PushResponse, type Role, type SyncChange } from "@trazagro/shared";

/** A veterinarian of "Veterinarios cerca" (server: apps/backend/src/vets.ts). */
export interface VetListing {
  id: string; name: string; license: string; phone: string; municipality: string; department: string; services: string[]; verified: boolean; mine?: boolean;
}

/** A photo stored in the cloud, without the image (server: apps/backend/src/photos.ts). */
export interface CloudPhoto { id: string; farmId: string; animalId?: string; eventId?: string; productId?: string; movementId?: string; doc?: string; note?: string; createdAt: string; mime: string; deletedAt?: string }

/** An animal another user wants to pass to this person (server: apps/backend/src/transfers.ts). */
export interface IncomingTransfer {
  id: string; fromFarm: string; events: number; price?: number; createdAt: string;
  animal: { name?: string; tagVisual?: string; sex?: string; breed?: string; birthDate?: string };
}

/**
 * In development the server runs on the same computer that serves the app, whose Wi-Fi address changes from day to day.
 * So an address of the kind http://<IP>:4000 (or none) takes the host the app was opened from: the address in the
 * browser, or the one of the Expo QR on the phone. A name or an https:// address (a tunnel, a real server) is kept.
 */
function devApiUrl(configured?: string): string {
  const local = /^http:\/\/(?:localhost|\d{1,3}(?:\.\d{1,3}){3})(:\d+)?\/?$/.exec(configured ?? "http://localhost:4000");
  if (!local) return configured!;
  const host = Platform.OS === "web" ? globalThis.location?.hostname : Constants.expoConfig?.hostUri?.split(":")[0];
  return host && /^(localhost|\d{1,3}(\.\d{1,3}){3})$/.test(host) ? `http://${host}${local[1] ?? ""}` : configured ?? "http://localhost:4000";
}

/**
 * Server address. Set EXPO_PUBLIC_API_URL for a phone on the same Wi-Fi or for the deployed server. Only development
 * falls back to this computer: a release build without an address never sends a session anywhere (app.config.js
 * also refuses to build the store version without an https:// address).
 */
export const API_URL = __DEV__ ? devApiUrl(process.env.EXPO_PUBLIC_API_URL) : process.env.EXPO_PUBLIC_API_URL ?? "";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function call<T>(path: string, init: RequestInit & { token?: string; device?: string } = {}): Promise<T> {
  if (!API_URL) throw new ApiError(0, "Esta versión de la app no tiene servidor configurado");
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      // Fastify refuses an empty body declared as JSON, so the header only goes with a body.
      headers: { ...(init.body ? { "content-type": "application/json" } : {}), ...(init.token ? { authorization: `Bearer ${init.token}` } : {}), ...(init.device ? { "x-device-id": init.device } : {}) },
    });
  } catch {
    throw new ApiError(0, "Sin conexión con el servidor");
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (body as { error?: string }).error ?? "Error del servidor");
  return body as T;
}

export const api = {
  requestCode: (phone: string) => call<OtpRequestResponse>("/auth/otp/request", { method: "POST", body: JSON.stringify({ phone }) }),
  verifyCode: (phone: string, code: string) => call<OtpVerifyResponse>("/auth/otp/verify", { method: "POST", body: JSON.stringify({ phone, code }) }),
  /** A fresh 6-month session for a valid one. */
  refresh: (token: string) => call<{ token: string }>("/auth/refresh", { method: "POST", token }),
  push: (token: string, changes: SyncChange[], device?: string) => call<PushResponse>("/sync/push", { method: "POST", token, device, body: JSON.stringify({ changes }) }),
  pull: (token: string, since: number, device?: string) => call<PullResponse>(`/sync/pull?since=${since}&v=${SYNC_VERSION}`, { token, device }),
  myFarms: (token: string) => call<MyFarm[]>("/me/farms", { token }),
  deletedFarms: (token: string) => call<string[]>("/me/farms/deleted", { token }),
  deleteFarm: (token: string, farmId: string) => call<{ ok: true }>(`/farms/${encodeURIComponent(farmId)}`, { method: "DELETE", token }),
  members: (token: string, farmId: string) => call<Member[]>(`/farms/${encodeURIComponent(farmId)}/members`, { token }),
  invite: (token: string, farmId: string, phone: string, role: Role, fullName?: string) =>
    call<{ ok: true; pending: true }>(`/farms/${encodeURIComponent(farmId)}/members`, { method: "POST", token, body: JSON.stringify({ phone, role, fullName }) }),
  invites: (token: string, farmId: string) => call<FarmInvite[]>(`/farms/${encodeURIComponent(farmId)}/invites`, { token }),
  cancelInvite: (token: string, farmId: string, id: string) => call<{ ok: true }>(`/farms/${encodeURIComponent(farmId)}/invites/${id}`, { method: "DELETE", token }),
  leaveFarm: (token: string, farmId: string) => call<{ ok: true }>(`/farms/${encodeURIComponent(farmId)}/leave`, { method: "POST", token }),
  /** Passing the farm to another owner: offered with the owner's SMS code, received with the new owner's. */
  handover: (token: string, farmId: string) => call<{ handover: Handover | null }>(`/farms/${encodeURIComponent(farmId)}/handover`, { token }),
  offerFarm: (token: string, farmId: string, phone: string, code: string) =>
    call<{ ok: true }>(`/farms/${encodeURIComponent(farmId)}/handover`, { method: "POST", token, body: JSON.stringify({ phone, code }) }),
  cancelHandover: (token: string, farmId: string) => call<{ ok: true }>(`/farms/${encodeURIComponent(farmId)}/handover`, { method: "DELETE", token }),
  myInvites: (token: string) => call<MyInvite[]>("/me/invites", { token }),
  acceptInvite: (token: string, id: string, code?: string) => call<{ ok: true; farmId: string }>(`/me/invites/${id}/accept`, { method: "POST", token, body: JSON.stringify({ code }) }),
  rejectInvite: (token: string, id: string) => call<{ ok: true }>(`/me/invites/${id}/reject`, { method: "POST", token }),
  /** Names of who has written on each farm, for «quién anotó». */
  people: (token: string) => call<{ me: string; farms: Record<string, Person[]> }>("/me/people", { token }),
  setName: (token: string, fullName: string) => call<{ ok: true; fullName: string }>("/me", { method: "PATCH", token, body: JSON.stringify({ fullName }) }),
  /** Sends the alerts read on this phone and gets back the ones read on all of the person's phones. */
  reads: (token: string, farms: Record<string, string[]>) => call<{ farms: Record<string, string[]> }>("/me/reads", { method: "POST", token, body: JSON.stringify({ farms }) }),
  sendOrder: (token: string, o: { id: string; farmId?: string; farmName?: string; place?: string; lines: OrderLine[]; quoted: string[] }) =>
    call<CloudOrder>("/orders", { method: "POST", token, body: JSON.stringify(o) }),
  orders: (token: string) => call<CloudOrder[]>("/orders", { token }),
  orderReceived: (token: string, id: string, date: string) => call<{ ok: true }>(`/orders/${encodeURIComponent(id)}/received`, { method: "POST", token, body: JSON.stringify({ date }) }),
  changeRole: (token: string, farmId: string, userId: string, role: Role) =>
    call<{ ok: true }>(`/farms/${encodeURIComponent(farmId)}/members/${userId}`, { method: "PATCH", token, body: JSON.stringify({ role }) }),
  vets: (token: string, municipality?: string, department?: string) =>
    call<VetListing[]>(`/vets?municipality=${encodeURIComponent(municipality ?? "")}&department=${encodeURIComponent(department ?? "")}`, { token }),
  registerVet: (token: string, vet: { name: string; license: string; phone: string; municipality: string; department: string; services: string[] }) =>
    call<{ ok: true }>("/vets", { method: "POST", token, body: JSON.stringify(vet) }),
  shareAnimal: (token: string, farmId: string, animalId: string) =>
    call<{ url: string; expiresAt: string }>("/share/animal", { method: "POST", token, body: JSON.stringify({ farmId, animalId }) }),
  revokeLinks: (token: string, farmId: string, animalId: string) =>
    call<{ revoked: number }>("/share/animal", { method: "DELETE", token, body: JSON.stringify({ farmId, animalId }) }),
  vetAsk: (token: string, messages: { role: "user" | "assistant"; content: string }[]) =>
    call<{ answer: string }>("/vet/ask", { method: "POST", token, body: JSON.stringify({ messages }) }),
  uploadPhoto: (token: string, p: CloudPhoto & { base64: string }) => call<{ ok: true }>("/photos", { method: "POST", token, body: JSON.stringify(p) }),
  farmPhotos: (token: string, farmId: string) => call<CloudPhoto[]>(`/farms/${encodeURIComponent(farmId)}/photos`, { token }),
  trashPhoto: (token: string, id: string, restore = false) =>
    call<{ ok: true }>(`/photos/${encodeURIComponent(id)}/${restore ? "restore" : "trash"}`, { method: "POST", token }),
  emptyTrash: (token: string, farmId: string) => call<{ ok: true; deleted: number }>(`/farms/${encodeURIComponent(farmId)}/trash`, { method: "DELETE", token }),
  photo: (token: string, id: string) => call<{ mime: string; base64: string }>(`/photos/${encodeURIComponent(id)}`, { token }),
  transfer: (token: string, farmId: string, animalId: string, toPhone: string, price?: number) =>
    call<{ id: string }>("/transfers", { method: "POST", token, body: JSON.stringify({ farmId, animalId, toPhone, price }) }),
  incomingTransfers: (token: string) => call<IncomingTransfer[]>("/transfers/incoming", { token }),
  acceptTransfer: (token: string, id: string, farmId: string) =>
    call<{ animalId: string }>(`/transfers/${encodeURIComponent(id)}/accept`, { method: "POST", token, body: JSON.stringify({ farmId }) }),
  rejectTransfer: (token: string, id: string) => call<{ ok: true }>(`/transfers/${encodeURIComponent(id)}/reject`, { method: "POST", token }),
  removeMember: (token: string, farmId: string, userId: string) =>
    call<{ ok: true }>(`/farms/${encodeURIComponent(farmId)}/members/${userId}`, { method: "DELETE", token }),
  /** Erases the account, the farms they own (for the whole team) and their access to others' farms. */
  /** The plan the server enforces (no payments yet: set by hand or by the trial). */
  myPlan: (token: string) => call<{ plan: PlanId; until?: string; trial?: { plan: PlanId; until: string }; trialUsed: boolean; effective: PlanId }>("/me/plan", { token }),
  /** The owner's plan on each farm the person works on without owning it. */
  farmPlans: (token: string) => call<FarmPlan[]>("/me/farm-plans", { token }),
  /** «Invita a un vecino»: this account's code and who it invited. */
  referral: (token: string) => call<ReferralInfo>("/me/referral", { token }),
  enterReferral: (token: string, code: string) => call<ReferralInfo>("/me/referral", { method: "POST", token, body: JSON.stringify({ code }) }),
  /** Ends every session of the account, this one included (lost or stolen phone). */
  logoutAll: (token: string) => call<{ ok: true }>("/auth/logout-all", { method: "POST", token }),
  deleteAccount: (token: string) => call<{ ok: true; farmsDeleted: number }>("/me", { method: "DELETE", token }),
};
