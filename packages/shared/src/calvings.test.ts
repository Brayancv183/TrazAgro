import { describe, expect, it } from "vitest";
import type { Animal, AnimalEvent } from "./domain";
import { fichaHtml } from "./ficha";
import { calvingCount, herdMetrics } from "./herd";
import { canHaveCalved, categoryOf } from "./rules";

const cow = (over: Partial<Animal> = {}): Animal => ({
  id: "a", farmId: "f", sex: "hembra", birthDate: "2019-01-01", origin: "comprado", status: "activo", createdAt: "2026-01-01", updatedAt: "2026-01-01", ...over,
});
const birth: AnimalEvent = { id: "e", farmId: "f", animalId: "a", type: "parto", date: "2026-05-01", createdAt: "2026-05-01" };
const today = "2026-12-29";

describe("births from before the animal was registered", () => {
  it("a bought female that already calved is a cow; without births she stays a heifer at any age", () => {
    const category = (a: Animal, ev: AnimalEvent[] = []) => categoryOf(a.sex, a.birthDate, calvingCount(a, ev), today);
    expect(category(cow({ priorCalvings: 2 }))).toBe("vaca");
    expect(category(cow())).toBe("novilla");
    expect(category(cow(), [birth])).toBe("vaca");
  });

  it("adds the births recorded later, and the herd counts her as a cow without inventing births of the year", () => {
    const a = cow({ priorCalvings: 2 });
    expect(calvingCount(a, [birth])).toBe(3);
    const m = herdMetrics([a], [], [], [], today);
    expect(m.byCategory).toEqual({ vaca: 1 });
    expect(m.births).toBe(0);
  });

  it("only asks females old enough", () => {
    expect(canHaveCalved("hembra", "2024-01-01", today)).toBe(true);
    expect(canHaveCalved("hembra", "2026-01-01", today)).toBe(false);
    expect(canHaveCalved("macho", "2019-01-01", today)).toBe(false);
  });

  it("the ficha shows her as a cow with her births", () => {
    const html = fichaHtml({ animal: cow({ priorCalvings: 2 }), events: [], products: [], today } as Parameters<typeof fichaHtml>[0]);
    expect(html).toContain("Vaca");
    expect(html).toMatch(/Partos<\/t[dh]>\s*<td[^>]*>2</);
  });
});
