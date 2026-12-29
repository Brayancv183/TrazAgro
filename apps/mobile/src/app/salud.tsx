import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { addDays, aftosaCycle, animalLabel, appliedProduct, brucelosisCoverage, colors, plural, shadow, shortDate, todayDay, type AnimalEvent, type Product, radius } from "@trazagro/shared";
import { waitingList } from "../db/campo";
import { listAnimals, listFarmEvents, listProducts } from "../db/repo";
import { useFarm, useFarmId } from "../lib/farm";
import { useDbQuery } from "../lib/useDb";
import { Icon } from "../ui/Icon";
import { Chip, Empty, GreenHeader, Txt } from "../ui/kit";
import { Rise, Tap } from "../ui/motion";
import { Badge, Bar, HeaderAction, SectionLabel, Tag } from "../ui/campo/parts";
import { OfferNudge } from "../ui/OfferNudge";

type HealthType = "vacuna" | "tratamiento" | "desparasitacion";
const HEALTH: HealthType[] = ["vacuna", "tratamiento", "desparasitacion"];
const META: Record<HealthType, { label: string; short: string; bg: string; fg: string }> = {
  vacuna: { label: "Vacuna", short: "VA", bg: colors.greenSoft, fg: colors.selva },
  tratamiento: { label: "Tratamiento", short: "TR", bg: colors.dangerSoft, fg: colors.danger },
  desparasitacion: { label: "Desparasitación", short: "DP", bg: colors.tierraSoft, fg: colors.tierraDeep },
};
const FILTERS: { id: HealthType | "todos"; label: string }[] = [
  { id: "todos", label: "Todos" }, { id: "vacuna", label: "Vacunas" }, { id: "tratamiento", label: "Tratamientos" }, { id: "desparasitacion", label: "Desparasitación" },
];

