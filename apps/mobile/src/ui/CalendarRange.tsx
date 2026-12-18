import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { colors } from "@trazagro/shared";
import { Icon } from "./Icon";
import { Txt } from "./kit";
import { Tap } from "./motion";

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const WEEK = ["L", "M", "M", "J", "V", "S", "D"];

const pad = (n: number) => String(n).padStart(2, "0");
const dayOf = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

export interface DayRange { from?: string; to?: string }

/**
 * A month calendar to pick one day or a range: the first tap marks the start, the second the end (tapping a day
 * before the start begins again). Days after `max` can't be chosen.
 */
export function CalendarRange({ value, onChange, max }: { value: DayRange; onChange: (r: DayRange) => void; max: string }) {
  const start = value.to ?? value.from ?? max;
  const [view, setView] = useState({ y: Number(start.slice(0, 4)), m: Number(start.slice(5, 7)) - 1 });
  const first = new Date(Date.UTC(view.y, view.m, 1));
  const lead = (first.getUTCDay() + 6) % 7; // Monday first
  const days = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
  const cells: (number | undefined)[] = [...Array<undefined>(lead).fill(undefined), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(undefined);
  const atMax = dayOf(view.y, view.m, 1) >= max.slice(0, 8) + "01";

  const move = (delta: number) => setView((v) => {
    const m = v.m + delta;
    return { y: v.y + Math.floor(m / 12), m: ((m % 12) + 12) % 12 };
  });

  function pick(day: string) {
    if (!value.from || value.to || day < value.from) return onChange({ from: day, to: undefined });
    onChange({ from: value.from, to: day });
  }

  return (
    <View style={{ gap: 10 }} accessibilityLabel="Calendario">
      <View style={s.head}>
        <Tap accessibilityRole="button" accessibilityLabel="Mes anterior" onPress={() => move(-1)} hitSlop={8} style={s.arrow}>
          <Icon name="back" color={colors.selva} size={20} />
        </Tap>
        <Txt w="extrabold" size={17} style={{ flex: 1, textAlign: "center" }}>{`${MONTHS[view.m]} ${view.y}`}</Txt>
        <Tap accessibilityRole="button" accessibilityLabel="Mes siguiente" disabled={atMax} onPress={() => move(1)} hitSlop={8} style={[s.arrow, atMax && { opacity: 0.3 }]}>
          <Icon name="chevron" color={colors.selva} size={20} />
        </Tap>
      </View>
      <View style={s.grid}>
        {WEEK.map((w, i) => <View key={`w${i}`} style={s.cell}><Txt w="bold" size={12} color={colors.textMuted}>{w}</Txt></View>)}
        {cells.map((d, i) => {
          if (!d) return <View key={`e${i}`} style={s.cell} />;
          const day = dayOf(view.y, view.m, d);
          const future = day > max;
          const edge = day === value.from || day === value.to;
          const inside = !!value.from && !!value.to && day > value.from && day < value.to;
          return (
            <View key={day} style={[s.cell, inside && s.inside]}>
              <Tap accessibilityRole="button" accessibilityLabel={`${d} de ${MONTHS[view.m]}`} accessibilityState={{ selected: edge, disabled: future }}
                disabled={future} onPress={() => pick(day)} style={[s.day, edge && s.edge, day === max && !edge && s.today]}>
                <Txt w={edge ? "extrabold" : "semibold"} size={15} color={edge ? colors.onDark : future ? colors.control : colors.text}>{String(d)}</Txt>
              </Tap>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  arrow: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.limaSoft, alignItems: "center", justifyContent: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  cell: { width: `${100 / 7}%`, height: 44, alignItems: "center", justifyContent: "center" },
  inside: { backgroundColor: colors.limaSoft },
  day: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  edge: { backgroundColor: colors.selva },
  today: { borderWidth: 2, borderColor: colors.lima },
});
