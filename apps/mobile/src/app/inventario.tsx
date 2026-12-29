import { useState } from "react";
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from "react-native";
import { useSQLiteContext } from "expo-sqlite";
import { useRouter } from "expo-router";
import { colors, daysBetween, EXPIRY_WARN_DAYS, inPacks, money, num, PACKS, packPlural, plural, shadow, shortDate, todayDay, type Product, type ProductKind, radius } from "@trazagro/shared";
import { adjustStock, listProducts, saveProduct } from "../db/repo";
import { productPhotos, setProductPhoto } from "../db/photos";
import { pickPhoto } from "../ui/animales/photo";
import { useFarm, useFarmId } from "../lib/farm";
import { useDbQuery } from "../lib/useDb";
import { DateField, splitDay, toDay, type DayParts } from "../ui/DateField";
import { Icon, type IconName } from "../ui/Icon";
import { Banner, Button, Chip, Empty, GreenHeader, Sheet, Txt } from "../ui/kit";
import { Rise, Tap } from "../ui/motion";
import { FField, HeaderAction, Segmented, StateChip } from "../ui/finca/parts";
import { ZoomImage } from "../ui/ZoomImage";
import { OfferNudge } from "../ui/OfferNudge";

const KIND: Record<ProductKind, { label: string; icon: IconName }> = {
  vacuna: { label: "Vacunas", icon: "syringe" },
  medicina: { label: "Medicinas", icon: "drop" },
  insumo: { label: "Insumos", icon: "box" },
  herramienta: { label: "Herramientas", icon: "gear" },
};

const decimal = (t: string) => Number(t.replace(",", ".")) || 0;
/** Units that only come whole (dosis, frascos, bultos…): no 11,4 of them. Liquids and weights (ml, L, kg, g) allow decimals. */
const wholeUnit = (unit: string) => !/^(ml|cc|l|lt|litros?|kg|kilos?|g|gr|gramos?|lb|libras?|m|metros?)$/i.test(unit.trim());
const wholeError = (unit: string, n: number) => (wholeUnit(unit) && n > 0 && !Number.isInteger(n) ? `En ${unit} solo van números enteros (sin coma).` : undefined);

/**
 * Inventario.dc: category tabs in the header, expiry notice and one card per product. Every product has the same
 * three actions: Pedir (opens the Tienda with it in the order), Agregar (bought, arrived, given…) and Descartar
 * (damaged, expired, sold, lent…). Tapping the card edits it.
 */
