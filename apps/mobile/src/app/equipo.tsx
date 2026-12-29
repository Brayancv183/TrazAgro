import { useCallback, useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Linking, ScrollView, StyleSheet, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { canManageTeam, colors, normalizePhone, plural, ROLE_DETAIL, ROLE_LABEL, ROLES, type FarmInvite, type Handover, type Member, type Role, radius } from "@trazagro/shared";
import { api, ApiError } from "../lib/api";
import { useFarm } from "../lib/farm";
import { loadSession, type Session } from "../lib/session";
import { effectivePlan, farmPlanToday, getFarmPlan, getPlanState, type AskOwner } from "../lib/plan";
import { askOwnerForPlan } from "../lib/askOwner";
import { forgetFarm, runSync, syncStatus } from "../sync/engine";
import { Icon } from "../ui/Icon";
import { Button, Sheet, Txt } from "../ui/kit";
import { Rise, Tap } from "../ui/motion";
import { PlanSheet } from "../ui/PlanSheet";
import { Avatar, CuentaHeader, DoneMark, GlassTag, HeaderPill, ListRow, PillInput, RadioPill, ROLE_SHORT, RoleChip, SectionKicker, SoftCard, StatusCard } from "../ui/cuenta/parts";

const fmt = (p: string) => { const d = p.replace(/^\+57/, ""); return d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : p; };

/** Opens the guest's WhatsApp with the invitation written: TrazAgro doesn't send an SMS for it. */
const NEED_TEAM = "necesitamos el plan Esencial o uno mayor para agregar personas";
const tellGuest = (phone: string, farm: string, role: Role) => Linking.openURL(`https://wa.me/${(normalizePhone(phone) ?? phone).replace("+", "")}?text=${encodeURIComponent(
  `Hola. Te invité a trabajar en la finca ${farm} en TrazAgro, como ${ROLE_SHORT[role]}. Descarga la app, entra con este mismo número y acepta la invitación en Inicio.`)}`).catch(() => undefined);

/** Usuarios y permisos (Usuarios.dc + SheetInvitar.dc). Invites go by phone: the person enters with that number and sees the farm. */
export default function EquipoScreen() {
  const router = useRouter();
  const db = useSQLiteContext();
  const { farm, role, refresh } = useFarm();
  /** Gratis is for working alone (the server refuses invitations); the owner sees why before trying. */
  const [solo, setSolo] = useState(false);
  const [upsell, setUpsell] = useState(false);
  /** On someone else's farm the plan is the owner's: an administrator can only tell them. */
  const [askOwner, setAskOwner] = useState<AskOwner>();
  const [session, setSession] = useState<Session | null>();
  const [members, setMembers] = useState<Member[]>();
  const [invites, setInvites] = useState<FarmInvite[]>([]);
  const [offer, setOffer] = useState<Handover | null>(null);
  const [passing, setPassing] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [inviting, setInviting] = useState(false);
  const [invited, setInvited] = useState<{ phone: string; role: Role }>();
  const [editing, setEditing] = useState<Member>();
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const [sheetErr, setSheetErr] = useState<string>();
  const manage = canManageTeam(role);

  const load = useCallback(async () => {
    const s = await loadSession();
    setSession(s);
    if (role === "dueno") {
      setAskOwner(undefined);
      setSolo(effectivePlan(await getPlanState(db)).id === "gratis");
    } else if (farm) {
      const fp = await getFarmPlan(db, farm.id);
      setAskOwner({ farm: farm.name, owner: fp?.owner });
      setSolo(!!fp && farmPlanToday(fp).id === "gratis");
    }
    if (!s || !farm || farm.isDemo) return;
    try {
      setMembers(await api.members(s.token, farm.id));
      if (canManageTeam(role)) setInvites(await api.invites(s.token, farm.id));
      if (role === "dueno") setOffer((await api.handover(s.token, farm.id)).handover);
      setError(undefined);
    } catch (e) {
      setError(e instanceof ApiError && e.status === 403 ? "Esta finca todavía no está en la nube. Guárdala en la nube primero desde Cuenta." : e instanceof ApiError ? e.message : "Sin conexión");
    }
  }, [farm, role, db]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  /** Runs a team change; errors stay inside the open sheet, success shows on the page. */
  async function run(fn: () => Promise<unknown>, ok: string, after?: () => void) {
    setSheetErr(undefined);
    try {
      await fn();
      setMsg({ ok: true, text: ok });
      if (after) after(); else { setInviting(false); setEditing(undefined); }
      await load();
    } catch (e) {
      if (e instanceof ApiError && e.status === 402) { setInviting(false); setSolo(true); setUpsell(true); return; }
      setSheetErr(e instanceof ApiError ? e.message : "No se pudo. Revisa tu conexión.");
    }
  }

  /** Leaves someone else's farm. What was written goes up first: it belongs to the farm, not to this phone. */
  async function leave() {
    if (!farm || !session) return;
    setBusy(true);
    try {
      await runSync(db, session.token);
      const { pending } = await syncStatus(db);
      if (pending) return setMsg({ ok: false, text: `Tienes ${plural(pending, "cambio", "cambios")} sin subir. Revísalos en Cuenta antes de salir, para que no se pierdan.` });
      await api.leaveFarm(session.token, farm.id);
      await forgetFarm(db, farm.id);
      await refresh();
      router.replace("/");
    } catch (e) {
      setMsg({ ok: false, text: e instanceof ApiError && e.status ? e.message : "Necesitas señal para salir de la finca. Intenta de nuevo." });
    } finally {
      setBusy(false);
      setLeaving(false);
    }
  }

  const blocked = !farm ? "Primero registra una finca." : farm.isDemo ? "La finca de prueba no se comparte. Registra tu finca para invitar a tu equipo." : session === null ? "Inicia sesión para invitar a tu equipo." : undefined;
  const canInvite = !blocked && manage;
  const openInvite = () => {
    if (solo) return setUpsell(true); setMsg(undefined); setSheetErr(undefined); setInvited(undefined); setInviting(true); };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.crema }} behavior="padding">
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <CuentaHeader kicker={`${members ? `${plural(members.length, "PERSONA", "PERSONAS")} · ` : ""}${farm?.name.toUpperCase() ?? ""}`} title="Usuarios y permisos"
          right={canInvite ? <HeaderPill label="Agregar persona" onPress={openInvite} /> : undefined}>
          <View style={{ flexDirection: "row" }}><GlassTag>{`Tu rol: ${ROLE_LABEL[role]}`}</GlassTag></View>
        </CuentaHeader>

        <View style={{ paddingHorizontal: 16, gap: 12 }}>
          {blocked ? (
            <Rise index={0} style={{ gap: 10 }}>
              <StatusCard icon="users" tone="warn" title={blocked} />
              {session === null && !farm?.isDemo ? <Button label="Iniciar sesión" onPress={() => router.push("/cuenta")} /> : null}
            </Rise>
          ) : null}
          {!blocked && manage && solo ? (
            <Rise index={0} style={{ gap: 10 }}>
              <StatusCard icon="users" tone="warn" title={askOwner
                ? `Esta finca está en el plan Gratis y no puede agregar más personas. El plan lo maneja ${askOwner.owner ?? "el dueño"}.`
                : "El plan Gratis es para trabajar solo. Para agregar al vaquero, al administrador o al veterinario, la finca necesita el plan Esencial o uno mayor."} />
              {askOwner ? <Button label="Avisarle al dueño" icon="chat" onPress={() => askOwnerForPlan(askOwner, NEED_TEAM)} /> : <Button label="Ver planes" onPress={() => setUpsell(true)} />}
            </Rise>
          ) : null}
          {error ? <StatusCard icon="cloudOff" tone="danger" title={error} /> : null}
          {msg ? <StatusCard icon={msg.ok ? "check" : "alert"} tone={msg.ok ? "dark" : "danger"} dark={msg.ok} title={msg.text} action="Cerrar" actionLabel="Cerrar aviso" onAction={() => setMsg(undefined)} /> : null}

          {members?.length ? (
            <View style={{ gap: 8 }} accessibilityLabel="Personas con acceso">
              {members.map((m, i) => {
                const me = m.userId === session?.user.id;
                const editable = manage && m.role !== "dueno" && !me;
                const name = m.fullName ?? fmt(m.phone);
                return (
                  <Rise key={m.userId} index={i + 1}>
                    <Row editable={editable} onPress={() => { setMsg(undefined); setSheetErr(undefined); setEditing(m); }}
                      label={`${m.fullName ?? m.phone}, ${ROLE_LABEL[m.role]}`}>
                      <Avatar name={m.fullName ?? m.phone.slice(-2)} />
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <Txt w="bold" size={15} numberOfLines={1}>{`${name}${me ? " · tú" : ""}`}</Txt>
                        <Txt size={12} color={colors.textMuted}>{m.fullName ? `+57 ${fmt(m.phone)}` : m.role === "dueno" ? "Dueño de la finca" : "Entra con este celular"}</Txt>
                      </View>
                      <RoleChip role={m.role} />
                      {editable ? <Icon name="chevron" color={colors.textMuted} size={18} /> : null}
                    </Row>
                  </Rise>
                );
              })}
            </View>
          ) : null}
          {invites.length ? (
            <View style={{ gap: 8 }}>
              <SectionKicker>INVITACIONES SIN ACEPTAR</SectionKicker>
              {invites.map((v) => (
                <View key={v.id} style={s.person}>
                  <Avatar name={v.fullName ?? v.phone.slice(-2)} pending />
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Txt w="bold" size={15} numberOfLines={1}>{v.fullName ?? fmt(v.phone)}</Txt>
                    <Txt size={12} color={colors.textMuted}>{`${v.fullName ? `+57 ${fmt(v.phone)} · ` : ""}${ROLE_SHORT[v.role]}`}</Txt>
                  </View>
                  <Tap accessibilityRole="button" accessibilityLabel={`Avisarle por WhatsApp a ${v.fullName ?? fmt(v.phone)}`} onPress={() => tellGuest(v.phone, farm?.name ?? "", v.role)} style={s.mini}>
                    <Txt w="bold" size={13} color={colors.link}>Avisarle</Txt>
                  </Tap>
                  <Tap accessibilityRole="button" accessibilityLabel={`Cancelar la invitación de ${v.fullName ?? fmt(v.phone)}`} onPress={() => run(() => api.cancelInvite(session!.token, farm!.id, v.id), "Invitación cancelada")} style={s.mini}>
                    <Txt w="bold" size={13} color={colors.danger}>Cancelar</Txt>
                  </Tap>
                </View>
              ))}
            </View>
          ) : null}
          {members && members.length === 1 && !invites.length ? (
            <Rise index={2}>
              <SoftCard style={{ alignItems: "center", gap: 6 }}>
                <Txt w="bold" size={17}>Solo tú por ahora</Txt>
                <Txt size={14} color={colors.textMuted} style={{ textAlign: "center" }}>Invita al vaquero, al administrador o al veterinario.</Txt>
              </SoftCard>
            </Rise>
          ) : null}

          <Rise index={(members?.length ?? 0) + 2}>
            <SoftCard list style={{ paddingVertical: 6 }}>
              <SectionKicker style={{ marginTop: 10, marginBottom: 4 }}>QUÉ PUEDE HACER CADA ROL</SectionKicker>
              {ROLES.map((r, i) => (
                <ListRow key={r} last={i === ROLES.length - 1} style={{ minHeight: 0, paddingVertical: 9, gap: 10 }}>
                  <RoleChip role={r} width={104} />
                  <Txt size={13} color={colors.textMuted} style={{ flex: 1, lineHeight: 18 }}>{ROLE_DETAIL[r]}</Txt>
                </ListRow>
              ))}
            </SoftCard>
          </Rise>

          {!blocked && members && role === "dueno" ? (
            offer ? (
              <SoftCard style={{ gap: 8 }}>
                <Txt w="extrabold" size={15}>{`Le ofreciste la finca al +57 ${fmt(offer.phone)}`}</Txt>
                <Txt size={13} color={colors.textMuted}>Sigue siendo tuya hasta que la acepte en su Inicio con un código por SMS.</Txt>
                <Button kind="ghost" label="Cancelar el traspaso" onPress={() => run(() => api.cancelHandover(session!.token, farm!.id), "Traspaso cancelado. La finca sigue siendo tuya.")} />
              </SoftCard>
            ) : (
              <Tap accessibilityRole="button" accessibilityLabel="Pasar la finca a otro dueño" onPress={() => { setMsg(undefined); setSheetErr(undefined); setPassing(true); }} style={s.quiet}>
                <Txt w="semibold" size={14} color={colors.danger} style={{ textDecorationLine: "underline" }}>Pasar la finca a otro dueño</Txt>
              </Tap>
            )
          ) : null}
          {!blocked && members && role !== "dueno" ? (
            leaving ? (
              <SoftCard style={{ gap: 10 }}>
                <Txt w="extrabold" size={15}>{`¿Salir de ${farm?.name}?`}</Txt>
                <Txt size={13} color={colors.textMuted}>Dejas de verla en tus celulares. Lo que anotaste se queda en la finca. Para volver, el dueño tiene que invitarte otra vez.</Txt>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <View style={{ flex: 1 }}><Button kind="soft" label="Quedarme" disabled={busy} onPress={() => setLeaving(false)} /></View>
                  <View style={{ flex: 1 }}><Button kind="danger" label={busy ? "Saliendo…" : "Sí, salir"} disabled={busy} onPress={leave} /></View>
                </View>
              </SoftCard>
            ) : (
              <Tap accessibilityRole="button" accessibilityLabel="Salir de esta finca" onPress={() => { setMsg(undefined); setLeaving(true); }} style={s.quiet}>
                <Txt w="semibold" size={14} color={colors.danger} style={{ textDecorationLine: "underline" }}>Salir de esta finca</Txt>
              </Tap>
            )
          ) : null}
        </View>
      </ScrollView>

      <Sheet open={passing} onClose={() => setPassing(false)} title="Pasar la finca a otro dueño">
        {passing && session ? (
          <PassForm farmName={farm?.name ?? ""} myPhone={session.user.phone} error={sheetErr}
            onSave={(phone, code) => run(() => api.offerFarm(session.token, farm!.id, phone, code), "Listo. Avísale para que la acepte en su Inicio de TrazAgro.", () => setPassing(false))} />
        ) : null}
      </Sheet>

      <Sheet open={inviting} onClose={() => setInviting(false)} title={invited ? "" : "Agregar persona"}>
        {invited ? (
          <View accessibilityRole="alert" style={{ alignItems: "center", gap: 10 }}>
            <DoneMark />
            <Txt w="extrabold" size={24}>Invitación lista</Txt>
            <Txt size={14} color={colors.textMuted} style={{ textAlign: "center", lineHeight: 21 }}>
              {`Cuando entre a TrazAgro con el celular +57 ${fmt(normalizePhone(invited.phone) ?? invited.phone)} le sale la invitación en Inicio. Al aceptarla ve ${farm?.name ?? "la finca"} como ${ROLE_SHORT[invited.role]}. TrazAgro no le manda mensaje: avísale tú.`}
            </Txt>
            <Button icon="send" label="Avisarle por WhatsApp" style={{ alignSelf: "stretch", marginTop: 6 }} onPress={() => tellGuest(invited.phone, farm?.name ?? "", invited.role)} />
            <Button kind="ghost" label="Listo" style={{ alignSelf: "stretch" }} onPress={() => setInviting(false)} />
          </View>
        ) : (
          <InviteForm canAdmin={role === "dueno"} farmName={farm?.name ?? ""} error={sheetErr}
            onSave={(phone, r, name) => run(() => api.invite(session!.token, farm!.id, phone, r, name),
              "Invitación lista. Entra a la finca cuando la acepte.", () => setInvited({ phone, role: r }))} />
        )}
      </Sheet>

      <Sheet open={!!editing} onClose={() => setEditing(undefined)} title={editing?.fullName ?? (editing ? `+57 ${fmt(editing.phone)}` : "")}>
        {editing ? (
          <MemberForm member={editing} canAdmin={role === "dueno"} farmName={farm?.name ?? ""} error={sheetErr}
            onRole={(r) => run(() => api.changeRole(session!.token, farm!.id, editing.userId, r), `Ahora es ${ROLE_LABEL[r]}`)}
            onRemove={() => run(() => api.removeMember(session!.token, farm!.id, editing.userId), "Ya no tiene acceso a la finca")} />
        ) : null}
      </Sheet>
      <PlanSheet open={upsell} onClose={() => setUpsell(false)} kind="limit" need="esencial" askOwner={askOwner} title={askOwner ? "Esta finca necesita otro plan" : "¡Tu finca ya necesita equipo!"}
        text={askOwner ? `Para agregar personas, ${askOwner.farm} necesita el plan Esencial o uno mayor. El plan lo maneja ${askOwner.owner ?? "el dueño"}: avísale para que lo cambie.`
          : "Qué bueno que más gente te ayude en la finca. Para invitar al vaquero, al administrador o al veterinario, cada uno con su rol, pasa al siguiente nivel."} />
    </KeyboardAvoidingView>
  );
}

