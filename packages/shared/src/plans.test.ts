import { describe, expect, it } from "vitest";
import { trialReminders, trialStatus, trialText } from "./plans";

const trial = { plan: "esencial" as const, until: "2026-12-30" };

describe("prueba gratis", () => {
  it("counts the days left, last day included, and says it kindly", () => {
    expect(trialStatus(trial, "2026-12-18")).toEqual({ plan: "esencial", until: "2026-12-30", daysLeft: 12 });
    expect(trialText(trialStatus(trial, "2026-12-18")!)).toBe("Te quedan 12 días de prueba del plan Esencial");
    expect(trialText(trialStatus(trial, "2026-12-29")!)).toBe("Mañana termina tu prueba del plan Esencial");
    expect(trialText(trialStatus(trial, "2026-12-30")!)).toBe("Hoy es el último día de tu prueba del plan Esencial");
    expect(trialStatus(trial, "2026-12-31")).toBeUndefined();
    expect(trialStatus(undefined, "2026-12-18")).toBeUndefined();
  });

  it("reminds a week, three days and one day before and on the last day, at 9 a. m., only in the future", () => {
    expect(trialReminders(trial, "2026-12-18T08:00").map((r) => r.at)).toEqual(["2026-12-23T09:00", "2026-12-27T09:00", "2026-12-29T09:00", "2026-12-30T09:00"]);
    const late = trialReminders(trial, "2026-12-29T10:00");
    expect(late).toHaveLength(1);
    expect(late[0]!.title).toBe("Hoy termina tu prueba del plan Esencial");
    expect(trialReminders(undefined, "2026-12-18T08:00")).toEqual([]);
  });
});

describe("invita a un vecino", () => {
  it("codes are 6 easy characters; the invitation carries the code and the link", async () => {
    const { isReferralCode, normalizeReferralCode, inviteUrl, inviteText } = await import("./plans");
    expect(normalizeReferralCode(" tera-27 ")).toBe("TERA27");
    expect(isReferralCode("TERA27")).toBe(true);
    expect(isReferralCode("TERA2")).toBe(false);
    expect(isReferralCode("TER427O")).toBe(false);
    expect(inviteUrl("https://trazagro.com/app", "TERA27")).toBe("https://trazagro.com/app?ref=TERA27");
    expect(inviteText("TERA27", "https://x/app?ref=TERA27")).toContain("mi código TERA27");
  });
});