export default function InventarioScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const farmId = useFarmId();
  const canEdit = useFarm().can("products");
  const today = todayDay();
  const [tab, setTab] = useState<ProductKind>();
  const [editing, setEditing] = useState<Partial<Product>>();
  const [buying, setBuying] = useState<Product>();
  const [discarding, setDiscarding] = useState<Product>();
  const { data: bundle, reload } = useDbQuery(async (d) => ({ products: await listProducts(d, farmId), photos: await productPhotos(d, farmId) }), [farmId]);
  const data = bundle?.products;
  const photos = bundle?.photos ?? new Map<string, string>();
  const all = data ?? [];
  // Opens on the first category that has something, like the mockup opens on "Vacunas".
  const kind: ProductKind = tab ?? (Object.keys(KIND) as ProductKind[]).find((k) => all.some((p) => p.kind === k)) ?? "vacuna";
  const products = all.filter((p) => p.kind === kind);
  const isLow = (p: Product) => p.stock <= 0 || (!!p.expiresOn && p.expiresOn < today);
  const fewLeft = (p: Product) => !!p.minStock && p.stock > 0 && p.stock <= p.minStock;
  const low = all.filter(isLow).length;
  const toRestock = all.filter((p) => isLow(p) || fewLeft(p)).length;
  const expiring = all.filter((p) => p.expiresOn && p.expiresOn >= today && daysBetween(today, p.expiresOn) <= EXPIRY_WARN_DAYS && p.stock > 0);

  const status = (p: Product) =>
    p.expiresOn && p.expiresOn < today ? { text: "Vencido", bg: colors.dangerSoft, fg: colors.urgentText }
    : p.stock <= 0 ? { text: "Agotado", bg: colors.dangerSoft, fg: colors.urgentText }
    : fewLeft(p) ? { text: `Quedan pocas · mínimo ${num(p.minStock!)}`, bg: colors.warnSoft, fg: colors.amberText }
    : p.expiresOn && daysBetween(today, p.expiresOn) <= EXPIRY_WARN_DAYS ? { text: `Vence ${shortDate(p.expiresOn, today)}`, bg: colors.warnSoft, fg: colors.amberText }
    : { text: "Disponible", bg: colors.greenSoft, fg: colors.selva };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <GreenHeader back waveHeight={40} title="Inventario de la finca"
          kicker={data ? (low ? plural(low, "producto agotado o vencido", "productos agotados o vencidos") : plural(all.length, "producto", "productos")).toUpperCase() : "CARGANDO…"}
          right={canEdit ? <HeaderAction lime icon="plus" label="Nuevo" onPress={() => setEditing({ kind })} /> : undefined}>
          <Segmented style={{ marginTop: 10 }} fontSize={12} value={kind} onChange={setTab}
            options={(Object.keys(KIND) as ProductKind[]).map((k) => ({ id: k, label: KIND[k].label }))} />
        </GreenHeader>

        <View style={s.main}>
          <OfferNudge offer="of-reponer"
            fact={toRestock ? `${plural(toRestock, "producto está agotado, vencido o en el mínimo", "productos están agotados, vencidos o en el mínimo")}` : undefined} />
          {expiring.length ? (
            <Rise index={0}>
              <Tap accessibilityRole="link" onPress={() => router.push("/alertas")} style={s.expiring}>
                <Icon name="retiro" color={colors.warn} size={22} />
                <View style={{ flex: 1, gap: 1 }}>
                  <Txt w="extrabold" size={14} color={colors.signalText}>{`${plural(expiring.length, "producto vence", "productos vencen")} en menos de ${EXPIRY_WARN_DAYS} días`}</Txt>
                  <Txt size={12} color={colors.signalText} numberOfLines={2}>{expiring.slice(0, 3).map((p) => `${p.name} (${shortDate(p.expiresOn!, today)})`).join(" · ")}</Txt>
                </View>
              </Tap>
            </Rise>
          ) : null}
          <Rise index={1}>
            <View style={s.auto}>
              <Icon name="check" color={colors.selva} size={18} />
              <Txt size={13} color={colors.selva} style={{ flex: 1, lineHeight: 18 }}>Lo que aplicas a un animal se <Txt w="bold" size={13} color={colors.selva}>descuenta solo</Txt> del inventario.</Txt>
            </View>
          </Rise>
          {data && !products.length ? <Empty title="La bodega está vacía" text="Anota tus vacunas, medicinas e insumos y te avisamos cuándo comprar o qué se vence." action={canEdit ? { label: "Agregar insumo", onPress: () => setEditing({ kind }) } : undefined} /> : null}
          {products.map((p, i) => {
            const st = status(p);
            const bad = isLow(p);
            return (
              <Rise key={p.id} index={i + 2}>
                <View style={s.card}>
                  <Tap accessibilityRole={canEdit ? "button" : "text"} accessibilityLabel={`${p.name}, ${num(p.stock)} ${p.unit}${canEdit ? ". Toca para editar" : ""}`} disabled={!canEdit}
                    onPress={() => setEditing(p)} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                    {photos.get(p.id) ? (
                      <ZoomImage uri={photos.get(p.id)!} style={s.thumb} caption={p.name} />
                    ) : (
                      <View style={[s.icon, { backgroundColor: bad ? colors.dangerSoft : colors.tierraSoft }]}><Icon name={KIND[p.kind].icon} color={bad ? colors.danger : colors.tierraDeep} size={20} /></View>
                    )}
                    <View style={{ flex: 1, gap: 2 }}>
                      <Txt w="extrabold" size={15}>{p.name}</Txt>
                      {inPacks(p.stock, p.packSize, p.packName) ? (
                        <Txt w="semibold" size={12} color={colors.selva}>{`Quedan ${inPacks(p.stock, p.packSize, p.packName)} · ${p.packName ?? "frasco"} de ${num(p.packSize!)} ${p.unit}`}</Txt>
                      ) : null}
                      <Txt size={12} color={colors.textMuted}>
                        {[p.withdrawalMilkDays || p.withdrawalMeatDays ? `Días de espera: leche ${p.withdrawalMilkDays} · carne ${p.withdrawalMeatDays}` : p.kind === "vacuna" || p.kind === "medicina" ? "Sin días de espera" : "", p.expiresOn ? `vence ${shortDate(p.expiresOn, today)}` : ""].filter(Boolean).join(" · ") || KIND[p.kind].label}
                      </Txt>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Txt w="extrabold" size={18} color={p.stock <= 0 ? colors.danger : colors.text}>{num(p.stock)}</Txt>
                      <Txt w="bold" size={11} color={colors.textMuted}>{p.unit}</Txt>
                    </View>
                  </Tap>
                  <View style={{ alignSelf: "flex-start" }}><StateChip label={st.text} bg={st.bg} fg={st.fg} radius={8} /></View>
                  {canEdit ? (
                    <View style={s.actions}>
                      <Tap accessibilityRole="button" accessibilityLabel={`Pedir ${p.name} en la Tienda`} onPress={() => router.push({ pathname: "/tienda", params: { pedir: p.id } })} style={[s.act, { backgroundColor: colors.sand }]}>
                        <Icon name="store" color={colors.text} size={16} />
                        <Txt w="bold" size={13}>Pedir</Txt>
                      </Tap>
                      <Tap accessibilityRole="button" accessibilityLabel={`Agregar ${p.name}`} onPress={() => setBuying(p)} style={[s.act, { backgroundColor: colors.selva }]}>
                        <Icon name="plus" color={colors.lima} size={16} width={2.6} />
                        <Txt w="bold" size={13} color={colors.onDark}>Agregar</Txt>
                      </Tap>
                      <Tap accessibilityRole="button" accessibilityLabel={`Descartar ${p.name}`} disabled={p.stock <= 0} onPress={() => setDiscarding(p)} style={[s.act, { backgroundColor: colors.dangerSoft }, p.stock <= 0 && { opacity: 0.45 }]}>
                        <Icon name="minus" color={colors.danger} size={16} width={2.6} />
                        <Txt w="bold" size={13} color={colors.danger}>Descartar</Txt>
                      </Tap>
                    </View>
                  ) : null}
                </View>
              </Rise>
            );
          })}
        </View>
      </ScrollView>

      <Sheet open={!!editing} onClose={() => setEditing(undefined)} title={editing?.id ? "Editar producto" : "Nuevo producto"}>
        {editing ? (
          <ProductForm product={editing} photo={editing.id ? photos.get(editing.id) : undefined} onSave={async (input, stock, price, photo, fixPast) => {
              const id = await saveProduct(db, { ...input, id: editing.id, farmId }, stock, price, today, undefined, fixPast);
              if (photo !== (editing.id ? photos.get(editing.id) : undefined)) await setProductPhoto(db, farmId, id, photo);
              setEditing(undefined);
              setTab(input.kind);
              reload();
            }} />
        ) : null}
      </Sheet>

      <Sheet open={!!buying} onClose={() => setBuying(undefined)} title={`Agregar ${buying?.name ?? ""}`}>
        {buying ? <BuyForm product={buying} onSave={async (qty, price, expires, why) => {
          const { stock: _s, ...rest } = buying;
          await saveProduct(db, { ...rest, expiresOn: expires ?? buying.expiresOn }, qty, price, today, why);
          setBuying(undefined);
          reload();
        }} /> : null}
      </Sheet>

      <Sheet open={!!discarding} onClose={() => setDiscarding(undefined)} title={`Descartar ${discarding?.name ?? ""}`}>
        {discarding ? <DiscardForm product={discarding} onSave={async (qty, price) => {
          await adjustStock(db, discarding, qty, price ? { price, date: today } : undefined);
          setDiscarding(undefined);
          reload();
        }} /> : null}
      </Sheet>
    </KeyboardAvoidingView>
  );
}

