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

  it("each animal's profile photo goes in its ficha and as a thumbnail in the summary; no photos, no column", () => {
    const photo = "data:image/jpeg;base64,AAAA";
    const html = fichasHtml([
      { animal: cow("a1", "00123", "hembra"), events: [], products: [], today: "2026-12-18", photo },
      { animal: cow("a2", "00124", "macho"), events: [], products: [], today: "2026-12-18" },
    ], { today: "2026-12-18" });
    expect(html.match(/class="th"/g)).toHaveLength(2);
    expect(html.split(photo).length - 1).toBe(2);
    expect(html).toContain('class="tagbox"');
    const none = fichasHtml([{ animal: cow("a2", "00124", "macho"), events: [], products: [], today: "2026-12-18" }], { today: "2026-12-18" });
    expect(none).not.toContain('class="th"');
  });
  it("lists the animal's papers (certificado de pureza) under its name", () => {
    const html = fichaHtml({ animal: cow("a1", "0452", "hembra"), events: [], products: [], today: "2026-12-18", papers: [{ label: "Certificado de pureza", images: ["data:image/png;base64,AAAA", "data:image/png;base64,BBBB"] }, { label: "Registro genealógico" }] });
    // Named without a date, and each page attached after the ficha.
    expect(html).toContain("<span>Certificado de pureza</span><span>Registro genealógico</span>");
    expect(html.match(/<div class="paper">/g)).toHaveLength(2);
    expect(html).toContain("hoja 2 de 2");
    expect(fichaHtml({ animal: cow("a1", "0452", "hembra"), events: [], products: [], today: "2026-12-18" })).not.toContain('class="papers"');
  });
});