/** Salud del hato (Salud.dc) with the withdrawal list (DiasEspera.dc) and the clinical history. */
export default function SaludScreen() {
  const router = useRouter();
  const farmId = useFarmId();
  const { farm, can } = useFarm();
  const canEdit = can("events");
  const today = todayDay();
  const [filter, setFilter] = useState<HealthType | "todos">("todos");
  const { data } = useDbQuery(async (d) => {
    const [animals, events, products] = await Promise.all([listAnimals(d, farmId), listFarmEvents(d, farmId), listProducts(d, farmId)]);
    return { animals, events, products };
  }, [farmId]);

  const animals = data?.animals ?? [];
  const events = data?.events ?? [];
  const products = data?.products ?? [];
  const byId = new Map(animals.map((a) => [a.id, a]));
  const waiting = data ? waitingList(animals, events, products, today) : [];
  // Medicines applied in the last 90 days whose product says 0 withdrawal days: often a missing value.
  const since90 = addDays(today, -90);
  const noDays = [...new Set((data ? events : [])
    .filter((e) => e.productId && e.date >= since90 && ["tratamiento", "desparasitacion"].includes(e.type))
    .filter((e) => products.find((p) => p.id === e.productId)?.kind === "medicina")
    .map((e) => appliedProduct(e, products))
    .filter((p): p is NonNullable<typeof p> => !!p && !p.withdrawalMilkDays && !p.withdrawalMeatDays)
    .map((p) => p.name))];
  const aftosa = aftosaCycle(animals, events, products, today);
  const bruce = brucelosisCoverage(animals, events, products, today);
  const pct = aftosa.total ? Math.round((aftosa.vaccinated / aftosa.total) * 100) : 0;
  const health = events.filter((e) => (HEALTH as string[]).includes(e.type) && byId.has(e.animalId));
  const thisMonth = health.filter((e) => e.date.slice(0, 7) === today.slice(0, 7)).length;
  const recent = groupHistory(health.filter((e) => e.date >= addDays(today, -90) && (filter === "todos" || e.type === filter)), products);

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 48 }}>
      <GreenHeader back kicker={farm?.name.toUpperCase() ?? ""} title="Salud del hato" waveHeight={40}
        right={canEdit ? <HeaderAction label="Registrar" accessibilityLabel="Registrar vacuna o tratamiento" onPress={() => router.push({ pathname: "/evento/nuevo", params: { kind: "vacuna" } })} /> : undefined} />

      <View style={s.main}>
          <OfferNudge offer="of-vacunas" qty={aftosa.total - aftosa.vaccinated || bruce.total - bruce.vaccinated}
            fact={aftosa.total > aftosa.vaccinated ? `Te ${aftosa.total - aftosa.vaccinated === 1 ? "falta 1 vacuna" : `faltan ${aftosa.total - aftosa.vaccinated} vacunas`} de aftosa en este ciclo`
              : bruce.total > bruce.vaccinated ? `${plural(bruce.total - bruce.vaccinated, "ternera está", "terneras están")} sin vacuna de brucelosis` : undefined} />
        <Rise index={0} style={s.card}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
            <Txt w="extrabold" size={15} style={{ flex: 1 }}>{aftosa.label}</Txt>
            <Txt w="extrabold" size={20} color={colors.selva}>{`${aftosa.vaccinated} de ${aftosa.total}`}</Txt>
          </View>
          <View accessibilityRole="progressbar" accessibilityLabel={`${aftosa.label}: ${aftosa.vaccinated} de ${aftosa.total} vacunados`}>
            <Bar pct={pct} color={colors.link} track={colors.greenSoft} height={10} />
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", marginTop: 4 }}>
            <Txt w="bold" size={14} style={{ flex: 1 }}>{bruce.label}</Txt>
            <Txt w="extrabold" size={16} color={bruce.vaccinated < bruce.total ? colors.amberText : colors.selva}>{bruce.total ? `${bruce.vaccinated} de ${bruce.total}` : "Ninguna en edad"}</Txt>
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Stat value={thisMonth} label="eventos este mes" />
            <Stat value={waiting.length} label="en días de espera" color={waiting.length ? colors.danger : undefined} />
            <Stat value={aftosa.total - aftosa.vaccinated} label="faltan de aftosa" color={aftosa.total - aftosa.vaccinated ? colors.amberText : undefined} />
          </View>
        </Rise>

        <Rise index={1} style={{ gap: 10 }}>
          <View style={{ gap: 2 }}>
            <SectionLabel>{`Días de espera · ${plural(waiting.length, "animal", "animales")}`}</SectionLabel>
            <Txt size={13} color={colors.textMuted}>Animales tratados que todavía no pueden venderse para carne o leche.</Txt>
          </View>
          <View style={s.how}>
            <Icon name="info" color={colors.selva} size={18} />
            <Txt size={13} color={colors.text} style={{ flex: 1, lineHeight: 19 }}>
              <Txt w="bold" size={13}>Se calcula solo: </Txt>
              {"fecha en que se aplicó + los días de retiro del producto. Esos días los escribes una sola vez al crear el producto en Inventario (vienen en la etiqueta). Si se aplicaron varios, cuenta el que termina más tarde."}
            </Txt>
          </View>
          {noDays.length ? (
            <Tap accessibilityRole="link" accessibilityLabel="Revisar productos sin días de retiro en Inventario" onPress={() => router.push("/inventario")} style={s.noDays}>
              <Icon name="alert" color={colors.amberText} size={18} />
              <Txt size={13} color={colors.amberText} style={{ flex: 1 }}>
                <Txt w="bold" size={13} color={colors.amberText}>{noDays.join(", ")}</Txt>
                {` ${noDays.length === 1 ? "tiene" : "tienen"} 0 días de retiro. Si la etiqueta dice otra cosa, corrígelo en Inventario.`}
              </Txt>
            </Tap>
          ) : null}
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={[s.tile, { backgroundColor: colors.warnSoft }]}>
              <Icon name="drop" color={colors.amberText} size={22} />
              <Txt w="extrabold" size={28} color={colors.amberText}>{waiting.filter((w) => w.milk).length}</Txt>
              <Txt w="bold" size={13} color={colors.amberText}>Sin vender leche</Txt>
            </View>
            <View style={[s.tile, { backgroundColor: colors.dangerSoft }]}>
              <Icon name="alert" color={colors.urgentText} size={22} />
              <Txt w="extrabold" size={28} color={colors.urgentText}>{waiting.filter((w) => w.meat).length}</Txt>
              <Txt w="bold" size={13} color={colors.urgentText}>Sin sacrificio</Txt>
            </View>
          </View>
          {data && !waiting.length ? <Empty title="Ninguno en espera" text="Toda la leche y la carne se pueden vender." /> : null}
          {waiting.map((w) => {
            const kind = w.milk && w.meat ? "Leche y carne" : w.milk ? "Leche" : "Carne";
            const red = w.meat;
            return (
              <Tap key={w.animal.id} accessibilityRole="button" accessibilityLabel={`${animalLabel(w.animal)}: ${kind}, libre el ${shortDate(w.until, today)}`}
                onPress={() => router.push({ pathname: "/animal/[id]", params: { id: w.animal.id } })} style={s.waitCard}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <Badge text={w.animal.tagVisual ? w.animal.tagVisual.slice(-3) : "—"} bg={colors.greenSoft} fg={colors.selva} size={46} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Txt w="extrabold" size={16}>{[w.animal.name, w.animal.tagVisual && `#${w.animal.tagVisual}`].filter(Boolean).join(" · ")}</Txt>
                    <Txt size={13} color={colors.textMuted}>{[w.product, shortDate(w.applied, today)].filter(Boolean).join(" · ")}</Txt>
                  </View>
                  <Tag label={kind} size={12} bg={red ? colors.dangerSoft : colors.warnSoft} fg={red ? colors.urgentText : colors.amberText} />
                </View>
                <View style={{ gap: 6 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                    <Txt size={13} color={colors.textMuted}>Faltan <Txt w="bold" size={13}>{w.daysLeft === 0 ? "menos de 1 día" : plural(w.daysLeft, "día", "días")}</Txt></Txt>
                    <Txt w="bold" size={13}>{`Libre el ${shortDate(addDays(w.until, 1), today)}`}</Txt>
                  </View>
                  <Bar pct={w.pct} color={red ? colors.urgent : colors.warn} />
                  {w.applied && (w.milkDays || w.meatDays) ? (
                    <Txt size={12} color={colors.textMuted}>
                      {`Aplicado el ${shortDate(w.applied, today)} + ${[w.milkDays && `${w.milkDays} días de leche`, w.meatDays && `${w.meatDays} días de carne`].filter(Boolean).join(" y ")}${w.product ? ` (${w.product})` : ""}`}
                    </Txt>
                  ) : null}
                  {w.milk && w.meat ? (
                    <Txt size={12} color={colors.textMuted}>{`Leche hasta ${shortDate(w.milkUntil!, today)} · Carne hasta ${shortDate(w.meatUntil!, today)}`}</Txt>
                  ) : null}
                </View>
              </Tap>
            );
          })}
        </Rise>

        <Rise index={2} style={{ gap: 10 }}>
          <SectionLabel>Historial · últimos 90 días</SectionLabel>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {FILTERS.map((f) => <Chip key={f.id} label={f.label} active={filter === f.id} onPress={() => setFilter(f.id)} />)}
          </ScrollView>
          {data && !recent.length ? <Empty title="Sin registros" text="Las vacunas y tratamientos que anotes aparecen aquí." /> : null}
          {recent.slice(0, 40).map((g) => {
            const m = META[g.type];
            const p = g.product ? { name: g.product } : undefined;
            const one = g.animalIds.length === 1 ? byId.get(g.animalIds[0]!) : undefined;
            const who = one
              ? [one.name, one.tagVisual && `#${one.tagVisual}`].filter(Boolean).join(" · ")
              : `${plural(g.animalIds.length, "animal", "animales")} · ${g.animalIds.slice(0, 3).map((id) => byId.get(id)?.name ?? `#${byId.get(id)?.tagVisual ?? "?"}`).join(", ")}${g.animalIds.length > 3 ? "…" : ""}`;
            const body = (
              <>
                <Badge text={m.short} bg={m.bg} fg={m.fg} />
                <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
                  <Txt w="extrabold" size={15}>{p ? `${m.label} · ${p.name}` : m.label}</Txt>
                  <Txt size={13} color={colors.textMuted}>{who}</Txt>
                  {g.dose || g.notes ? <Txt size={12} color={colors.textMuted}>{[g.dose && `${g.dose}${g.animalIds.length > 1 ? " c/u" : ""}`, g.notes].filter(Boolean).join(" · ")}</Txt> : null}
                </View>
                <Txt w="bold" size={12} color={colors.textMuted}>{shortDate(g.date, today)}</Txt>
              </>
            );
            return one ? (
              <Tap key={g.key} accessibilityRole="button" accessibilityLabel={`${m.label} de ${animalLabel(one)}`} onPress={() => router.push({ pathname: "/animal/[id]", params: { id: one.id } })} style={s.hist}>{body}</Tap>
            ) : <View key={g.key} style={s.hist}>{body}</View>;
          })}
        </Rise>
        <Txt size={12} color={colors.textMuted} style={{ textAlign: "center", lineHeight: 18 }}>El tiempo de espera se calcula solo con el producto que registras.</Txt>
      </View>
    </ScrollView>
  );
}