type ProductFields = { name: string; kind: ProductKind; unit: string; withdrawalMilkDays: number; withdrawalMeatDays: number; expiresOn?: string; minStock?: number; mlPerDose?: number; packSize?: number; packName?: string };

function ProductForm({ product, photo: initialPhoto, onSave }: { product: Partial<Product>; photo?: string; onSave: (p: ProductFields, stock: number, price: number, photo?: string, fixPast?: boolean) => void }) {
  const [photo, setPhoto] = useState(initialPhoto);
  const [name, setName] = useState(product.name ?? "");
  const [kind, setKind] = useState<ProductKind>(product.kind ?? "medicina");
  const [unit, setUnit] = useState(product.unit ?? (product.kind === "vacuna" ? "dosis" : "ml"));
  const [milk, setMilk] = useState(String(product.withdrawalMilkDays ?? 0));
  const [meat, setMeat] = useState(String(product.withdrawalMeatDays ?? 0));
  const [hasExpiry, setHasExpiry] = useState(!!product.expiresOn);
  const [expires, setExpires] = useState<DayParts>(splitDay(product.expiresOn ?? todayDay()));
  const [stock, setStock] = useState("");
  const [price, setPrice] = useState("");
  const [minStock, setMinStock] = useState(product.minStock ? String(product.minStock).replace(".", ",") : "");
  const [mlPerDose, setMlPerDose] = useState(product.mlPerDose ? String(product.mlPerDose).replace(".", ",") : "");
  const [packName, setPackName] = useState<string | undefined>(product.packSize ? product.packName ?? "frasco" : undefined);
  const [packSize, setPackSize] = useState(product.packSize ? String(product.packSize).replace(".", ",") : "");
  const [error, setError] = useState<string>();
  const [unitTouched, setUnitTouched] = useState(!!product.id);
  // Changing the withdrawal days of a product already used: only from now on, or also what was applied before. When it
  // said 0 it was most likely missing, so the past is fixed too unless the person says otherwise.
  const wasZero = !product.withdrawalMilkDays && !product.withdrawalMeatDays;
  const [fixPast, setFixPast] = useState(wasZero);
  // A new product suggests the usual unit for its type until the person writes one.
  const pickKind = (k: ProductKind) => {
    setError(undefined);
    setKind(k);
    if (!unitTouched) setUnit({ vacuna: "dosis", medicina: "ml", insumo: "bulto", herramienta: "unidad" }[k]);
  };
  const withdrawal = kind === "vacuna" || kind === "medicina";
  // ml per dose only makes sense for a product counted in dosis or in ml.
  const askDose = withdrawal && /^(dosis|ml|cc)$/i.test(unit.trim());

  const daysChanged = !!product.id && withdrawal && (Math.round(decimal(milk)) !== (product.withdrawalMilkDays ?? 0) || Math.round(decimal(meat)) !== (product.withdrawalMeatDays ?? 0));

  function save() {
    if (!name.trim() || !unit.trim()) return setError("Escribe el nombre y la unidad.");
    if (!product.id && wholeError(unit, decimal(stock))) return setError(wholeError(unit, decimal(stock))!);
    if (kind !== "herramienta" && wholeError(unit, decimal(minStock))) return setError(wholeError(unit, decimal(minStock))!);
    const exp = hasExpiry ? toDay(expires) : undefined;
    if (hasExpiry && !exp) return setError("Revisa la fecha de vencimiento.");
    if (packName && !(decimal(packSize) > 0)) return setError(`Escribe cuánto trae cada ${packName}, o quita el envase.`);
    onSave({ name: name.trim(), kind, unit: unit.trim(), withdrawalMilkDays: withdrawal ? Math.round(decimal(milk)) : 0, withdrawalMeatDays: withdrawal ? Math.round(decimal(meat)) : 0, expiresOn: exp, minStock: kind !== "herramienta" ? decimal(minStock) || undefined : undefined, mlPerDose: askDose ? decimal(mlPerDose) || undefined : undefined,
      packSize: packName ? decimal(packSize) || undefined : undefined, packName: packName || undefined },
      product.id ? 0 : decimal(stock), product.id ? 0 : Number(price.replace(/\D/g, "")) || 0, photo, daysChanged && fixPast);
  }

  return (
    <View style={{ gap: 12, paddingBottom: 12 }}>
      <View style={s.photoRow}>
        {photo ? <ZoomImage uri={photo} style={s.photoBig} caption="Foto del producto" /> : (
          <View style={[s.photoBig, s.photoEmpty]}><Icon name="camera" color={colors.textMuted} size={24} /></View>
        )}
        <View style={{ flex: 1, gap: 6 }}>
          <Txt w="bold" size={14}>Foto (opcional)</Txt>
          <Txt size={12} color={colors.textMuted}>Del frasco o la etiqueta, para reconocerlo y ver el lote.</Txt>
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            <Chip label="Cámara" onPress={async () => setPhoto((await pickPhoto("camera")) ?? photo)} />
            <Chip label="Galería" onPress={async () => setPhoto((await pickPhoto("library")) ?? photo)} />
            {photo ? <Chip label="Quitar" onPress={() => setPhoto(undefined)} /> : null}
          </View>
        </View>
      </View>
      <FField label="Nombre" value={name} onChangeText={(t) => { setError(undefined); setName(t); }} placeholder="Ej: Ivermectina 1 %" />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {(Object.keys(KIND) as ProductKind[]).map((k) => <Chip key={k} label={KIND[k].label} active={kind === k} onPress={() => pickKind(k)} />)}
      </View>
      <FField label="Unidad" value={unit} onChangeText={(t) => { setError(undefined); setUnitTouched(true); setUnit(t); }} placeholder="ml, dosis, bulto, kg" />
      {kind === "vacuna" || kind === "medicina" ? (
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}><FField label="Retiro leche (días)" value={milk} onChangeText={setMilk} keyboardType="number-pad" /></View>
          <View style={{ flex: 1 }}><FField label="Retiro carne (días)" value={meat} onChangeText={setMeat} keyboardType="number-pad" /></View>
        </View>
      ) : null}
      {daysChanged ? (
        <View style={{ gap: 6 }}>
          <Txt w="bold" size={14}>¿Desde cuándo valen estos días?</Txt>
          <View style={s.chips}>
            <Chip label="De ahora en adelante" active={!fixPast} onPress={() => setFixPast(false)} />
            <Chip label="También lo ya aplicado" active={fixPast} onPress={() => setFixPast(true)} />
          </View>
          <Txt size={12} color={colors.textMuted}>{fixPast ? "Corrige el retiro de los animales a los que ya se les aplicó: úsalo si el dato estaba mal." : "Los tratamientos anteriores conservan los días que tenían: úsalo si cambió la etiqueta."}</Txt>
        </View>
      ) : null}
      {askDose ? (
        <View style={{ gap: 4 }}>
          <FField label="¿Cuántos ml es 1 dosis? (opcional)" value={mlPerDose} onChangeText={(t) => { setError(undefined); setMlPerDose(t); }} keyboardType="decimal-pad" placeholder="Ej: 2" />
          <Txt size={12} color={colors.textMuted}>Viene en la etiqueta. Con este dato, al registrar puedes escribir la dosis en ml o en dosis y se descuenta exacto.</Txt>
        </View>
      ) : null}
      {kind !== "herramienta" ? (
        <View style={{ gap: 8 }}>
          <Txt w="bold" size={14}>¿Viene en envase? (opcional)</Txt>
          <View style={s.chips}>
            {PACKS.map((k) => <Chip key={k} label={k[0]!.toUpperCase() + k.slice(1)} active={packName === k} onPress={() => { setError(undefined); setPackName(packName === k ? undefined : k); }} />)}
          </View>
          {packName ? (
            <>
              <FField label={`¿Cuánto trae cada ${packName}? (en ${unit || "la unidad"})`} value={packSize} onChangeText={(t) => { setError(undefined); setPackSize(t); }} keyboardType="decimal-pad" placeholder="Ej: 500" />
              <Txt size={12} color={colors.textMuted}>{`Así compras en ${packPlural(packName, 2)} y aplicas en ${unit || "la unidad"} sin hacer la cuenta: la app convierte sola.`}</Txt>
            </>
          ) : null}
        </View>
      ) : null}
      <Chip label={hasExpiry ? "Tiene fecha de vencimiento" : "Agregar fecha de vencimiento"} active={hasExpiry} onPress={() => setHasExpiry(!hasExpiry)} />
      {hasExpiry ? <DateField label="Vence el" value={expires} onChange={(v) => { setError(undefined); setExpires(v); }} /> : null}
      {kind !== "herramienta" ? (
        <View style={{ gap: 4 }}>
          <FField label={`Stock mínimo (opcional, en ${unit || "unidades"})`} value={minStock} onChangeText={setMinStock} keyboardType="decimal-pad" placeholder="Ej: 20" />
          <Txt size={12} color={colors.textMuted}>Te avisamos en Alertas cuando queden esas o menos.</Txt>
        </View>
      ) : null}
      {product.id ? null : (
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}><FField label="Cantidad que tienes" value={stock} onChangeText={setStock} keyboardType="decimal-pad" placeholder="Ej: 100" /></View>
          <View style={{ flex: 1 }}><FField label="Lo que costó (opcional)" value={price.replace(/\D/g, "").replace(/\B(?=(\d{3})+(?!\d))/g, ".")} onChangeText={setPrice} keyboardType="number-pad" placeholder="$" /></View>
        </View>
      )}
      {error ? <Banner icon="note" tone="danger" title={error} /> : null}
      <Button label="Guardar" onPress={save} />
    </View>
  );
}