/** A person row: tappable only when the current user may change that member. */
function Row({ editable, onPress, label, children }: { editable: boolean; onPress: () => void; label: string; children: ReactNode }) {
  if (!editable) return <View style={s.person} accessible accessibilityLabel={label}>{children}</View>;
  return <Tap onPress={onPress} style={s.person} accessibilityRole="button" accessibilityLabel={label}>{children}</Tap>;
}

function RolePicker({ value, canAdmin, onChange }: { value: Role; canAdmin: boolean; onChange: (r: Role) => void }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Rol" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {ROLES.filter((r) => r !== "dueno" && (canAdmin || r !== "administrador")).map((r) => (
        <RadioPill key={r} label={ROLE_SHORT[r]} accessibilityLabel={ROLE_LABEL[r]} on={value === r} onPress={() => onChange(r)} />
      ))}
    </View>
  );
}

function SheetError({ text }: { text?: string }) {
  return text ? <StatusCard icon="alert" tone="danger" title={text} /> : null;
}

function InviteForm({ canAdmin, farmName, error, onSave }: { canAdmin: boolean; farmName: string; error?: string; onSave: (phone: string, role: Role, name?: string) => void }) {
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("vaquero");
  return (
    <View style={{ gap: 12 }}>
      <PillInput prefix="+57" height={54} fill={colors.crema} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="Número de celular" accessibilityLabel="Celular" />
      <PillInput height={54} fill={colors.crema} value={name} onChangeText={setName} placeholder="Nombre de la persona (opcional)" autoCapitalize="words" accessibilityLabel="Nombre" />
      <View style={{ gap: 6 }}>
        <Txt w="bold" size={13}>Rol</Txt>
        <RolePicker value={role} canAdmin={canAdmin} onChange={setRole} />
        <Txt size={12} color={colors.textMuted}>{ROLE_DETAIL[role]}</Txt>
      </View>
      <View style={{ gap: 4 }}>
        <Txt w="bold" size={13}>Finca</Txt>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 40 }} accessibilityRole="checkbox" accessibilityState={{ checked: true, disabled: true }} aria-checked>
          <View style={s.check}><Icon name="check" color="#FFFFFF" size={14} width={3} /></View>
          <Txt size={15}>{farmName}</Txt>
        </View>
      </View>
      <SheetError text={error} />
      <Button label="Invitar" disabled={!normalizePhone(phone)} onPress={() => onSave(phone, role, name.trim() || undefined)} />
    </View>
  );
}

