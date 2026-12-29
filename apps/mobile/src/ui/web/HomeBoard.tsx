import type { ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import { addDays, agenda, colors, lotLoad, milkByDay, money, num, plural, radius, shadow, shortDate, todayDay } from "@trazagro/shared";
import { listMilk, type loadFarmBundle } from "../../db/repo";
import { useDbQuery } from "../../lib/useDb";
import { Txt } from "../kit";
import { Tap } from "../motion";

type Bundle = Awaited<ReturnType<typeof loadFarmBundle>>;

/** The rest of Inicio on the computer, beside «Tu ruta de hoy»: what comes this week, the milk, the month's money and the lots. */
export function HomeBoard({ data, farmId, showMoney }: { data: Bundle; farmId: string; showMoney: boolean }) {
  const today = todayDay();
  const { width } = useWindowDimensions();
  const { data: milk } = useDbQuery((d) => listMilk(d, farmId, addDays(today, -6)), [farmId, data]);
  const next = agenda(data.animals, data.events, data.products, today, 8).filter((i) => i.date > today).slice(0, 7);
  const days = milkByDay(milk ?? [], addDays(today, -6), today);
  const liters = days.reduce((n, d) => n + d.liters, 0);
  const top = Math.max(1, ...days.map((d) => d.liters));
  const month = data.movements.filter((m) => m.date.slice(0, 7) === today.slice(0, 7));
  const sum = (kind: "ingreso" | "gasto") => month.filter((m) => m.kind === kind).reduce((n, m) => n + m.amount, 0);
  const income = sum("ingreso"), spent = sum("gasto");
  const loose = data.animals.filter((a) => a.status === "activo" && !a.lotId).length;
  // Three columns in all when there is room; otherwise the cards go one under the other.
  const two = width >= 1320;
  const cards = [
    <Card key="agenda" title="Próximos 7 días" link="Agenda" href="/agenda">
      {next.length ? next.map((i) => <Line key={i.id} left={i.title} right={shortDate(i.date, today)} />) : <Quiet>Nada programado esta semana.</Quiet>}
    </Card>,
    <Card key="lotes" title="Lotes" link="Ver lotes" href="/lotes">
      {data.lots.slice(0, 6).map((l) => {
        const n = lotLoad(l, data.animals);
        return <Line key={l.id} left={l.name} right={l.capacity ? `${n} de ${l.capacity}` : plural(n, "animal", "animales")} warn={!!l.capacity && n > l.capacity} />;
      })}
      {!data.lots.length ? <Quiet>Todavía no hay lotes.</Quiet> : null}
      {loose ? <Line left="Sin lote" right={plural(loose, "animal", "animales")} warn /> : null}
    </Card>,
    <Card key="leche" title="Leche · 7 días" link="Leche" href="/leche">
      <Txt w="extrabold" size={26}>{`${num(liters)} L`}</Txt>
      <View style={s.bars} accessibilityLabel={`Litros por día, ${num(liters)} en la semana`}>
        {days.map((d) => (
          <View key={d.date} style={{ flex: 1, alignItems: "center", gap: 4 }}>
            <View style={{ width: "100%", height: Math.max(3, (d.liters / top) * 64), borderRadius: 4, backgroundColor: d.date === today ? colors.link : colors.pasto }} />
            <Txt size={11} color={colors.textMuted}>{Number(d.date.slice(8))}</Txt>
          </View>
        ))}
      </View>
    </Card>,
    showMoney ? (
      <Card key="plata" title="Plata de este mes" link="Costos" href="/costos">
        <Line left="Entró" right={money(income)} />
        <Line left="Salió" right={money(spent)} />
        <Line left="Queda" right={money(income - spent)} strong warn={income < spent} />
      </Card>
    ) : null,
  ].filter(Boolean);
  return (
    <View style={[s.side, { flex: two ? 2 : 1 }]}>
      {two ? <>
        <View style={s.col}>{cards.filter((_, i) => i % 2 === 0)}</View>
        <View style={s.col}>{cards.filter((_, i) => i % 2 === 1)}</View>
      </> : <View style={s.col}>{cards}</View>}
    </View>
  );
}

function Card({ title, link, href, children }: { title: string; link: string; href: Href; children: ReactNode }) {
  const router = useRouter();
  return (
    <View style={s.card}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <Txt w="extrabold" size={16}>{title}</Txt>
        <Tap accessibilityRole="link" accessibilityLabel={`${title}: ver ${link}`} onPress={() => router.push(href)} style={{ minHeight: 36, justifyContent: "center" }}>
          <Txt w="bold" size={13} color={colors.link}>{link}</Txt>
        </Tap>
      </View>
      {children}
    </View>
  );
}

function Line({ left, right, warn, strong }: { left: string; right: string; warn?: boolean; strong?: boolean }) {
  return (
    <View style={s.line}>
      <Txt w={strong ? "bold" : "regular"} size={14} numberOfLines={1} style={{ flex: 1 }}>{left}</Txt>
      <Txt w="bold" size={14} color={warn ? colors.danger : colors.text}>{right}</Txt>
    </View>
  );
}

const Quiet = ({ children }: { children: string }) => <Txt size={14} color={colors.textMuted}>{children}</Txt>;

const s = StyleSheet.create({
  side: { flexDirection: "row", gap: 16, paddingRight: 16, paddingTop: 2 },
  col: { flex: 1, gap: 16, minWidth: 0 },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, gap: 4, ...shadow },
  line: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 34, borderTopWidth: 1, borderTopColor: colors.divider },
  bars: { flexDirection: "row", alignItems: "flex-end", gap: 6, height: 86, marginTop: 6 },
});