function Stat({ value, label, color = colors.text }: { value: number; label: string; color?: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Txt w="extrabold" size={18} color={color}>{value}</Txt>
      <Txt size={12} color={colors.textMuted}>{label}</Txt>
    </View>
  );
}

interface HistoryGroup { key: string; type: HealthType; date: string; product?: string; dose?: string; notes?: string; animalIds: string[] }

/** One row per application: the same product, dose and day given to several animals reads as one job. */
function groupHistory(events: AnimalEvent[], products: Product[]): HistoryGroup[] {
  const map = new Map<string, HistoryGroup>();
  for (const e of events) {
    const product = appliedProduct(e, products)?.name;
    const key = [e.type, e.date, product ?? "", e.dose ?? "", e.notes ?? "", e.createdAt.slice(0, 16)].join("|");
    const g = map.get(key) ?? { key, type: e.type as HealthType, date: e.date, product, dose: e.dose, notes: e.notes, animalIds: [] };
    g.animalIds.push(e.animalId);
    map.set(key, g);
  }
  return [...map.values()].sort((x, y) => y.date.localeCompare(x.date));
}

const s = StyleSheet.create({
  how: { flexDirection: "row", gap: 10, padding: 12, borderRadius: radius.md, backgroundColor: colors.greenSoft, alignItems: "flex-start" },
  noDays: { flexDirection: "row", gap: 10, padding: 12, borderRadius: radius.md, backgroundColor: colors.warnSoft, alignItems: "flex-start" },
  main: { paddingTop: 14, paddingHorizontal: 16, gap: 18 },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, gap: 12, ...shadow },
  tile: { flex: 1, borderRadius: radius.lg, padding: 16, gap: 4 },
  waitCard: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, gap: 12, ...shadow },
  hist: { flexDirection: "row", gap: 12, padding: 12, backgroundColor: colors.card, borderRadius: radius.md, ...shadow },
});
