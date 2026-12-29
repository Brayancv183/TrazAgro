import { useState, type ReactNode } from "react";
import { Image, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import {
  addDays, ageText, appliedProduct, calvingCount, ANIMAL_DOCS, animalDocLabel, animalLabel, TRASH_DAYS, type AnimalDoc, fichaHtml, canWrite, categoryOf, colors, inWithdrawal, num, REPRO_LABEL, reproStatus, shadow, shortDate, symptomLabel, todayDay, weightSummary, withdrawalFor,
  type AnimalEvent, type Category, type EventType, type Product, canManageTeam, radius } from "@trazagro/shared";
import { pendingRecordIds, shortLot } from "../../db/animales";
import { addPhoto, deletePhoto, listPhotos, type Photo } from "../../db/photos";
import { getAnimal, listChildren, listEvents, listLots, listMilk, listProducts, FIXABLE } from "../../db/repo";
import { EventFixSheet } from "../../ui/animales/EventFixSheet";
import { useFarm } from "../../lib/farm";
import { loadSession } from "../../lib/session";
import { loadAuthors } from "../../lib/people";
import { api, ApiError } from "../../lib/api";
import { qrSvg, sharePdf } from "../../lib/pdf";
import { appQr, logoDataUri, photoDataUri } from "../../lib/brand";
import { pdfInvite } from "../../lib/referral";
import { isPdf, openReceipt, pickReceiptPdf } from "../../lib/receipts";
import { runSync } from "../../sync/engine";
import { useDbQuery } from "../../lib/useDb";
import { Icon } from "../../ui/Icon";
import { Banner, Button, Chip, EarTag, Empty, Field, GreenHeader, Sheet, tagTone, Txt, Wave } from "../../ui/kit";
import { Rise, Tap } from "../../ui/motion";
import { BarGhost, BarMain, BottomBar, DashedButton, SegTabs } from "../../ui/animales/parts";
import { pickPhoto } from "../../ui/animales/photo";
import { QrModal, qrValue } from "../../ui/animales/QrModal";
import { failedText, paperFiles } from "../../lib/papers";
import { ShareSheet, type SharePart } from "../../ui/animales/ShareSheet";
import { statusOf } from "../../ui/animales/status";
import { ZoomImage } from "../../ui/ZoomImage";

const EVENT_LABEL: Record<EventType, string> = {
  vacuna: "Vacuna", tratamiento: "Tratamiento", desparasitacion: "Desparasitación", pesaje: "Pesaje", parto: "Parto", servicio: "Servicio",
  diagnostico: "Palpación", secado: "Secado", traslado: "Cambio de lote", baja: "Baja", nota: "Nota", reporte_ica: "Reportado al ICA", aborto: "Aborto",
};
/** Timeline ring color per event, as in the mockup (blue weighing, amber photo estimate, red treatment, pink births…). */
const RING: Record<EventType, string> = {
  vacuna: colors.hoja, tratamiento: colors.urgent, desparasitacion: colors.tierra, pesaje: colors.info, parto: colors.rosa, servicio: colors.rosa,
  diagnostico: colors.rosa, secado: colors.info, traslado: colors.hint, baja: colors.danger, nota: colors.hint, reporte_ica: colors.selva, aborto: colors.urgent,
};
const METHOD = { bascula: "Báscula", foto: "Estimado por foto", manual: "Escrito a mano", cinta: "Estimado con cinta" } as const;
const STATUS_LABEL = { activo: "activo", vendido: "vendido", muerto: "murió", sacrificado: "sacrificado", perdido: "perdido o robado", trasladado: "trasladado a otra finca" } as const;
const SALUD: EventType[] = ["vacuna", "tratamiento", "desparasitacion"];
const REPRO: EventType[] = ["parto", "servicio", "diagnostico", "secado", "aborto"];
type Tab = "todo" | "salud" | "peso" | "partos" | "hijos";

/** Life stages in order, with when each one starts. The category changes on its own (categoryOf). */
const STAGES: Record<"hembra" | "macho", { id: Category; label: string; when: string }[]> = {
  hembra: [{ id: "ternera", label: "Ternera", when: "Al nacer" }, { id: "novilla", label: "Novilla", when: "A los 12 meses" }, { id: "vaca", label: "Vaca", when: "Con el primer parto" }],
  macho: [{ id: "ternero", label: "Ternero", when: "Al nacer" }, { id: "novillo", label: "Novillo", when: "A los 12 meses" }, { id: "toro", label: "Toro", when: "A los 24 meses" }],
};

export default function FichaScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const db = useSQLiteContext();
  const insets = useSafeAreaInsets();
  const tileW = (Math.min(useWindowDimensions().width, 640) - 42) / 2;
  const { roleOf, farms } = useFarm();
  const [tab, setTab] = useState<Tab>("todo");
  const [qr, setQr] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [viewing, setViewing] = useState<Photo>();
  const [adding, setAdding] = useState<{ year: number; note: string }>();
  const [addingDoc, setAddingDoc] = useState<{ doc: AnimalDoc; note: string; error?: string }>();
  const [trashed, setTrashed] = useState(false);
  const [fixing, setFixing] = useState<AnimalEvent>();
  const [fixed, setFixed] = useState<string>();
  const { data, reload } = useDbQuery(async (d) => {
    const animal = await getAnimal(d, id);
    if (!animal) return null;
    const [events, children, products, lots, mother, milk, photos, pending, session, father, authors] = await Promise.all([
      listEvents(d, id), listChildren(d, id), listProducts(d, animal.farmId), listLots(d, animal.farmId),
      animal.motherId ? getAnimal(d, animal.motherId) : Promise.resolve(null), listMilk(d, animal.farmId, addDays(todayDay(), -6)),
      listPhotos(d, animal.farmId, id), pendingRecordIds(d), loadSession(),
      animal.fatherId ? getAnimal(d, animal.fatherId) : Promise.resolve(null), loadAuthors(d, animal.farmId),
    ]);
    return { animal, events, children, products, lot: lots.find((l) => l.id === animal.lotId), mother, milk: milk.filter((m) => m.animalId === id), photos, pending, session: !!session, father, authors };
  }, [id]);

  if (data === null) return <View style={{ flex: 1 }}><GreenHeader back title="No encontrado" /><Empty title="Este animal no existe" text="Puede que se haya dado de baja." /></View>;
  if (!data) return <GreenHeader back title="Cargando…" />;

  const { animal: a, events, children, products, lot, mother, milk, photos: allPhotos, pending, session, father, authors } = data;
  // "Cómo ha crecido" shows the animal's own photos; photos taken with an event live in Fotos documentales.
  const photos = allPhotos.filter((p) => !p.eventId && !p.doc);
  // Papers (certificado de pureza…): photos or PDFs kept apart from the pictures of the animal.
  const papers = allPhotos.filter((p) => p.doc);
  const evidence = allPhotos.filter((p) => !p.doc);
  const eventPhotos = new Set(allPhotos.map((p) => p.eventId).filter(Boolean));
  const today = todayDay();
  const farm = farms.find((f) => f.id === a.farmId);
  const births = calvingCount(a, events);
  const category = categoryOf(a.sex, a.birthDate, births, today);
  const w = withdrawalFor(events, products);
  const active = inWithdrawal(w, today);
  const exitEvent = events.find((e) => e.type === "baja");
  const weight = weightSummary(events);
  const repro = a.sex === "hembra" && births + events.filter((e) => e.type === "servicio").length > 0 ? reproStatus(events, today) : undefined;
  const milkDays = new Set(milk.map((m) => m.date)).size;
  const milkAvg = milkDays ? milk.reduce((n, m) => n + m.liters, 0) / milkDays : undefined;
  const label = animalLabel(a);
  const editable = a.status === "activo" && canWrite(roleOf(a.farmId), "animals");
  const canFix = canWrite(roleOf(a.farmId), "events");
  const female = a.sex === "hembra";
  const cloud = !farm?.isDemo && session;
  // The profile photo is always the animal's own (never an event photo from Fotos documentales).
  const hero = photos[0];

  /** Opens the "Agregar foto" sheet for a year (this year by default). */
  const takePhoto = (year = Number(today.slice(0, 4))) => setAdding({ year, note: "" });

  async function savePhoto(source: "camera" | "library") {
    if (!adding) return;
    const uri = await pickPhoto(source);
    if (!uri) return;
    // Old pictures are filed under their year: on the birthday if born that year, otherwise mid-year.
    const bornYear = Number(a.birthDate.slice(0, 4));
    const createdAt = adding.year === Number(today.slice(0, 4)) ? undefined
      : `${adding.year === bornYear ? a.birthDate : `${adding.year}-06-15`}T12:00:00.000Z`;
    await addPhoto(db, { farmId: a.farmId, animalId: a.id, uri, note: adding.note.trim() || undefined, createdAt });
    setAdding(undefined);
    reload();
  }

  async function saveDoc(source: "camera" | "library" | "pdf") {
    if (!addingDoc) return;
    let uri: string | undefined;
    if (source === "pdf") {
      const picked = await pickReceiptPdf();
      if (picked && "error" in picked) return setAddingDoc({ ...addingDoc, error: picked.error });
      uri = picked?.uri;
    } else {
      uri = await pickPhoto(source);
    }
    if (!uri) return;
    await addPhoto(db, { farmId: a.farmId, animalId: a.id, doc: addingDoc.doc, uri, note: addingDoc.note.trim() || undefined });
    setAddingDoc(undefined);
    reload();
  }

  async function trash(id: string) {
    await deletePhoto(db, id);
    setViewing(undefined);
    setTrashed(true);
    reload();
  }

  /** The whole ficha as a PDF (same template as the shared link), with the animal's documents attached at the end. */
  async function sharePdfFicha(parts: Set<SharePart>) {
    // «¿Quieres esto para tu finca?» with this account's code (none for the test farm or without an account).
    const invite = farm?.isDemo ? undefined : await pdfInvite(db);
    const files = await paperFiles(parts.has("docs") ? papers : []);
    const html = fichaHtml({
      animal: a, events, products, today, farmName: farm?.name, lotName: lot?.name, milkAvg,
      motherLabel: mother ? `${mother.name ?? ""}${mother.tagVisual ? ` #${mother.tagVisual}` : ""}`.trim() : undefined,
      fatherLabel: father ? `${father.name ?? ""}${father.tagVisual ? ` #${father.tagVisual}` : ""}`.trim() : undefined,
      photo: await photoDataUri(hero?.uri),
      qrSvg: await qrSvg(qrValue(a)).catch(() => undefined),
      logo: await logoDataUri(), qrApp: await appQr(invite?.url), invite,
      papers: files.papers,
      parts: { id: parts.has("id"), salud: parts.has("salud"), peso: parts.has("peso"), repro: parts.has("repro") },
    });
    return { result: await sharePdf(html, `Ficha de ${label}`, files.pdfs), warning: failedText(files.failed) };
  }

  /** Ends every link already sent for this animal. */
  async function revokeLinks() {
    const s = await loadSession();
    if (!s) throw new Error("Inicia sesión en Cuenta y respaldo para anular enlaces.");
    try {
      return (await api.revokeLinks(s.token, a.farmId, a.id)).revoked;
    } catch (e) {
      throw new Error(e instanceof ApiError && e.status === 0 ? "Sin señal: anular enlaces necesita internet." : e instanceof Error ? e.message : "No se pudieron anular.");
    }
  }

  /** Read-only link on the server. Needs an account and the farm synced (the test farm never leaves the phone). */
  async function createLink() {
    if (farm?.isDemo) throw new Error("La finca de prueba no se comparte por enlace. Registra tu finca para usar esta opción.");
    const s = await loadSession();
    if (!s) throw new Error("Inicia sesión en Cuenta y respaldo para crear enlaces.");
    await runSync(db, s.token).catch(() => undefined);
    try {
      return await api.shareAnimal(s.token, a.farmId, a.id);
    } catch (e) {
      throw new Error(e instanceof ApiError && e.status === 0 ? "Sin señal: el enlace necesita internet." : e instanceof Error ? e.message : "No se pudo crear el enlace.");
    }
  }

  /** Offers the animal to another TrazAgro user (the buyer accepts it in their farm). */
  async function transferTo(phone: string, price?: number) {
    if (farm?.isDemo) throw new Error("Los animales de la finca de prueba no se pueden pasar. Registra tu finca para usar esta opción.");
    const s = await loadSession();
    if (!s) throw new Error("Inicia sesión en Cuenta y respaldo para pasar animales.");
    await runSync(db, s.token).catch(() => undefined);
    try {
      await api.transfer(s.token, a.farmId, a.id, phone, price);
    } catch (e) {
      throw new Error(e instanceof ApiError && e.status === 0 ? "Sin señal: pasar el animal necesita internet." : e instanceof Error ? e.message : "No se pudo enviar.");
    }
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: "todo", label: "Todo" }, { id: "salud", label: "Salud" }, { id: "peso", label: "Peso" },
    female ? { id: "partos", label: "Partos" } : { id: "hijos", label: "Hijos" },
  ];
  const rows = tab === "todo" ? events : tab === "salud" ? events.filter((e) => SALUD.includes(e.type)) : tab === "peso" ? events.filter((e) => e.type === "pesaje") : tab === "partos" ? events.filter((e) => REPRO.includes(e.type)) : [];

  const lastBirth = events.find((e) => e.type === "parto");
  const openMilk = () => router.push({ pathname: "/leche", params: { animalId: a.id } });
  const stages = STAGES[a.sex];
  const stageAt = stages.findIndex((x) => x.id === category);
  const reproNow = female && category !== "ternera" ? (repro ?? reproStatus(events, today)) : undefined;
  const facts: { k: string; v: string; s: string; good?: boolean }[] = [
    { k: "Edad", v: ageText(a.birthDate, today), s: `Nació ${shortDate(a.birthDate)}` },
    ...(female ? [{ k: "Leche", v: milkAvg !== undefined ? `${num(milkAvg)} L/día` : "—", s: "Ver ordeños ›" }] : []),
    ...(female ? [{ k: "Partos", v: String(births), s: repro?.state === "prenada" ? `Parto: ${shortDate(repro.expectedCalving!, today)}` : repro?.state === "servida" ? `Palpar: ${shortDate(repro.checkOn!, today)}` : lastBirth ? `Último: ${shortDate(lastBirth.date, today)}` : births ? "Antes de registrarla" : "Ninguno" }] : []),
    { k: "Peso", v: weight.lastKg ? `${num(weight.lastKg, 0)} kg` : "—", good: (weight.dailyGainKg ?? -1) >= 0,
      s: weight.dailyGainKg !== undefined ? `${weight.dailyGainKg >= 0 ? "▲" : "▼"} ${num(Math.abs(weight.dailyGainKg), 2)} kg/día` : weight.lastDate ? shortDate(weight.lastDate, today) : "Sin pesajes" },
    { k: "Raza", v: a.breed ?? "—", s: category.charAt(0).toUpperCase() + category.slice(1) },
    { k: "Lote", v: shortLot(lot) ?? "—", s: lot?.purpose ?? (lot?.name.split(" · ")[1] ?? "Sin lote") },
    ...(!female ? [{ k: "Hijos", v: String(children.length), s: "Registrados" }] : []),
  ];

  const family: { k: string; v: string; href?: string }[] = [
    { k: "Origen", v: a.origin === "nacido" ? "Nació en la finca" : "Comprado" },
    { k: "Madre", v: mother ? `${mother.name ?? ""} · #${mother.tagVisual ?? "—"}` : "No registrada", href: mother?.id },
    { k: "Padre", v: father ? `${father.name ?? ""} · #${father.tagVisual ?? "—"}` : a.sireNote ?? "No registrado", href: father?.id },
    ...(children.length || female ? [{ k: female ? "Crías" : "Hijos", v: children.length ? `${animalLabel(children[0]!)}${children[0]!.tagVisual && children[0]!.name ? ` #${children[0]!.tagVisual}` : ""}${children.length > 1 ? ` y ${children.length - 1} más` : ""}` : "Todavía no", href: children[0]?.id }] : []),
  ];

  // "Cómo ha crecido": one tile per year since birth (last four), with the newest photo of that year.
  const thisYear = Number(today.slice(0, 4));
  const born = Number(a.birthDate.slice(0, 4));
  const first = Math.max(born, thisYear - 3);
  const years = Array.from({ length: 4 }, (_, i) => first + i);

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingBottom: editable ? 120 : 40 }}>
        <View style={[s.hero, { height: 290 + insets.top }]}>
          <Pressable accessibilityRole="button" accessibilityLabel={hero ? `Ver foto de ${label}` : editable ? `Agregar foto de ${label}` : `${label} no tiene foto`}
            onPress={() => (hero ? setViewing(hero) : editable ? takePhoto() : undefined)} style={StyleSheet.absoluteFill}>
            {hero ? (
              <>
                <Image source={{ uri: hero.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.12)" }]} />
              </>
            ) : (
              <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center", gap: 10, paddingTop: insets.top }]}>
                <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
                  <Defs><RadialGradient id="hg" cx="50%" cy="50%" r="72%"><Stop offset="0" stopColor={colors.hoja} /><Stop offset="1" stopColor={colors.selva} /></RadialGradient></Defs>
                  <Rect width="100%" height="100%" fill="url(#hg)" />
                </Svg>
                <Svg width={300} height={300} viewBox="0 0 160 160" style={{ position: "absolute", left: 45, top: insets.top - 6 }}>
                  <Circle cx={80} cy={80} r={66} fill="none" stroke="rgba(174,213,129,0.35)" strokeWidth={1.5} strokeDasharray="2 9" strokeLinecap="round" />
                  <Circle cx={80} cy={14} r={5} fill={colors.lima} /><Circle cx={14} cy={80} r={5} fill={colors.lima} /><Circle cx={127} cy={127} r={5} fill={colors.lima} />
                </Svg>
                <View style={s.heroRing}><Icon name="camera" color={colors.lima} size={32} /></View>
                <Txt w="bold" size={15} color={colors.onDark}>{editable ? `Agregar foto de ${label}` : "Todavía no tiene foto"}</Txt>
                {editable ? <Txt size={12} color={colors.onDarkMuted}>Toca para tomarla o elegirla</Txt> : null}
              </View>
            )}
          </Pressable>
          <View style={[s.heroTop, { top: insets.top + 16 }]}>
            <Tap accessibilityRole="button" accessibilityLabel="Volver a animales" onPress={() => (router.canGoBack() ? router.back() : router.replace("/animales"))} style={s.glass}>
              <Icon name="back" color={colors.onDark} size={22} width={2.2} />
            </Tap>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Tap accessibilityRole="button" accessibilityLabel="Compartir ficha" onPress={() => setSharing(true)} style={s.glass}><Icon name="share" color={colors.onDark} size={20} width={2.2} /></Tap>
              <Tap accessibilityRole="button" accessibilityLabel="Código QR" onPress={() => setQr(true)} style={s.glass}><Icon name="qr" color={colors.onDark} size={20} /></Tap>
              {editable ? (
                <Tap accessibilityRole="button" accessibilityLabel="Editar datos" onPress={() => router.push({ pathname: "/animal/editar", params: { id: a.id } })} style={s.edit}>
                  <Icon name="edit" color={colors.selva} size={16} width={2.2} />
                  <Txt w="bold" size={14} color={colors.selva}>Editar</Txt>
                </Tap>
              ) : null}
            </View>
          </View>
          <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}><Wave height={40} style={{ backgroundColor: "transparent" }} /></View>
        </View>

        <View style={{ paddingHorizontal: 16, gap: 14 }}>
          <Rise index={0} style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <EarTag code={a.tagVisual} tone={tagTone(a.sex)} size={52} />
            <View style={{ flex: 1, gap: 3 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <Txt w="extrabold" size={32} style={{ letterSpacing: -0.64, lineHeight: 34 }}>{label}</Txt>
                <View style={s.status}><Txt w="bold" size={12} color={colors.selva}>{a.status === "activo" ? statusOf({ category, milkAvg, repro }) : "De baja"}</Txt></View>
              </View>
              <Txt size={13} color={colors.textMuted}>
                {[a.tagVisual ? `#${a.tagVisual}` : "Sin arete", a.rfid ? `Chip ${a.rfid}` : "Sin chip", female ? "Hembra" : "Macho"].join(" · ")}
              </Txt>
            </View>
          </Rise>
          {a.tags?.length || editable ? (
            <View style={s.tags}>
              {a.tags?.map((t) => <View key={t} style={s.tag}><Icon name="tag" color={colors.selva} size={13} width={2.4} /><Txt w="bold" size={13} color={colors.selva}>{t}</Txt></View>)}
              {editable ? (
                <Tap accessibilityRole="button" accessibilityLabel="Agregar etiqueta" onPress={() => router.push({ pathname: "/animal/editar", params: { id: a.id } })} style={s.tagAdd}>
                  <Txt w="bold" size={13} color={colors.link}>{a.tags?.length ? "+ Etiqueta" : "+ Agregar etiqueta"}</Txt>
                </Tap>
              ) : null}
            </View>
          ) : null}

          {a.status !== "activo" ? (
            <Banner icon="note" tone="danger" title={`Salió de la finca: ${STATUS_LABEL[a.status]}`}
              text={exitEvent ? `${shortDate(exitEvent.date, today)} · ${exitEvent.notes ?? ""}` : undefined} />
          ) : null}
          {a.status === "activo" && (active.meat || active.milk) ? (
            <Banner icon="retiro" tone="warn" title="En días de retiro"
              text={[active.milk && `Leche: no vender hasta el ${shortDate(w.milkUntil!, today)}`, active.meat && `Carne: no sacrificar ni vender para carne hasta el ${shortDate(w.meatUntil!, today)}`].filter(Boolean).join("\n")} />
          ) : null}

          <Rise index={1} style={s.facts}>
            {facts.map((f) => {
              const body = (
                <>
                  <Txt size={12} color={colors.textMuted}>{f.k}</Txt>
                  <Txt w="extrabold" size={f.v.length > 8 ? 16 : 19} style={{ lineHeight: 22 }} numberOfLines={1}>{f.v}</Txt>
                  <Txt w="bold" size={11} color={(f.good && f.k === "Peso" && weight.dailyGainKg !== undefined) || f.k === "Leche" ? colors.link : colors.textMuted} numberOfLines={1}>{f.s}</Txt>
                </>
              );
              return f.k === "Leche" ? (
                <Tap key={f.k} accessibilityRole="link" accessibilityLabel={`Leche: ${f.v}. Ver y corregir sus ordeños`} onPress={openMilk} style={s.fact}>{body}</Tap>
              ) : <View key={f.k} style={s.fact}>{body}</View>;
            })}
          </Rise>

          <Rise index={2} style={s.stageCard}>
            <View style={s.sectionHead}>
              <Txt w="extrabold" size={16}>Etapa</Txt>
              <Txt w="semibold" size={12} color={colors.textMuted} style={{ flexShrink: 1, textAlign: "right" }}>{`Cambia sola con la edad${female ? " y los partos" : ""}`}</Txt>
            </View>
            <View style={s.stages}>
              {stages.map((st, i) => {
                const on = i === stageAt;
                const done = i < stageAt;
                return (
                  <View key={st.id} style={{ flex: 1, gap: 6 }} accessibilityLabel={`${st.label}: ${st.when}${on ? ", etapa actual" : ""}`}>
                    <View style={[s.stageBar, { backgroundColor: on ? colors.selva : done ? colors.lima : colors.sand }]} />
                    <Txt w={on ? "extrabold" : "bold"} size={14} color={on ? colors.selva : done ? colors.text : colors.textMuted}>{st.label}</Txt>
                    <Txt size={11} color={colors.textMuted}>{st.when}</Txt>
                  </View>
                );
              })}
            </View>
          </Rise>

          {reproNow ? (
            <Rise index={2} style={s.stageCard}>
              <View style={s.sectionHead}>
                <Txt w="extrabold" size={16}>Reproducción</Txt>
                <View style={s.status}><Txt w="bold" size={12} color={colors.selva}>{REPRO_LABEL[reproNow.state]}</Txt></View>
              </View>
              <View style={{ gap: 8 }}>
                <ReproRow k="Partos" v={lastBirth ? `${births} · último ${shortDate(lastBirth.date, today)}` : births ? `${births} · antes de registrarla` : "Ninguno todavía"} />
                {reproNow.lastService ? <ReproRow k="Último servicio" v={shortDate(reproNow.lastService, today)} /> : null}
                {reproNow.state === "servida" && reproNow.checkOn ? <ReproRow k="Palpar" v={shortDate(reproNow.checkOn, today)} /> : null}
                {reproNow.state === "prenada" && reproNow.expectedCalving ? <ReproRow k="Parto esperado" v={shortDate(reproNow.expectedCalving, today)} strong /> : null}
                {reproNow.state === "prenada" && reproNow.dryOffOn && !reproNow.dried ? <ReproRow k="Secar desde" v={shortDate(reproNow.dryOffOn, today)} /> : null}
              </View>
              {editable ? (
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Tap accessibilityRole="button" accessibilityLabel="Registrar parto" onPress={() => router.push({ pathname: "/evento/nuevo", params: { farmId: a.farmId, animalId: a.id, kind: "parto" } })} style={[s.smallBtn, { backgroundColor: colors.selva }]}>
                    <Txt w="bold" size={14} color={colors.onDark}>+ Parto</Txt>
                  </Tap>
                  <Tap accessibilityRole="button" accessibilityLabel="Servicio, palpación o secado" onPress={() => router.push("/reproduccion")} style={[s.smallBtn, { backgroundColor: colors.limaSoft, flex: 1.6 }]}>
                    <Txt w="bold" size={14} color={colors.selva}>Servicio o palpación</Txt>
                  </Tap>
                </View>
              ) : null}
            </Rise>
          ) : null}

          <Rise index={2} style={s.family}>
            <Txt w="semibold" size={12} color={colors.hoja} style={{ letterSpacing: 2.4, marginTop: 10, marginBottom: 2 }}>FAMILIA Y ORIGEN</Txt>
            {family.map((r, i) => {
              const body = (
                <View style={[s.famRow, i < family.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.divider }]}>
                  <Txt size={14} color={colors.textMuted}>{r.k}</Txt>
                  <Txt w="bold" size={14} color={r.href ? colors.link : colors.text} style={{ flexShrink: 1, textAlign: "right" }}>{r.v}</Txt>
                </View>
              );
              return r.href ? (
                <Tap key={r.k} accessibilityRole="link" accessibilityLabel={`${r.k}: ${r.v}`} onPress={() => router.push({ pathname: "/animal/[id]", params: { id: r.href! } })}>{body}</Tap>
              ) : <View key={r.k}>{body}</View>;
            })}
          </Rise>

          <Rise index={3} style={{ gap: 8 }}>
            <View style={s.sectionHead}>
              <Txt w="extrabold" size={20}>Cómo ha crecido</Txt>
              <Txt size={12} color={colors.textMuted}>{photos.length ? `${photos.length} ${photos.length === 1 ? "foto" : "fotos"}` : "Una foto por año"}</Txt>
            </View>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {years.map((y) => {
                const p = photos.find((x) => x.createdAt.startsWith(String(y)));
                const future = y > thisYear;
                const now = y === thisYear;
                const lbl = future ? "Próximo" : y === born ? (a.origin === "nacido" ? "Nació" : "Llegó") : now ? "Hoy" : p ? "" : "Sin foto";
                const canAdd = !future && !p && editable && y >= born;
                return (
                  <View key={y} style={{ flex: 1 }}>
                    <Tap accessibilityRole={p || canAdd ? "button" : "image"} accessibilityLabel={p ? `Foto de ${y}` : canAdd ? `Agregar foto de ${y}` : `Sin foto de ${y}`}
                      onPress={p ? () => setViewing(p) : canAdd ? () => takePhoto(y) : undefined} style={[s.year, p ? s.yearOn : s.yearOff, p && now ? { borderWidth: 3, borderColor: colors.lima } : null]}>
                      {p ? <Image source={{ uri: p.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
                      {p ? <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(27,94,32,0.35)" }]} /> : null}
                      {canAdd ? <Icon name="plus" color={colors.tierra} size={18} width={2.4} /> : null}
                      <Txt w="bold" size={10} color={p ? colors.onDark : colors.tierra}>{lbl}</Txt>
                      <Txt w="extrabold" size={13} color={p ? colors.onDark : colors.tierra}>{y}</Txt>
                    </Tap>
                  </View>
                );
              })}
            </View>
            {photos.length ? (
              <View style={s.gallery}>
                {photos.map((p) => (
                  <Tap key={p.id} accessibilityRole="button" accessibilityLabel={`Foto: ${p.note ?? shortDate(p.createdAt.slice(0, 10))}`} onPress={() => setViewing(p)} style={{ gap: 6, width: tileW }}>
                    <Image source={{ uri: p.uri }} style={[s.tile, { width: tileW }]} resizeMode="cover" />
                    <View>
                      <Txt w="extrabold" size={13} numberOfLines={1}>{p.note ?? "Foto"}</Txt>
                      <Txt size={12} color={colors.textMuted}>{shortDate(p.createdAt.slice(0, 10), today)}</Txt>
                    </View>
                  </Tap>
                ))}
              </View>
            ) : null}
            {editable ? <DashedButton label="Agregar foto" onPress={() => takePhoto()} /> : null}
          </Rise>

          {papers.length || editable ? (
            <Rise index={3} style={{ gap: 8 }}>
              <View style={s.sectionHead}>
                <Txt w="extrabold" size={20}>Documentos</Txt>
                <Txt size={12} color={colors.textMuted}>{papers.length ? `${papers.length} ${papers.length === 1 ? "documento" : "documentos"}` : "Certificado de pureza, registro…"}</Txt>
              </View>
              {trashed ? <Banner icon="trash" tone="ok" title="Se fue a la Papelera" text={`Se puede restaurar durante ${TRASH_DAYS} días desde Fotos → Papelera.`} /> : null}
              {papers.map((p) => (
                // The trash button sits beside the opening one, not inside: a browser doesn't allow a button in a button.
                <View key={p.id} style={s.docs}>
                  <Tap accessibilityRole="button" accessibilityLabel={`Abrir ${animalDocLabel(p.doc)}`}
                    onPress={() => (isPdf(p.uri) ? openReceipt(p.uri) : setViewing(p))} style={s.docsOpen}>
                  {isPdf(p.uri) ? (
                    <View style={s.docsIcon}><Icon name="report" color={colors.selva} size={20} /></View>
                  ) : (
                    <Image source={{ uri: p.uri }} style={s.docThumb} accessibilityIgnoresInvertColors />
                  )}
                  <View style={{ flex: 1, gap: 2 }}>
                    <Txt w="bold" size={15}>{animalDocLabel(p.doc)}</Txt>
                    <Txt size={12} color={colors.textMuted} numberOfLines={1}>{[isPdf(p.uri) ? "PDF" : "Foto", p.note].filter(Boolean).join(" · ")}</Txt>
                  </View>
                  {editable && isPdf(p.uri) ? null : <Icon name="chevron" color={colors.textMuted} size={18} />}
                  </Tap>
                  {editable && isPdf(p.uri) ? (
                    <Tap accessibilityRole="button" accessibilityLabel={`Enviar ${animalDocLabel(p.doc)} a la papelera`} onPress={() => trash(p.id)} hitSlop={8}>
                      <Icon name="trash" color={colors.textMuted} size={18} />
                    </Tap>
                  ) : null}
                </View>
              ))}
              {editable ? <DashedButton label="Agregar certificado o documento" onPress={() => setAddingDoc({ doc: "pureza", note: "" })} /> : null}
            </Rise>
          ) : null}

          <Rise index={4} style={{ gap: 10 }}>
            <View style={s.sectionHead}>
              <Txt w="extrabold" size={20}>Trazabilidad</Txt>
              <View style={{ flexDirection: "row", gap: 10 }}>
                <Legend color={colors.link} label="En la nube" />
                <Legend color={colors.hint} label="Solo en el celular" />
              </View>
            </View>
            <SegTabs<Tab> tabs={tabs} value={tab} onChange={setTab} />
            {fixed ? <Banner icon="check" tone="ok" title={fixed} /> : null}
            {tab === "hijos" ? (
              children.length ? (
                <Timeline>
                  {children.map((c) => (
                    <Tap key={c.id} accessibilityRole="link" accessibilityLabel={animalLabel(c)} onPress={() => router.push({ pathname: "/animal/[id]", params: { id: c.id } })}>
                      <TimeRow ring={colors.rosa} title={`${animalLabel(c)}${c.name && c.tagVisual ? ` · #${c.tagVisual}` : ""}`} detail={c.sex === "hembra" ? "Hembra" : "Macho"} date={shortDate(c.birthDate, today)} />
                    </Tap>
                  ))}
                </Timeline>
              ) : <Empty title="Sin hijos registrados" text="Las crías que se registren con este padre aparecen aquí." />
            ) : rows.length ? (
              <Timeline>
                {rows.map((e) => <EventItem key={e.id} e={e} products={products} today={today} synced={cloud && !pending.has(e.id)} photo={eventPhotos.has(e.id)} by={authors.of(e.createdBy)}
                  onPress={canFix && FIXABLE.includes(e.type) ? () => { setFixed(undefined); setFixing(e); } : undefined} />)}
                {canFix && rows.some((e) => FIXABLE.includes(e.type)) ? <Txt size={12} color={colors.textMuted} style={{ textAlign: "center" }}>Toca un registro para corregirlo o borrarlo</Txt> : null}
              </Timeline>
            ) : (
              <Empty title="Sin registros todavía" text={tab === "todo" ? "Las vacunas, pesajes y partos que anotes aparecen aquí." : "Nada de este tipo por ahora."} />
            )}
            <Tap accessibilityRole="link" accessibilityLabel={`Ver fotos documentales, ${evidence.length}`} onPress={() => router.push({ pathname: "/fotos", params: { animalId: a.id, farmId: a.farmId } })} style={s.docs}>
              <View style={s.docsIcon}><Icon name="camera" color={colors.selva} size={20} /></View>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt w="bold" size={15}>Fotos documentales</Txt>
                <Txt size={12} color={colors.textMuted}>{evidence.length ? `${evidence.length} ${evidence.length === 1 ? "foto" : "fotos"} con su registro, fecha y detalle` : "La evidencia de cada registro, con fecha y detalle"}</Txt>
              </View>
              <Icon name="chevron" color={colors.textMuted} size={18} />
            </Tap>
          </Rise>

          {editable ? (
            <Tap accessibilityRole="button" accessibilityLabel={`Dar de baja a ${label}`} onPress={() => router.push({ pathname: "/animal/baja", params: { id: a.id } })} style={s.exit}>
              <Txt w="bold" size={14} color={colors.danger}>{`Dar de baja a ${label} (murió, se vendió…)`}</Txt>
            </Tap>
          ) : null}
        </View>
      </ScrollView>

      {editable ? (
        <BottomBar>
          <BarGhost icon="scale" accessibilityLabel="Registrar pesaje" onPress={() => router.push({ pathname: "/evento/nuevo", params: { farmId: a.farmId, animalId: a.id, kind: "pesaje" } })} />
          {female ? <BarGhost icon="drop" accessibilityLabel="Leche de esta vaca" onPress={openMilk} /> : null}
          <BarMain label="+ Registrar evento" accessibilityLabel="Registrar evento" onPress={() => router.push({ pathname: "/evento/nuevo", params: { farmId: a.farmId, animalId: a.id } })} />
        </BottomBar>
      ) : null}

      <EventFixSheet event={fixing} products={products} onClose={() => setFixing(undefined)} onSaved={(m) => { setFixing(undefined); setFixed(m); reload(); }} />
      <QrModal open={qr} onClose={() => setQr(false)} animal={a} farmName={farm?.name} />
      <ShareSheet open={sharing} onClose={() => setSharing(false)} title={`Compartir a ${label}${a.name && a.tagVisual ? ` #${a.tagVisual}` : ""}`} docs={papers.length} onPdf={sharePdfFicha} onLink={canManageTeam(roleOf(a.farmId)) ? createLink : undefined} onRevoke={canManageTeam(roleOf(a.farmId)) ? revokeLinks : undefined}
        onTransfer={editable && canManageTeam(roleOf(a.farmId)) ? transferTo : undefined}
        onMoveFarm={editable && farms.some((f) => f.id !== a.farmId && f.isDemo === farm?.isDemo) ? () => { setSharing(false); router.push({ pathname: "/animal/baja", params: { id: a.id } }); } : undefined} />
      <Sheet open={!!adding} onClose={() => setAdding(undefined)} title="Agregar foto">
        {adding ? (
          <View style={{ gap: 12 }}>
            <Txt w="semibold" size={14} color={colors.textMuted}>¿De qué año es la foto?</Txt>
            <View style={s.tags}>
              {Array.from({ length: Math.max(1, thisYear - born + 1) }, (_, i) => thisYear - i).map((y) => (
                <Chip key={y} label={String(y)} active={adding.year === y} onPress={() => setAdding({ ...adding, year: y })} />
              ))}
            </View>
            <Field label="Nota (opcional)" value={adding.note} onChangeText={(t) => setAdding({ ...adding, note: t })} placeholder="Ej: Después del destete" />
            <Button icon="camera" label="Tomar con la cámara" onPress={() => savePhoto("camera")} />
            <Button kind="soft" icon="image" label="Elegir de la galería" onPress={() => savePhoto("library")} />
            <Txt size={12} color={colors.textMuted} style={{ textAlign: "center" }}>La foto se guarda en este celular.</Txt>
          </View>
        ) : null}
      </Sheet>
      <Sheet open={!!addingDoc} onClose={() => setAddingDoc(undefined)} title="Agregar documento">
        {addingDoc ? (
          <View style={{ gap: 12 }}>
            <Txt w="semibold" size={14} color={colors.textMuted}>¿Qué documento es?</Txt>
            <View style={s.tags}>
              {(Object.keys(ANIMAL_DOCS) as AnimalDoc[]).map((d) => (
                <Chip key={d} label={ANIMAL_DOCS[d]} active={addingDoc.doc === d} onPress={() => setAddingDoc({ ...addingDoc, doc: d, error: undefined })} />
              ))}
            </View>
            <Field label="Nota (opcional)" value={addingDoc.note} onChangeText={(t) => setAddingDoc({ ...addingDoc, note: t })} placeholder="Ej: Asociación Cebú, registro 12345" />
            <Button icon="camera" label="Tomarle foto al papel" onPress={() => saveDoc("camera")} />
            <Button kind="soft" icon="image" label="Elegir de la galería" onPress={() => saveDoc("library")} />
            <Button kind="soft" icon="report" label="Subir un PDF" onPress={() => saveDoc("pdf")} />
            {addingDoc.error ? <Txt size={13} color={colors.danger}>{addingDoc.error}</Txt> : null}
            <Txt size={12} color={colors.textMuted} style={{ textAlign: "center" }}>Se respalda en la nube con las fotos y va adjunto cuando compartes la ficha en PDF. En el enlace solo sale el nombre.</Txt>
          </View>
        ) : null}
      </Sheet>
      <Sheet open={!!viewing} onClose={() => setViewing(undefined)} title={viewing?.doc ? animalDocLabel(viewing.doc) : viewing?.note ?? `Foto de ${label}`}>
        {viewing ? (
          <View style={{ gap: 12 }}>
            <ZoomImage uri={viewing.uri} style={s.big} caption={viewing.doc ? animalDocLabel(viewing.doc) : viewing.note ?? `Foto de ${label}`} />
            {viewing.doc ? (viewing.note ? <Txt size={13} color={colors.textMuted}>{viewing.note}</Txt> : null)
              : <Txt size={13} color={colors.textMuted}>{`Tomada el ${shortDate(viewing.createdAt.slice(0, 10))}`}</Txt>}
            {editable ? (
              <Tap accessibilityRole="button" accessibilityLabel="Enviar a la papelera" onPress={() => trash(viewing.id)} style={s.del}>
                <Icon name="trash" color={colors.danger} size={18} />
                <Txt w="bold" size={15} color={colors.danger}>Enviar a la papelera</Txt>
              </Tap>
            ) : null}
            {editable ? <Txt size={12} color={colors.textMuted} style={{ textAlign: "center" }}>{`Deja de verse en todos los celulares de la finca y se puede restaurar durante ${TRASH_DAYS} días.`}</Txt> : null}
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}

function ReproRow({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
      <Txt size={14} color={colors.textMuted}>{k}</Txt>
      <Txt w={strong ? "extrabold" : "bold"} size={14} color={strong ? colors.selva : colors.text} style={{ flexShrink: 1, textAlign: "right" }}>{v}</Txt>
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
      <Txt w="semibold" size={11} color={colors.textMuted}>{label}</Txt>
    </View>
  );
}

/** Dotted pasto line behind the timeline rings. */
function Timeline({ children }: { children: ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <View pointerEvents="none" style={s.timeLine} />
      {children}
    </View>
  );
}

function TimeRow({ ring, title, detail, date, synced, photo }: { ring: string; title: string; detail?: string; date: string; synced?: boolean; photo?: boolean }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
      <View style={[s.ring, { borderColor: ring }]} />
      <View style={s.timeCard}>
        <View style={{ flex: 1 }}>
          <Txt w="bold" size={15}>{title}</Txt>
          {detail ? <Txt size={13} color={colors.textMuted}>{detail}</Txt> : null}
        </View>
        {photo ? <View accessibilityLabel="Tiene foto"><Icon name="camera" color={colors.link} size={16} /></View> : null}
        <Txt w="bold" size={12} color={colors.textMuted}>{date}</Txt>
        {synced !== undefined ? (
          <View accessibilityLabel={synced ? "Guardado en la nube" : "Guardado solo en el celular"} style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: synced ? colors.link : colors.hint }} />
        ) : null}
      </View>
    </View>
  );
}

function detailOf(e: AnimalEvent, products: Product[]): string {
  const product = appliedProduct(e, products);
  return e.type === "pesaje" ? (e.weightMethod ? METHOD[e.weightMethod] : "") :
    e.type === "parto" ? (e.calfId ? "Cría registrada en la finca" : "Parto registrado") :
    e.type === "servicio" ? (e.notes ?? "").replace(/^monta: /, "Monta con ").replace(/^ia: /, "Inseminación · ") :
    e.type === "diagnostico" ? (e.notes === "preñada" ? "Preñada" : "Vacía") :
    e.type === "traslado" ? `Pasó a ${e.notes ?? "otro lote"}` :
    e.type === "reporte_ica" ? `${(e.notes ?? "").charAt(0).toUpperCase()}${(e.notes ?? "").slice(1)} reportado al ICA` :
    [e.type === "tratamiento" ? symptomLabel(e.symptom) : undefined, product?.name, e.dose].filter(Boolean).join(" · ") || e.notes || "";
}

function EventItem({ e, products, today, synced, photo, by, onPress }: { e: AnimalEvent; products: Product[]; today: string; synced: boolean; photo?: boolean; by?: string; onPress?: () => void }) {
  const product = appliedProduct(e, products);
  const title =
    e.type === "pesaje" ? `${e.weightMethod === "foto" || e.weightMethod === "cinta" ? "≈ " : ""}${num(e.weightKg ?? 0)} kg` :
    e.type === "vacuna" && product ? `Vacuna ${product.name}` :
    EVENT_LABEL[e.type];
  const what = e.type === "vacuna" && product ? (e.dose ?? "") : detailOf(e, products);
  const detail = [what, by && (by === "Tú" ? "Lo anotaste tú" : `Anotó ${by}`)].filter(Boolean).join(" · ");
  const row = <TimeRow ring={e.type === "pesaje" && e.weightMethod === "foto" ? colors.warn : RING[e.type]} title={title} detail={detail || undefined} date={shortDate(e.date, today)} synced={synced} photo={photo} />;
  return onPress ? <Tap accessibilityRole="button" accessibilityLabel={`${title}, ${shortDate(e.date, today)}. Toca para corregir`} onPress={onPress}>{row}</Tap> : row;
}

const s = StyleSheet.create({
  hero: { backgroundColor: colors.selva, overflow: "hidden", marginBottom: 0 },
  heroRing: { width: 72, height: 72, borderRadius: 36, backgroundColor: "rgba(174,213,129,0.18)", borderWidth: 2, borderStyle: "dashed", borderColor: colors.lima, alignItems: "center", justifyContent: "center" },
  heroTop: { position: "absolute", left: 16, right: 16, flexDirection: "row", justifyContent: "space-between" },
  glass: { width: 46, height: 46, borderRadius: 23, backgroundColor: "rgba(0,0,0,0.25)", alignItems: "center", justifyContent: "center" },
  edit: { height: 46, paddingHorizontal: 16, borderRadius: 23, backgroundColor: colors.lima, flexDirection: "row", alignItems: "center", gap: 6 },
  status: { backgroundColor: colors.limaSoft, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  facts: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  fact: { width: "31.8%", flexGrow: 1, backgroundColor: colors.card, borderRadius: radius.md, paddingVertical: 12, paddingHorizontal: 10, gap: 2, ...shadow },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tag: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 11, paddingVertical: 5, borderRadius: 999, backgroundColor: colors.limaSoft },
  tagAdd: { minHeight: 30, paddingHorizontal: 11, borderRadius: 999, borderWidth: 1.5, borderStyle: "dashed", borderColor: colors.ring, justifyContent: "center" },
  docs: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 4, padding: 12, borderRadius: radius.md, backgroundColor: colors.card, ...shadow },
  docsOpen: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
  docThumb: { width: 42, height: 42, borderRadius: 10, backgroundColor: colors.sand },
  docsIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.limaSoft, alignItems: "center", justifyContent: "center" },
  stageCard: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, gap: 12, ...shadow },
  stages: { flexDirection: "row", gap: 8 },
  stageBar: { height: 6, borderRadius: 3 },
  smallBtn: { flex: 1, minHeight: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", paddingHorizontal: 10 },
  family: { backgroundColor: colors.card, borderRadius: radius.lg, paddingVertical: 6, paddingHorizontal: 16, ...shadow },
  famRow: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 11, minHeight: 44, alignItems: "center" },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  year: { height: 84, borderRadius: 16, alignItems: "center", justifyContent: "flex-end", gap: 1, paddingBottom: 8, overflow: "hidden" },
  yearOn: { backgroundColor: colors.selva },
  yearOff: { borderWidth: 1.5, borderColor: colors.stone, justifyContent: "flex-end" },
  gallery: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 4 },
  tile: { height: 150, borderRadius: radius.md, backgroundColor: colors.sand },
  timeLine: { position: "absolute", left: 9, top: 14, bottom: 14, width: 0, borderLeftWidth: 2, borderStyle: "dashed", borderColor: colors.pasto },
  ring: { width: 20, height: 20, borderRadius: 10, borderWidth: 5, backgroundColor: colors.card, zIndex: 1 },
  timeCard: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, paddingHorizontal: 14, backgroundColor: colors.card, borderRadius: radius.md, ...shadow },
  exit: { alignSelf: "center", minHeight: 44, justifyContent: "center", paddingHorizontal: 8 },
  big: { width: "100%", height: 320, borderRadius: radius.md, backgroundColor: colors.sand },
  del: { height: 52, borderRadius: 26, borderWidth: 1.5, borderColor: colors.dangerSoft, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
});
