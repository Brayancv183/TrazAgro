import { describe, expect, it } from "vitest";
import { remindersFor } from "./reminders";
import type { AgendaItem } from "./herd";

const item = (over: Partial<AgendaItem>): AgendaItem => ({ id: "x", date: "2026-12-10", title: "", detail: "d", kind: "salud", ...over });

describe("recordatorios en el celular", () => {
  it("avisa la víspera, el mismo día o una semana antes según el tipo", () => {
    const r = remindersFor([
      item({ id: "diag:a", kind: "reproduccion", title: "Palpar a Miel #00123" }),
      item({ id: "retiro:b", title: "Termina el retiro de Canela" }),
      item({ id: "vence:p", kind: "inventario", title: "Vence Brucelosis RB51" }),
      item({ id: "parto:c", kind: "reproduccion", title: "Parto esperado de Rosa" }),
    ], "2026-12-01T08:00");
    expect(r.map((x) => [x.at, x.title])).toEqual([
      ["2026-12-03T07:00", "Esta semana vence Brucelosis RB51"],
      ["2026-12-09T18:00", "Mañana toca palpar a Miel #00123"],
      ["2026-12-09T18:00", "Mañana es el parto esperado de Rosa"],
      ["2026-12-10T06:30", "Hoy termina el retiro de Canela"],
    ]);
  });

  it("no programa lo que ya pasó", () => {
    expect(remindersFor([item({ id: "retiro:b", title: "Termina el retiro de Canela", date: "2026-12-01" })], "2026-12-01T09:00")).toEqual([]);
  });
});