/** The owner gives the farm to someone else: their phone, and the SMS code that proves it is really the owner. */
function PassForm({ farmName, myPhone, error, onSave }: { farmName: string; myPhone: string; error?: string; onSave: (phone: string, code: string) => Promise<void> }) {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [asked, setAsked] = useState<{ devCode?: string }>();
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const mine = normalizePhone(phone) === myPhone;
  async function go(fn: () => Promise<void>) {
    setBusy(true);
    setProblem(undefined);
    try { await fn(); } catch (e) { setProblem(e instanceof ApiError ? e.message : "No se pudo. Revisa tu conexión."); } finally { setBusy(false); }
  }
  return (
    <View style={{ gap: 12 }}>
      <Txt size={14} color={colors.textMuted} style={{ lineHeight: 20 }}>{`${farmName} pasa a ser de otra persona con todos sus animales y registros. Tú quedas como administrador y esa persona puede quitarte. Solo ella podrá devolvértela.`}</Txt>
      <PillInput prefix="+57" height={54} fill={colors.crema} value={phone} onChangeText={(t) => { setPhone(t); setAsked(undefined); }} keyboardType="phone-pad" placeholder="Celular del nuevo dueño" accessibilityLabel="Celular del nuevo dueño" />
      {mine ? <Txt size={13} color={colors.danger}>Ese es tu propio número.</Txt> : null}
      {asked ? (
        <>
          <PillInput height={54} fill={colors.crema} value={code} onChangeText={(t) => setCode(t.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" placeholder="Código de 6 números" accessibilityLabel="Código que te llegó por SMS" />
          <Txt size={13} color={colors.textMuted}>{asked.devCode ? `Modo desarrollo: tu código es ${asked.devCode}` : `Te lo mandamos por SMS al +57 ${fmt(myPhone)}, para confirmar que eres tú.`}</Txt>
        </>
      ) : null}
      <SheetError text={problem ?? error} />
      {asked
        ? <Button kind="danger" label={busy ? "Un momento…" : "Pasar la finca"} disabled={busy || code.length !== 6} onPress={() => go(() => onSave(phone, code))} />
        : <Button label={busy ? "Un momento…" : "Enviarme el código"} disabled={busy || !normalizePhone(phone) || mine} onPress={() => go(async () => setAsked(await api.requestCode(myPhone)))} />}
    </View>
  );
}

/** Member detail in the look of PerfilUsuario.dc: role radios, then "Quitar acceso" with an inline confirmation. */
function MemberForm({ member, canAdmin, farmName, error, onRole, onRemove }: {
  member: Member; canAdmin: boolean; farmName: string; error?: string; onRole: (r: Role) => void; onRemove: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 8 }}>
        <SectionKicker>ROL</SectionKicker>
        <RolePicker value={member.role} canAdmin={canAdmin} onChange={onRole} />
        <Txt size={12} color={colors.textMuted}>{ROLE_DETAIL[member.role]}</Txt>
      </View>
      <SheetError text={error} />
      {!confirm ? (
        <Tap accessibilityRole="button" accessibilityLabel="Quitar de la finca" onPress={() => setConfirm(true)} style={s.remove}>
          <Txt w="bold" size={15} color={colors.danger}>Quitar acceso a esta persona</Txt>
        </Tap>
      ) : (
        <View accessibilityRole="alert" style={s.confirm}>
          <Txt size={14} color={colors.urgentText} style={{ lineHeight: 20 }}>{`Ya no podrá entrar a ${farmName}. Lo que registró se queda en la trazabilidad.`}</Txt>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}><Tap accessibilityRole="button" accessibilityLabel="Cancelar" onPress={() => setConfirm(false)} style={[s.confirmBtn, { backgroundColor: colors.card }]}>
              <Txt w="bold" size={14}>Cancelar</Txt>
            </Tap></View>
            <View style={{ flex: 1 }}><Tap accessibilityRole="button" accessibilityLabel="Sí, quitar" onPress={onRemove} style={[s.confirmBtn, { backgroundColor: colors.danger }]}>
              <Txt w="bold" size={14} color={colors.onDark}>Sí, quitar</Txt>
            </Tap></View>
          </View>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  mini: { minHeight: 44, paddingHorizontal: 6, justifyContent: "center" },
  quiet: { alignSelf: "center", minHeight: 44, justifyContent: "center", paddingHorizontal: 10 },
  person: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingLeft: 12, paddingRight: 10, backgroundColor: colors.card, borderRadius: radius.lg,
    shadowColor: colors.selva, shadowOpacity: 0.07, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 2 },
  check: { width: 22, height: 22, borderRadius: 6, backgroundColor: colors.selva, alignItems: "center", justifyContent: "center" },
  remove: { height: 52, borderRadius: 26, borderWidth: 1.5, borderColor: colors.dangerLine, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" },
  confirm: { gap: 10, padding: 14, borderRadius: radius.md, backgroundColor: colors.dangerSoft },
  confirmBtn: { height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
});
