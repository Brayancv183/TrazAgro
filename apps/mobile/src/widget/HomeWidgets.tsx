import type { ReactNode } from "react";
import { FlexWidget, OverlapWidget, SvgWidget, TextWidget, type ColorProp, type TextWidgetStyle } from "react-native-android-widget";
import type { WidgetData, WidgetState, WidgetTask } from "./data";

/**
 * The three home-screen widgets of docs/mockups/widget_tareas.html, for Android: «Hoy en la finca» (4×2), «Cuánto falta»
 * and «Leche de hoy» (2×2). These are not normal React components: the library turns them into an Android picture with
 * touch areas, so there are no hooks, no animations and no crossed-out text.
 */
export const WIDGETS = { tasks: "HoyEnLaFinca", ring: "CuantoFalta", milk: "LecheDeHoy" } as const;

export interface Size { width: number; height: number }

const C = { lima: "#AED581", selva: "#1B5E20", pasto: "#2E7D32", crema: "#F7F5EF", white: "#FFFFFF", soft: "rgba(255, 255, 255, 0.82)", red: "#C62828" } as const;
const TAG_FILL: Record<WidgetTask["tone"], string> = { lima: C.lima, crema: C.crema, tierra: "#6D4C41" };
const FONT = { bold: "Outfit_700Bold", extra: "Outfit_800ExtraBold", medium: "Outfit_500Medium" } as const;

/** Night from 6 p. m. to 6 a. m.: moon and stars instead of the sun. */
export const isNight = (d = new Date()) => d.getHours() < 6 || d.getHours() >= 18;

const agendaLink = (farmId?: string) => ({ clickAction: "OPEN_URI", clickActionData: { uri: `trazagro://agenda${farmId ? `?farmId=${encodeURIComponent(farmId)}` : ""}` } });

// ---------------------------------------------------------------- drawings

function hills(w: number, h: number, a: number, b: number) {
  const y = (v: number) => h * 0.54 + (v / 100) * h * 0.46, x = (v: number) => (v / 400) * w;
  return `<path d="M0 ${y(60)} C${x(60)} ${y(30)} ${x(120)} ${y(40)} ${x(180)} ${y(58)} C${x(240)} ${y(76)} ${x(300)} ${y(30)} ${x(400)} ${y(50)} V${h} H0 Z" fill="#AED581" fill-opacity="${a}"/>
<path d="M0 ${y(78)} C${x(80)} ${y(55)} ${x(150)} ${y(70)} ${x(230)} ${y(80)} C${x(300)} ${y(89)} ${x(340)} ${y(62)} ${x(400)} ${y(72)} V${h} H0 Z" fill="#AED581" fill-opacity="${b}"/>`;
}

/** Pasture at dawn, or at night; the milk one is cream. Drawn at the exact size of the widget. */
export function background({ width: w, height: h }: Size, night: boolean, milk = false): string {
  const stops = milk ? (night ? ["#3A3A33", "#2E2F29", "#23251F"] : ["#F7F5EF", "#F0ECE1", "#E9E2D3"]) : night ? ["#173D24", "#0F2A17", "#07170B"] : ["#2E7D32", "#1B5E20", "#0C3010"];
  const cx = w - 21, cy = 17;
  const star = (x: number, y: number, r: number) => `<circle cx="${w * x}" cy="${h * y}" r="${r}" fill="#FFFFFF" fill-opacity="0.8"/>`;
  const sky = milk ? "" : night
    ? `${star(0.2, 0.3, 1.2)}${star(0.45, 0.12, 0.9)}${star(0.66, 0.36, 1.1)}${star(0.52, 0.55, 0.9)}<circle cx="${cx}" cy="${cy}" r="30" fill="#F7F5EF" fill-opacity="0.1"/><path d="M${cx + 4} ${cy - 15} A15 15 0 1 0 ${cx + 15} ${cy + 4} A12 12 0 0 1 ${cx + 4} ${cy - 15} Z" fill="#F7F5EF"/>`
    : `<circle cx="${cx}" cy="${cy}" r="30" fill="#FFE082" fill-opacity="0.3"/><circle cx="${cx}" cy="${cy}" r="17" fill="#FFE082"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><defs><linearGradient id="g" x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="${stops[0]}"/><stop offset="0.55" stop-color="${stops[1]}"/><stop offset="1" stop-color="${stops[2]}"/></linearGradient></defs>
<rect width="${w}" height="${h}" fill="url(#g)"/>${sky}${milk ? hills(w, h, 0.14, 0.2) : hills(w, h, 0.18, 0.26)}</svg>`;
}