const ADD_WHY = [
  { id: "compra", label: "La compré", why: "Compra", price: true },
  { id: "pedido", label: "Me llegó un pedido", why: "Pedido recibido", price: true },
  { id: "regalo", label: "Me la regalaron", why: "Regalo", price: false },
  { id: "otro", label: "Otro", why: "Ingreso al inventario", price: false },
] as const;

/** Agregar: why it came in, how much and (optional) what it cost. A price books the expense in Costos. */
function BuyForm({ product, onSave }: { product: Product; onSave: (qty: number, price: number, expires: string | undefined, why: string) => void }) {
  const [qty, setQty] = useState("");
  // With a container size it opens in containers (you buy frascos); the total in the product's unit shows below.
  const [inPack, setInPack] = useState(!!product.packSize);
  const total = toUnit(decimal(qty), inPack, product);
  const [price, setPrice] = useState("");
  const [why, setWhy] = useState<(typeof ADD_WHY)[number]>(ADD_WHY[0]);
  const [expires, setExpires] = useState<DayParts>(splitDay(product.expiresOn ?? todayDay()));
  const amount = why.price ? Number(price.replace(/\D/g, "")) || 0 : 0;
  return (
    <View style={{ gap: 12 }}>
      <Txt w="semibold" size={14} color={colors.textMuted}>¿Por qué entra?</Txt>
      <View style={s.chips}>{ADD_WHY.map((w) => <Chip key={w.id} label={w.label} active={why.id === w.id} onPress={() => setWhy(w)} />)}</View>
      <QtyField product={product} qty={qty} setQty={setQty} inPack={inPack} setInPack={setInPack} placeholder="Ej: 2" />
      {why.price ? <FField label="Lo que pagaste (opcional)" value={price.replace(/\D/g, "").replace(/\B(?=(\d{3})+(?!\d))/g, ".")} onChangeText={setPrice} keyboardType="number-pad" placeholder="$" /> : null}
      {product.expiresOn ? <DateField label="Vencimiento del lote nuevo" value={expires} onChange={setExpires} /> : null}
      {amount ? <Txt size={13} color={colors.textMuted}>Se anota {money(amount)} como gasto en Costos.</Txt> : null}
      <Button label="Sumar al inventario" disabled={!(total > 0) || !!wholeError(product.unit, total)} onPress={() => onSave(total, amount, product.expiresOn ? toDay(expires) : undefined, why.why)} />
    </View>
  );
}

