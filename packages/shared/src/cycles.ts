import type { Animal, AnimalEvent, Product } from "./domain";
import { appliedProduct, monthsBetween } from "./rules";

/**
 * Official vaccination coverage as the ICA asks for it, instead of "any vaccine in the last year":
 * - Aftosa: two cycles a year (1.º ciclo enero-junio, 2.º ciclo julio-diciembre); every active bovine counts.
 * - Brucelosis: once in life, females between 3 and 8 months of age.
 * A vaccine counts when its product name says aftosa / brucelosis (or RB51, B19).
 */
export interface Coverage { label: string; vaccinated: number; total: number }

const isAftosa = (name: string) => /aftosa/i.test(name);
export const isBrucelosis = (name: string) => /brucel|rb ?51|b ?19/i.test(name);

function vaccinatedWith(events: AnimalEvent[], products: Product[], test: (name: string) => boolean, from = "0000") {
  const byId = new Map(products.map((p) => [p.id, p]));
  return new Set(events.filter((e) => e.type === "vacuna" && e.date >= from && test(appliedProduct(e, byId)?.name ?? "")).map((e) => e.animalId));
}

export function aftosaCycle(animals: Animal[], events: AnimalEvent[], products: Product[], today: string): Coverage {
  const year = today.slice(0, 4);
  const second = Number(today.slice(5, 7)) >= 7;
  const from = `${year}-${second ? "07" : "01"}-01`;
  const active = animals.filter((a) => a.status === "activo");
  const done = vaccinatedWith(events, products, isAftosa, from);
  return { label: `${second ? "2.º" : "1.er"} ciclo de aftosa ${year}`, vaccinated: active.filter((a) => done.has(a.id)).length, total: active.length };
}

export function brucelosisCoverage(animals: Animal[], events: AnimalEvent[], products: Product[], today: string): Coverage {
  const done = vaccinatedWith(events, products, isBrucelosis);
  // Females that are or were in the 3-8 month window: from 3 months old until they leave it, plus older ones already vaccinated.
  const target = animals.filter((a) => a.status === "activo" && a.sex === "hembra" && monthsBetween(a.birthDate, today) >= 3 && (monthsBetween(a.birthDate, today) <= 8 || done.has(a.id)));
  return { label: "Brucelosis (hembras de 3 a 8 meses)", vaccinated: target.filter((a) => done.has(a.id)).length, total: target.length };
}
