import { useCallback, useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { colors, type Plan, radius } from "@trazagro/shared";
import { api, ApiError, type VetListing } from "../../lib/api";
import { useFarm } from "../../lib/farm";
import { loadSession } from "../../lib/session";
import { openWhatsApp } from "../../lib/support";
import { Icon } from "../Icon";
import { Banner, Button, Chip, Empty, Field, Sheet, Txt } from "../kit";
import { Tap } from "../motion";

/**
 * "Consulta remota": orientation at a distance with the TrazAgro technician / veterinarian (a staff member, by plan).
 * It never prescribes: medicines are formulated by a vet who examines the animal (Ley 576 de 2000). Until the
 * staff schedule exists the request goes by WhatsApp with the farm's data.
 */
export function ConsultaPanel({ plan }: { plan: Plan }) {
  const { farm } = useFarm();
  const included = plan.consults === null ? "Ilimitadas en tu plan" : plan.consults ? `${plan.consults} al mes incluidas en tu plan` : "Se paga por consulta en tu plan";
  return (
    <View style={{ gap: 12 }}>
      <View style={s.card}>
        <View style={s.head}>
          <View style={s.icon}><Icon name="vet" color={colors.selva} size={24} /></View>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt w="extrabold" size={17}>Consulta con el técnico de TrazAgro</Txt>
            <Txt size={13} color={colors.textMuted}>{included}</Txt>
          </View>
        </View>
        <Txt size={14} style={{ lineHeight: 20 }}>
          Cuéntale el caso con fotos o video por WhatsApp. Te orienta, revisa la ficha del animal y te dice si hace falta que vaya un veterinario.
        </Txt>
        <View style={s.note}><Icon name="info" color={colors.amberText} size={16} /><Txt size={12} color={colors.amberText} style={{ flex: 1 }}>A distancia no se recetan medicamentos: eso lo hace un veterinario que examina al animal.</Txt></View>
        <Button icon="chat" label="Pedir consulta por WhatsApp" onPress={() => openWhatsApp(`Hola, quiero una consulta remota de VetConecta. Finca: ${farm?.name ?? ""} (${farm?.municipality ?? ""}). Plan: ${plan.name}. El caso es: `)} />
      </View>
      <Txt size={12} color={colors.textMuted} style={{ textAlign: "center" }}>Atención de lunes a sábado. Si es urgente, usa “Veterinarios cerca”.</Txt>
    </View>
  );
}

const SERVICES = ["Reproducción", "Partos", "Cirugía", "Vacunación", "Nutrición", "Urgencias"];

/** "Veterinarios cerca": verified vets of the farm's municipality first, then the department. Vets register here too. */
export function CercaPanel() {
  const router = useRouter();
  const { farm } = useFarm();
  const [list, setList] = useState<VetListing[]>();
  const [error, setError] = useState<{ text: string; login?: boolean }>();
  const [registering, setRegistering] = useState(false);

  const municipality = farm?.municipality;
  const department = farm?.department;
  const [version, setVersion] = useState(0);
  const load = () => setVersion((v) => v + 1);
  useFocusEffect(useCallback(() => {
    (async () => {
      const session = await loadSession();
      if (!session) return setError({ text: "Inicia sesión para ver los veterinarios de tu zona.", login: true });
      try {
        setError(undefined);
        setList(await api.vets(session.token, municipality, department));
      } catch (e) {
        setError({ text: e instanceof ApiError && e.status === 0 ? "Sin señal: la lista de veterinarios necesita internet." : "No se pudo cargar la lista." });
      }
    })();
    // `version` reloads the list after the vet form is sent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [municipality, department, version]));

  const near = (v: VetListing) => v.municipality.toLowerCase() === (farm?.municipality ?? "").toLowerCase();
  const mine = list?.find((v) => v.mine);
  const others = (list ?? []).filter((v) => !v.mine);

  return (
    <View style={{ gap: 12 }}>
      {error ? (
        <View style={{ gap: 10 }}>
          <Banner icon={error.login ? "lock" : "alert"} tone="warn" title={error.text} />
          {error.login ? <Button label="Iniciar sesión" onPress={() => router.push("/cuenta")} /> : null}
        </View>
      ) : null}
      {list && !others.length ? (
        <Empty title={`Todavía no hay veterinarios en ${farm?.municipality ?? "tu zona"}`} text="Estamos sumando veterinarios verificados en todo el país. Si conoces uno, invítalo a registrarse aquí." />
      ) : null}
      {others.map((v) => (
        <View key={v.id} style={s.card}>
          <View style={s.head}>
            <View style={s.icon}><Icon name="vet" color={colors.selva} size={22} /></View>
            <View style={{ flex: 1, gap: 2 }}>
              <Txt w="extrabold" size={16}>{v.name}</Txt>
              <Txt size={13} color={colors.textMuted}>{`${v.municipality}, ${v.department}${near(v) ? " · en tu municipio" : ""}`}</Txt>
            </View>
            <View style={s.verified}><Icon name="check" color={colors.selva} size={14} width={3} /><Txt w="bold" size={11} color={colors.selva}>Verificado</Txt></View>
          </View>
          {v.services.length ? <View style={s.chips}>{v.services.map((x) => <View key={x} style={s.service}><Txt w="semibold" size={12}>{x}</Txt></View>)}</View> : null}
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Tap accessibilityRole="button" accessibilityLabel={`Llamar a ${v.name}`} onPress={() => Linking.openURL(`tel:${v.phone}`).catch(() => undefined)} style={[s.btn, { backgroundColor: colors.selva }]}>
              <Icon name="phone" color={colors.lima} size={18} />
              <Txt w="bold" size={14} color={colors.onDark}>Llamar</Txt>
            </Tap>
            <Tap accessibilityRole="button" accessibilityLabel={`Escribir a ${v.name} por WhatsApp`}
              onPress={() => Linking.openURL(`https://wa.me/${v.phone.replace(/\D/g, "")}?text=${encodeURIComponent(`Hola ${v.name}, lo contacto por TrazAgro. Necesito atención en la finca ${farm?.name ?? ""} (${farm?.municipality ?? ""}).`)}`).catch(() => undefined)}
              style={[s.btn, { backgroundColor: colors.limaSoft }]}>
              <Icon name="chat" color={colors.selva} size={18} />
              <Txt w="bold" size={14} color={colors.selva}>WhatsApp</Txt>
            </Tap>
          </View>
        </View>
      ))}

      <Tap accessibilityRole="button" accessibilityLabel={mine ? "Actualizar mi registro de veterinario" : "Soy veterinario: registrarme"} onPress={() => setRegistering(true)} style={s.register}>
        <Icon name="vet" color={colors.tierraDeep} size={22} />
        <View style={{ flex: 1, gap: 2 }}>
          <Txt w="extrabold" size={15} color={colors.tierraDeep}>{mine ? (mine.verified ? "Tu registro está verificado" : "Tu registro está en revisión") : "¿Eres veterinario?"}</Txt>
          <Txt size={12} color={colors.tierraDeep}>{mine ? "Toca para actualizar tus datos" : "Regístrate y te encuentran los ganaderos de tu zona"}</Txt>
        </View>
        <Icon name="chevron" color={colors.tierraDeep} size={18} />
      </Tap>

      <Sheet open={registering} onClose={() => setRegistering(false)} title="Registro de veterinario">
        <VetForm mine={mine} onDone={() => { setRegistering(false); load(); }} />
      </Sheet>
    </View>
  );
}

function VetForm({ mine, onDone }: { mine?: VetListing; onDone: () => void }) {
  const { farm } = useFarm();
  const [name, setName] = useState(mine?.name ?? "");
  const [license, setLicense] = useState(mine?.license ?? "");
  const [phone, setPhone] = useState(mine?.phone.replace(/^\+57/, "") ?? "");
  const [municipality, setMunicipality] = useState(mine?.municipality ?? farm?.municipality ?? "");
  const [department, setDepartment] = useState(mine?.department ?? farm?.department ?? "");
  const [services, setServices] = useState<string[]>(mine?.services ?? []);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function save() {
    const s = await loadSession();
    if (!s) return setError("Inicia sesión primero, en Cuenta y respaldo.");
    setBusy(true);
    try {
      await api.registerVet(s.token, { name, license, phone, municipality, department, services });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo registrar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 12 }}>
      <Txt size={13} color={colors.textMuted}>Verificamos tu tarjeta profesional antes de mostrarte a los ganaderos. Después podrás recibir citas y pagos en la app.</Txt>
      <Field label="Nombre completo" value={name} onChangeText={setName} placeholder="Ej: Dra. Ana Pérez" />
      <Field label="Tarjeta profesional" value={license} onChangeText={setLicense} placeholder="Número COMVEZCOL" />
      <Field label="Celular" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="Ej: 310 555 6677" />
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="Municipio" value={municipality} onChangeText={setMunicipality} /></View>
        <View style={{ flex: 1 }}><Field label="Departamento" value={department} onChangeText={setDepartment} /></View>
      </View>
      <Txt w="semibold" size={14} color={colors.textMuted}>Servicios</Txt>
      <View style={s.chips}>
        {SERVICES.map((x) => <Chip key={x} label={x} active={services.includes(x)} onPress={() => setServices(services.includes(x) ? services.filter((y) => y !== x) : [...services, x])} />)}
      </View>
      {error ? <Banner icon="alert" tone="danger" title={error} /> : null}
      <Button label={busy ? "Enviando…" : mine ? "Actualizar registro" : "Registrarme"} disabled={busy || !name.trim() || !license.trim() || !phone.trim() || !municipality.trim()} onPress={save} />
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, gap: 10, shadowColor: colors.selva, shadowOpacity: 0.08, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 2 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  icon: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.limaSoft, alignItems: "center", justifyContent: "center" },
  note: { flexDirection: "row", gap: 8, padding: 10, borderRadius: radius.sm, backgroundColor: colors.warnSoft, alignItems: "flex-start" },
  verified: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: colors.greenSoft },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  service: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: colors.sand },
  btn: { flex: 1, minHeight: 46, borderRadius: 23, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  register: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: radius.md, backgroundColor: colors.tierraSoft },
});