/** An amount written in containers or in the product's own unit, as the product's unit (rounded to 0,01). */
function toUnit(n: number, inPack: boolean, p: Product) {
  return inPack && p.packSize ? Math.round(n * p.packSize * 100) / 100 : n;
}

/** Amount with an «ml | frascos» switch when the product has a container size; shows the conversion below. */
function QtyField({ product, qty, setQty, inPack, setInPack, placeholder }: {
  product: Product; qty: string; setQty: (t: string) => void; inPack: boolean; setInPack: (v: boolean) => void; placeholder: string;
}) {
  const packs = product.packSize ? packPlural(product.packName ?? "frasco", 2) : undefined;
  const n = decimal(qty);
  const total = toUnit(n, inPack, product);
  return (
    <View style={{ gap: 6 }}>
      {packs ? (
        <View style={s.chips}>
          <Chip label={packs[0]!.toUpperCase() + packs.slice(1)} active={inPack} onPress={() => setInPack(true)} />
          <Chip label={product.unit} active={!inPack} onPress={() => setInPack(false)} />
        </View>
      ) : null}
      <FField label={`Cantidad (${inPack && packs ? packs : product.unit})`} value={qty} onChangeText={setQty} keyboardType={inPack || !wholeUnit(product.unit) ? "decimal-pad" : "number-pad"} placeholder={placeholder} />
      {inPack && n > 0 ? <Txt w="semibold" size={13} color={colors.selva}>{`= ${num(total)} ${product.unit} (${packPlural(product.packName ?? "frasco", 1)} de ${num(product.packSize!)} ${product.unit})`}</Txt> : null}
      {wholeError(product.unit, total) ? <Txt size={13} color={colors.danger}>{wholeError(product.unit, total)}</Txt> : null}
    </View>
  );
}

