import { describe, expect, it } from "vitest";
import type { Animal, AnimalEvent } from "./domain";
import { fichaHtml, fichasHtml } from "./ficha";

const cow = (id: string, tag: string, sex: Animal["sex"]): Animal => ({
  id, farmId: "f1", tagVisual: tag, name: `Vaca ${tag}`, sex, birthDate: "2022-01-10", origin: "nacido", status: "activo",
  createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z",
});
const weigh = (animalId: string, kg: number): AnimalEvent => ({ id: `w-${animalId}`, farmId: "f1", animalId, type: "pesaje", date: "2026-12-01", weightKg: kg, createdAt: "2026-12-01T10:00:00Z" });

describe("fichas de varios animales", () => {
  it("one PDF: a summary with totals, then each ficha on its own page", () => {
    const list = [cow("a1", "00123", "hembra"), cow("a2", "00124", "macho")].map((animal) => ({
      animal, events: [weigh(animal.id, 400)], products: [], today: "2026-12-18", farmName: "La Esperanza",
    }));
    const html = fichasHtml(list, { today: "2026-12-18", farmName: "La Esperanza", title: "Lote Ceba" });
    expect(html).toContain("Lote Ceba");
    expect(html).toContain("00123");
    expect(html).toContain("00124");
    expect(html).toContain("800 kg");
    expect(html.match(/class="animal"/g)).toHaveLength(2);
    // The single ficha still renders on its own.
    expect(fichaHtml(list[0]!)).toContain("Ficha del animal");
  });
});
