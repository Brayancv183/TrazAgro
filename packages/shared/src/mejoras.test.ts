import { describe, expect, it } from "vitest";
import type { Animal, AnimalEvent, Lot, MilkRecord } from "./domain";
import { farmAlerts } from "./farm";
import { agenda, calvingDates, reproStatus, sireOf } from "./herd";
import { milkIncomeChanges, overlappingMilk } from "./milkIncome";
import { adminCan } from "./admin";
import { orderTotal } from "./orders";

const TODAY = "2026-12-23";
const animal = (id: string, over: Partial<Animal> = {}): Animal => ({ id, farmId: "f", name: id, sex: "hembra", birthDate: "2021-01-01", origin: "nacido", status: "activo", tagVisual: id, createdAt: "", updatedAt: "", ...over });
let n = 0;
const ev = (type: AnimalEvent["type"], date: string, over: Partial<AnimalEvent> = {}): AnimalEvent => ({ id: `e${n++}`, farmId: "f", animalId: "a", type, date, createdAt: `${date}T08:00:00Z`, ...over });
const milk = (id: string, over: Partial<MilkRecord> = {}): MilkRecord => ({ id, farmId: "f", date: TODAY, session: "manana", liters: 10, createdAt: `${TODAY}T08:00:00Z`, ...over });

describe("reproducción", () => {
  const pregnant = [ev("servicio", "2026-03-01"), ev("diagnostico", "2026-04-20", { notes: "preñada" })];

  it("an abortion leaves her empty, and a later service starts again", () => {
    const lost = [...pregnant, ev("aborto", "2026-07-01")];
    expect(reproStatus(lost, TODAY)).toMatchObject({ state: "vacia", lastAbortion: "2026-07-01" });
    expect(reproStatus([...lost, ev("servicio", "2026-10-01")], TODAY).state).toBe("servida");
  });

  it("a calving that passed its date is late in the agenda and the alerts until something is written", () => {
    const late = reproStatus(pregnant, TODAY);
    expect(late.lateDays).toBeGreaterThan(7);
    const cow = animal("a");
    expect(agenda([cow], pregnant, [], TODAY, 30).some((i) => i.title.startsWith("Parto atrasado"))).toBe(true);
    expect(farmAlerts([cow], pregnant, [], [], TODAY).some((a) => a.id === "parto:a")).toBe(true);
    const born = [...pregnant, ev("parto", "2026-12-10")];
    expect(reproStatus(born, TODAY).lateDays).toBeUndefined();
    expect(farmAlerts([cow], born, [], [], TODAY).some((a) => a.id === "parto:a")).toBe(false);
  });

  it("twins are one calving", () => {
    expect(calvingDates([ev("parto", "2026-01-10", { calfId: "x" }), ev("parto", "2026-01-10", { calfId: "y" }), ev("parto", "2024-12-01")])).toHaveLength(2);
  });

  it("finds the father in the service that gives the birth, not in a later one", () => {
    const events = [ev("servicio", "2026-03-01", { notes: "monta: Capitán", sireId: "toro" }), ev("servicio", "2026-11-20", { notes: "ia: 7HO1234" })];
    expect(sireOf(events, "2026-12-09")).toEqual({ sireId: "toro", note: "Capitán" });
    expect(sireOf(events, "2026-06-01")).toBeUndefined();
  });
});

describe("leche", () => {
  it("sees the same milking twice, also the whole day against the morning and the tank against a cow", () => {
    const next = { date: TODAY, session: "manana" as const, animalIds: ["a"] };
    expect(overlappingMilk([milk("1", { animalId: "a" })], next)).toHaveLength(1);
    expect(overlappingMilk([milk("1", { session: "dia" })], next)).toHaveLength(1);
    expect(overlappingMilk([milk("1", { animalId: "b" }), milk("2", { animalId: "a", session: "tarde" }), milk("3", { animalId: "a", date: "2026-12-22" }), milk("4", { animalId: "a", use: "terneros" })], next)).toEqual([]);
  });
  it("the milk for the calves or the house is not sold", () => {
    const farm = { id: "f", milkPrice: 2000, milkAutoFrom: "2026-12-01T00:00:00.000Z" };
    const [income] = milkIncomeChanges(farm, [milk("1"), milk("2", { use: "terneros" }), milk("3", { use: "casa" })], [], [], `${TODAY}T12:00:00.000Z`);
    expect(income).toMatchObject({ liters: 10, amount: 20_000 });
  });
});

describe("lotes, pedidos y panel", () => {
  it("warns when a lot holds more animals than it can", () => {
    const lot: Lot = { id: "l", farmId: "f", name: "Lote 1", capacity: 1 };
    const cows = [animal("a", { lotId: "l" }), animal("b", { lotId: "l" }), animal("c", { lotId: "l", status: "vendido" })];
    expect(farmAlerts(cows, [], [], [], TODAY, [lot]).find((a) => a.id === "cupo:l")?.detail).toContain("Tiene 2 animales y le caben 1");
    expect(farmAlerts(cows, [], [], [], TODAY, [{ ...lot, capacity: 2 }]).some((a) => a.id === "cupo:l")).toBe(false);
  });
  it("adds up an order and keeps each panel role in its sections", () => {
    expect(orderTotal({ lines: [{ id: "x", name: "x", qty: 3, unitPrice: 9000, kind: "insumo", unit: "u" }] })).toBe(27_000);
    expect([adminCan("ventas", "pedidos"), adminCan("ventas", "soporte"), adminCan("soporte", "soporte"), adminCan("soporte", "pedidos"), adminCan("administrador", "pedidos")]).toEqual([true, false, true, false, true]);
  });
});