const OUT_WHY = [
  { id: "dano", label: "Se dañó" }, { id: "vencio", label: "Se venció" }, { id: "vendi", label: "La vendí" },
  { id: "preste", label: "La presté" }, { id: "regale", label: "La regalé" }, { id: "otro", label: "Otro" },
] as const;

/** Descartar: why it goes out and how much. "La vendí" can take a price, booked as income in Costos. */
function DiscardForm({ product, onSave }: { product: Product; onSave: (qty: number, price?: number) => void }) {
  const [qty, setQty] = useState("");
  const [why, setWhy] = useState<(typeof OUT_WHY)[number]["id"]>("dano");
  const [price, setPrice] = useState("");
  const [inPack, setInPack] = useState(false);
  const n = toUnit(decimal(qty), inPack, product);
  const amount = why === "vendi" ? Number(price.replace(/\D/g, "")) || 0 : 0;
  return (
    <View style={{ gap: 12 }}>
      <Txt w="semibold" size={14} color={colors.textMuted}>¿Por qué sale?</Txt>
      <View style={s.chips}>{OUT_WHY.map((w) => <Chip key={w.id} label={w.label} active={why === w.id} onPress={() => setWhy(w.id)} />)}</View>
      <QtyField product={product} qty={qty} setQty={setQty} inPack={inPack} setInPack={setInPack} placeholder={`Hay ${num(product.stock)}`} />
      {n > product.stock ? <Txt size={13} color={colors.danger}>{`Solo hay ${num(product.stock)} ${product.unit}.`}</Txt> : null}
      {why === "vendi" ? <FField label="En cuánto la vendiste (opcional)" value={price.replace(/\D/g, "").replace(/\B(?=(\d{3})+(?!\d))/g, ".")} onChangeText={setPrice} keyboardType="number-pad" placeholder="$" /> : null}
      {amount ? <Txt size={13} color={colors.textMuted}>Se anota {money(amount)} como ingreso en Costos.</Txt> : null}
      <Txt size={12} color={colors.textMuted}>Lo que aplicas a un animal se descuenta solo; no hace falta descartarlo.</Txt>
      <Button kind="danger" label="Descartar" disabled={!(n > 0 && n <= product.stock) || !!wholeError(product.unit, n)} onPress={() => onSave(n, amount || undefined)} />
    </View>
  );
}

const s = StyleSheet.create({
  main: { paddingTop: 14, paddingHorizontal: 16, gap: 10 },
  expiring: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: radius.md, backgroundColor: colors.warnSoft },
  auto: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, paddingHorizontal: 14, borderRadius: radius.md, backgroundColor: colors.tint },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, gap: 10, ...shadow },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  actions: { flexDirection: "row", gap: 8 },
  thumb: { width: 44, height: 44, borderRadius: radius.sm, backgroundColor: colors.sand },
  photoRow: { flexDirection: "row", gap: 12, alignItems: "center" },
  photoBig: { width: 84, height: 84, borderRadius: radius.md, backgroundColor: colors.sand },
  photoEmpty: { alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderStyle: "dashed", borderColor: colors.grip },
  act: { flex: 1, minHeight: 42, borderRadius: 21, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingHorizontal: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
