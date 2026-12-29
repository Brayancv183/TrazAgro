import { describe, expect, it } from "vitest";
import {
  agenda, appliedProduct, brucelosisCoverage, heldMilk, herdMetrics, milkHeldOn, milkIncomeChanges, monthsOfRecords, newerStamp, withdrawalFor,
  type Animal, type AnimalEvent, type MilkRecord, type Movement, type Product,
} from "./index";

const cow: Animal = { id: "a", farmId: "f", sex: "hembra", birthDate: "2020-01-01", origin: "nacido", status: "activo", createdAt: "2024-01-01", updatedAt: "2024-01-01" };
const ev = (id: string, type: AnimalEvent["type"], date: string, more: Partial<AnimalEvent> = {}): AnimalEvent => ({ id, farmId: "f", animalId: "a", type, date, createdAt: `${date}T10:00:00.000Z`, ...more });
const oxi: Product = { id: "p", farmId: "f", name: "Oxitetraciclina", kind: "medicina", unit: "ml", stock: 10, withdrawalMilkDays: 7, withdrawalMeatDays: 28 };

describe("retiros guardados en el registro", () => {
  it("keeps the days of the day it was applied, without the product or after editing it", () => {
    const e = ev("1", "tratamiento", "2026-12-18", { productId: "p", productName: "Oxitetraciclina", withdrawalMilkDays: 7, withdrawalMeatDays: 28 });
    expect(withdrawalFor([e], [{ ...oxi, withdrawalMilkDays: 0, withdrawalMeatDays: 0 }])).toEqual({ milkUntil: "2026-12-25", meatUntil: "2027-01-15" });
    expect(withdrawalFor([{ ...e, productId: undefined }], [])).toEqual({ milkUntil: "2026-12-25", meatUntil: "2027-01-15" });
    // Events from before it was kept still read the inventory.
    expect(appliedProduct(ev("2", "tratamiento", "2026-12-18", { productId: "p" }), [oxi])?.name).toBe("Oxitetraciclina");
  });
  it("holds the milk from the application to the last withdrawal day only", () => {
    const e = [ev("1", "tratamiento", "2026-12-18", { productId: "p" })];
    expect(milkHeldOn(e, [oxi], "2026-12-17")).toBeUndefined();
    expect(milkHeldOn(e, [oxi], "2026-12-18")).toBe("2026-12-25");
    expect(milkHeldOn(e, [oxi], "2026-12-25")).toBe("2026-12-25");
    expect(milkHeldOn(e, [oxi], "2026-12-26")).toBeUndefined();
  });
});

describe("brucelosis una sola vez", () => {
  const rb: Product = { ...oxi, id: "rb", name: "Brucelosis RB51", kind: "vacuna" };
  const af: Product = { ...oxi, id: "af", name: "Aftosa", kind: "vacuna" };
  it("never asks for a second dose, and does not hide the other vaccines", () => {
    const only = [ev("1", "vacuna", "2026-06-20", { productId: "rb" })];
    expect(agenda([cow], only, [rb, af], "2026-12-15").filter((i) => i.id.startsWith("vacuna"))).toEqual([]);
    const both = [ev("1", "vacuna", "2026-06-20", { productId: "af" }), ev("2", "vacuna", "2026-10-01", { productId: "rb" })];
    expect(agenda([cow], both, [rb, af], "2026-12-15").find((i) => i.id === "vacuna:a")?.date).toBe("2026-12-17");
  });
  it("counts a vaccine that came with a bought animal (name only)", () => {
    const calf = { ...cow, birthDate: "2026-06-15" };
    expect(brucelosisCoverage([calf], [ev("1", "vacuna", "2026-11-01", { productName: "RB51" })], [], "2026-12-15").vaccinated).toBe(1);
  });
});

describe("cifras", () => {
  it("twins are one calving", () => {
    const m = herdMetrics([cow], [ev("1", "parto", "2025-01-10"), ev("2", "parto", "2025-01-10"), ev("3", "parto", "2026-01-10")], [], [], "2026-06-01", 24);
    expect(m.calvingInterval).toBe(365);
    expect(m.births).toBe(3);
  });
  it("«todo» averages over the months with records, not 1200", () => {
    const mv = [{ id: "m", farmId: "f", kind: "ingreso", category: "x", amount: 12_000_000, date: "2025-12-15", description: "", createdAt: "" }] as Movement[];
    const n = monthsOfRecords(mv, "2026-12-15");
    expect(n).toBe(12);
    expect(herdMetrics([cow], [], mv, [], "2026-12-15", 1200, n).netPerAnimalMonth).toBe(1_000_000);
    expect(monthsOfRecords([], "2026-12-15")).toBe(1);
  });
});

describe("venta automática de leche", () => {
  const farm = { id: "f", milkPrice: 2000, milkAutoFrom: "2026-12-20T00:00:00.000Z" };
  const milk = (id: string, liters: number, more: Partial<MilkRecord> = {}): MilkRecord => ({ id, farmId: "f", date: "2026-12-20", session: "manana", liters, createdAt: "2026-12-20T11:00:00.000Z", ...more });
  const now = "2026-12-20T12:00:00.000Z";
  it("adds, corrects and deletes with the milking, once per session", () => {
    const [inc] = milkIncomeChanges(farm, [milk("1", 10), milk("2", 5)], [], [], now);
    expect(inc).toMatchObject({ id: "leche-f-2026-12-20-manana", amount: 30_000, liters: 15 });
    expect(milkIncomeChanges(farm, [milk("1", 10), milk("2", 5)], [inc!], [], now)).toEqual([]);
    // A correction keeps the price it was sold at, even with another price or the automatic sale off now.
    const [fixed] = milkIncomeChanges({ id: "f", milkPrice: 2500 }, [milk("1", 8), milk("2", 5)], [inc!], [], now);
    expect(fixed!.amount).toBe(26_000);
    expect(fixed!.updatedAt! > inc!.updatedAt!).toBe(true);
    const [gone] = milkIncomeChanges(farm, [], [fixed!], [], now);
    expect(gone!.deleted).toBe(true);
    expect(milkIncomeChanges(farm, [], [gone!], [], now)).toEqual([]);
    expect(milkIncomeChanges(farm, [milk("3", 4)], [gone!], [], now)[0]).toMatchObject({ amount: 8_000, deleted: undefined });
  });
  it("leaves out milk from before it was turned on and milk in withdrawal", () => {
    expect(milkIncomeChanges(farm, [milk("1", 10, { createdAt: "2026-12-19T00:00:00.000Z" })], [], [], now)).toEqual([]);
    const held = heldMilk([milk("1", 15, { animalId: "a" }), milk("2", 9)], [ev("1", "tratamiento", "2026-12-18", { productId: "p" })], [oxi]);
    expect(held.map((m) => m.id)).toEqual(["1"]);
    expect(milkIncomeChanges(farm, [milk("1", 15, { animalId: "a" }), milk("2", 9)], [], held, now)[0]!.liters).toBe(9);
  });
  it("a correction is always newer than the copy it replaces", () => {
    expect(newerStamp({ updatedAt: "2026-12-20T12:00:05.000Z" }, now)).toBe("2026-12-20T12:00:05.001Z");
  });
});