const TAG_SVG = (fill: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 46"><path d="M20 2a7 7 0 0 1 7 7v3h7a4 4 0 0 1 4 4v24a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V16a4 4 0 0 1 4-4h7V9a7 7 0 0 1 7-7z" fill="${fill}"/><circle cx="20" cy="9" r="2.6" fill="#1B5E20"/></svg>`;
const CHECK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M4 12.5l5 5L20 6.5" stroke="#1B5E20" stroke-width="3.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const WARN_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 3L22 20H2z" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linejoin="round"/><path d="M12 10v4.5" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="17.2" r="1.2" fill="#FFFFFF"/></svg>`;
const DROP_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 30"><path d="M12 1C8 8 3 13 3 19a9 9 0 0 0 18 0C21 13 16 8 12 1z" fill="#9CC3E6"/><path d="M8 19a4 4 0 0 0 4 4" stroke="#FFFFFF" stroke-width="2" fill="none" stroke-linecap="round"/></svg>`;
const COW_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 48"><ellipse cx="30" cy="30" rx="20" ry="14" fill="#F7F5EF"/><ellipse cx="22" cy="27" rx="6" ry="5" fill="#3E2723"/><ellipse cx="38" cy="34" rx="5" ry="4" fill="#3E2723"/><ellipse cx="30" cy="14" rx="11" ry="10" fill="#F7F5EF"/><ellipse cx="30" cy="19" rx="7" ry="4.5" fill="#F8BBD0"/><circle cx="26" cy="11" r="1.7" fill="#1F2A1F"/><circle cx="34" cy="11" r="1.7" fill="#1F2A1F"/><path d="M19 7c-4-1-6-4-6-6 3 1 5 2 8 3M41 7c4-1 6-4 6-6-3 1-5 2-8 3" fill="#AED581"/><rect x="36" y="2" width="7" height="8" rx="2" fill="#AED581" transform="rotate(20 39 6)"/></svg>`;

function ringSvg(size: number, share: number, alert: boolean) {
  const r = size / 2 - 5, c = 2 * Math.PI * r, m = size / 2;
  const arc = share > 0 ? `<circle cx="${m}" cy="${m}" r="${r}" stroke="${alert ? "#FFCDD2" : C.lima}" stroke-width="7" fill="none" stroke-linecap="round" stroke-dasharray="${(c * share).toFixed(1)} ${(c + 10).toFixed(1)}" transform="rotate(-90 ${m} ${m})"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}"><circle cx="${m}" cy="${m}" r="${r}" stroke="#FFFFFF" stroke-opacity="0.2" stroke-width="7" fill="none"/>${arc}</svg>`;
}

// ---------------------------------------------------------------- pieces

function T({ text, size, color = C.white, font = FONT.bold, lines = 1, style }: { text: string; size: number; color?: ColorProp; font?: string; lines?: number; style?: TextWidgetStyle }) {
  return <TextWidget text={text} maxLines={lines} truncate="END" allowFontScaling={false} style={{ fontSize: size, color, fontFamily: font, ...style }} />;
}

/** The frame of every widget: rounded corners, the drawn background and a tap anywhere that opens the Agenda. */
function Frame({ size, night, milk, farmId, label, children }: { size: Size; night: boolean; milk?: boolean; farmId?: string; label: string; children: ReactNode }) {
  return (
    <OverlapWidget {...(milk ? { clickAction: "OPEN_URI", clickActionData: { uri: "trazagro://leche" } } : agendaLink(farmId))} accessibilityLabel={label}
      style={{ width: "match_parent", height: "match_parent", borderRadius: 26, overflow: "hidden", backgroundColor: milk ? (night ? "#2E2F29" : C.crema) : night ? "#0F2A17" : C.selva }}>
      <SvgWidget svg={background(size, night, milk)} style={{ width: "match_parent", height: "match_parent" }} />
      {children}
    </OverlapWidget>
  );
}

function Center({ children, padding = 12 }: { children: ReactNode; padding?: number }) {
  return <FlexWidget style={{ width: "match_parent", height: "match_parent", padding, alignItems: "center", justifyContent: "center" }}>{children}</FlexWidget>;
}

function Ring({ size, data }: { size: number; data: WidgetData }) {
  const n = data.tasks.length;
  return (
    <OverlapWidget style={{ width: size, height: size }}>
      <SvgWidget svg={ringSvg(size, n ? (n - data.left) / n : 1, !!data.alert)} style={{ width: size, height: size }} />
      <FlexWidget style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
        <T text={String(data.left)} size={size > 70 ? 24 : 16} font={FONT.extra} />
        <T text={data.left === 1 ? "falta" : "faltan"} size={size > 70 ? 10 : 8} />
      </FlexWidget>
    </OverlapWidget>
  );
}

function Tag({ text, fill, light }: { text: string; fill: string; light: boolean }) {
  return (
    <OverlapWidget style={{ width: 26, height: 30 }}>
      <SvgWidget svg={TAG_SVG(fill)} style={{ width: 26, height: 30 }} />
      <FlexWidget style={{ width: 26, height: 30, paddingTop: 8, alignItems: "center", justifyContent: "center" }}>
        <T text={text} size={text.length > 3 ? 7 : 8.5} color={light ? C.white : C.selva} font={FONT.extra} />
      </FlexWidget>
    </OverlapWidget>
  );
}

const ROW = 34;
const GAP = 4;

function TaskRow({ t }: { t: WidgetTask }) {
  const ink: ColorProp = t.done ? "rgba(255, 255, 255, 0.6)" : C.white;
  return (
    <FlexWidget style={{ width: "match_parent", height: ROW, flexDirection: "row", alignItems: "center", paddingLeft: 5, borderRadius: 12, backgroundColor: t.done ? "rgba(174, 213, 129, 0.2)" : "rgba(255, 255, 255, 0.12)" }}>
      <Tag text={t.tag} fill={TAG_FILL[t.tone]} light={t.tone === "tierra"} />
      <FlexWidget style={{ flex: 1, flexDirection: "row", alignItems: "center", paddingLeft: 8 }}>
        <T text={t.who} size={13} color={ink} font={FONT.extra} />
        <T text={t.done ? " · hecho" : ` · ${t.what}`} size={12.5} color={t.done ? ink : C.soft} font={FONT.medium} />
      </FlexWidget>
      <FlexWidget clickAction="TASK" clickActionData={{ id: t.id }} accessibilityLabel={`${t.done ? "Desmarcar" : "Marcar como hecho"}: ${t.who}, ${t.what}`}
        style={{ width: 46, height: ROW, alignItems: "center", justifyContent: "center" }}>
        <FlexWidget style={{ width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center", ...(t.done ? { backgroundColor: C.lima } : { borderWidth: 2, borderColor: "rgba(255, 255, 255, 0.65)" }) }}>
          {t.done ? <SvgWidget svg={CHECK_SVG} style={{ width: 15, height: 15 }} /> : null}
        </FlexWidget>
      </FlexWidget>
    </FlexWidget>
  );
}

function AlertRow({ a }: { a: NonNullable<WidgetData["alert"]> }) {
  return (
    <FlexWidget style={{ width: "match_parent", height: ROW, flexDirection: "row", alignItems: "center", paddingLeft: 5, paddingRight: 14, borderRadius: 12, backgroundColor: "rgba(198, 40, 40, 0.85)" }}>
      <Tag text={a.tag} fill={C.crema} light={false} />
      <FlexWidget style={{ flex: 1, flexDirection: "row", alignItems: "center", paddingLeft: 8 }}>
        <T text={a.who} size={13} font={FONT.extra} />
        <T text={` · ${a.what}`} size={12.5} font={FONT.medium} />
      </FlexWidget>
      <SvgWidget svg={WARN_SVG} style={{ width: 18, height: 18 }} />
    </FlexWidget>
  );
}

function FarmArrow({ step }: { step: -1 | 1 }) {
  return (
    <FlexWidget clickAction="FARM" clickActionData={{ step }} accessibilityLabel={step < 0 ? "Finca anterior" : "Finca siguiente"} style={{ width: 34, height: 24, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: "rgba(255, 255, 255, 0.16)" }}>
      <T text={step < 0 ? "‹" : "›"} size={15} font={FONT.extra} />
    </FlexWidget>
  );
}

function Party({ size, text, detail }: { size: number; text: string; detail?: string }) {
  return (
    <Center>
      <SvgWidget svg={COW_SVG} style={{ width: size, height: Math.round(size * 0.8) }} />
      <T text={text} size={size > 50 ? 17 : 14} font={FONT.extra} style={{ marginTop: 4 }} />
      {detail ? <T text={detail} size={12} color={C.soft} font={FONT.medium} style={{ marginTop: 2 }} /> : null}
    </Center>
  );
}

// ---------------------------------------------------------------- widgets

/** 4×2: the farm, how much is left, the tasks to tick and «+ Registrar». Taller widgets show more tasks. */
export function TasksWidget({ data, size, night }: { data: WidgetData; size: Size; night: boolean }) {
  const { tasks, left, alert } = data;
  const space = size.height - 16 - 48 - 6;
  const wanted = tasks.length + (alert ? 1 : 0);
  const fit = Math.max(1, Math.floor((space + GAP) / (ROW + GAP)));
  // With tasks left out, the last line says how many, if there is room for it.
  const more = wanted > fit;
  const rows = tasks.slice(0, Math.max(0, fit - (alert ? 1 : 0)));
  const hasLine = space - fit * (ROW + GAP) + GAP >= 14;
  const wide = size.width >= 290;
  return (
    <Frame size={size} night={night} farmId={data.farmId} label={`Hoy en ${data.farm}: ${left} ${left === 1 ? "tarea" : "tareas"} por hacer. Abrir la agenda`}>
      <FlexWidget style={{ width: "match_parent", height: "match_parent", paddingHorizontal: 12, paddingTop: 10, paddingBottom: 6 }}>
        <FlexWidget style={{ width: "match_parent", height: 48, flexDirection: "row", alignItems: "center" }}>
          <Ring size={48} data={data} />
          <FlexWidget style={{ flex: 1, paddingLeft: 10, paddingRight: 6 }}>
            {data.farms > 1 ? null : <T text="HOY EN LA FINCA" size={10} color={C.lima} font={FONT.extra} style={{ letterSpacing: 0.1 }} />}
            <T text={data.farm} size={16} font={FONT.extra} />
            {data.farms > 1 ? (
              <FlexWidget style={{ flexDirection: "row", alignItems: "center" }}>
                <FarmArrow step={-1} />
                <T text={`${data.at} de ${data.farms}`} size={11} color={C.soft} style={{ marginHorizontal: 7 }} />
                <FarmArrow step={1} />
              </FlexWidget>
            ) : null}
          </FlexWidget>
          <FlexWidget clickAction="OPEN_URI" clickActionData={{ uri: `trazagro://evento/nuevo?farmId=${encodeURIComponent(data.farmId)}` }} accessibilityLabel="Registrar"
            style={{ height: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: C.lima, alignItems: "center", justifyContent: "center" }}>
            <T text={wide ? "+ Registrar" : "+"} size={wide ? 13 : 20} color={C.selva} font={FONT.extra} />
          </FlexWidget>
        </FlexWidget>
        {!left && !alert ? (
          <FlexWidget style={{ flex: 1, width: "match_parent", flexDirection: "row", alignItems: "center", justifyContent: "center" }}>
            <SvgWidget svg={COW_SVG} style={{ width: 58, height: 46 }} />
            <FlexWidget style={{ paddingLeft: 12 }}>
              <T text="¡Todo listo por hoy!" size={17} font={FONT.extra} />
              <T text={data.tomorrow ?? "Mañana no hay nada programado"} size={12} color={C.soft} font={FONT.medium} />
            </FlexWidget>
          </FlexWidget>
        ) : (
          <FlexWidget style={{ width: "match_parent", marginTop: 6, flexGap: GAP }}>
            {alert ? <AlertRow a={alert} /> : null}
            {rows.map((t) => <TaskRow key={t.id} t={t} />)}
          </FlexWidget>
        )}
        {more && hasLine && (left || alert) ? (
          <FlexWidget style={{ width: "match_parent", alignItems: "center", paddingTop: 1 }}>
            <T text={`y ${wanted - rows.length - (alert ? 1 : 0)} más · toca para ver la agenda`} size={10} color={C.soft} />
          </FlexWidget>
        ) : null}
      </FlexWidget>
    </Frame>
  );
}

/** 2×2: the ring and what comes next. */
export function RingWidget({ data, size, night }: { data: WidgetData; size: Size; night: boolean }) {
  const next = data.tasks.find((t) => !t.done);
  const small = size.height < 140;
  const ring = Math.max(52, Math.min(84, Math.min(size.width, size.height) - 66));
  return (
    <Frame size={size} night={night} farmId={data.farmId} label={`${data.left} ${data.left === 1 ? "tarea" : "tareas"} por hacer hoy en ${data.farm}. Abrir la agenda`}>
      {!data.left && !data.alert ? <Party size={48} text="¡Todo listo!" detail={data.farms > 1 ? data.farm : undefined} /> : (
        <Center padding={small ? 6 : 10}>
          <Ring size={ring} data={data} />
          <T text={data.alert ? data.alert.who : next!.who} size={12.5} color={data.alert ? "#FFCDD2" : C.white} font={FONT.extra} style={{ marginTop: small ? 2 : 6, textAlign: "center" }} />
          <T text={data.alert ? data.alert.what : next!.what} size={11} color={C.soft} font={FONT.medium} lines={small ? 1 : 2} style={{ textAlign: "center" }} />
        </Center>
      )}
    </Frame>
  );
}

const num = (n: number) => String(n).replace(".", ",");

/** 2×2: today's liters, with +5 and −5 for the tank. */
export function MilkWidget({ data, size, night }: { data: WidgetData; size: Size; night: boolean }) {
  const { liters, yesterday, canWrite, canTake, held } = data.milk;
  const ink = night ? C.crema : C.selva, soft = night ? C.lima : C.pasto;
  const up = yesterday > 0 && liters > yesterday ? Math.round((liters / yesterday - 1) * 100) : 0;
  const note = held ? `${held} en retiro: no la eches` : up ? `▲ ${up} % que ayer` : yesterday ? `Ayer: ${num(yesterday)} L` : "Tanque de todo el día";
  const small = size.height < 140;
  const button = (step: number, on: boolean) => (
    <FlexWidget {...(on ? { clickAction: "MILK", clickActionData: { step, farmId: data.farmId } } : {})} accessibilityLabel={step < 0 ? "Quitar 5 litros" : "Sumar 5 litros"}
      style={{ width: 48, height: small ? 34 : 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: step > 0 ? C.selva : night ? "rgba(255, 255, 255, 0.14)" : "rgba(27, 94, 32, 0.14)" }}>
      <T text={step < 0 ? "−5" : "+5"} size={16} font={FONT.extra} color={step > 0 ? C.white : on ? ink : night ? "rgba(247, 245, 239, 0.4)" : "rgba(27, 94, 32, 0.35)"} />
    </FlexWidget>
  );
  return (
    <Frame size={size} night={night} milk label={`Leche de hoy en ${data.farm}: ${num(liters)} litros. Abrir Leche`}>
      <Center padding={small ? 6 : 10}>
        <FlexWidget style={{ flexDirection: "row", alignItems: "center" }}>
          <SvgWidget svg={DROP_SVG} style={{ width: 12, height: 15 }} />
          <T text={data.farms > 1 ? data.farm : "LECHE DE HOY"} size={11} color={soft} font={FONT.extra} style={{ marginLeft: 5 }} />
        </FlexWidget>
        <T text={`${num(liters)} L`} size={small ? 24 : 32} color={ink} font={FONT.extra} />
        <T text={note} size={10.5} color={held ? (night ? "#FFCDD2" : C.red) : soft} />
        {canWrite ? (
          <FlexWidget style={{ flexDirection: "row", marginTop: small ? 3 : 6, flexGap: 8 }}>
            {button(-5, canTake)}
            {button(5, true)}
          </FlexWidget>
        ) : null}
      </Center>
    </Frame>
  );
}

/** What each widget shows for a state; before the first use, how to start. */
export function drawWidget(name: string, state: WidgetState, size: Size, night = isNight()) {
  if (!state.ok) {
    return (
      <Frame size={size} night={night} label={state.text}>
        <Center>
          <SvgWidget svg={COW_SVG} style={{ width: 44, height: 35 }} />
          <T text={state.text} size={13} lines={3} style={{ marginTop: 6, textAlign: "center" }} />
        </Center>
      </Frame>
    );
  }
  const p = { data: state.data, size, night };
  return name === WIDGETS.milk ? <MilkWidget {...p} /> : name === WIDGETS.ring ? <RingWidget {...p} /> : <TasksWidget {...p} />;
}
