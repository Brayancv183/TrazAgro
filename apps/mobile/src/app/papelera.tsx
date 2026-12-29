import { useState } from "react";
import { Image, ScrollView, StyleSheet, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { animalDocLabel, animalLabel, canManageTeam, colors, daysBetween, radius, shadow, shortDate, todayDay, TRASH_DAYS } from "@trazagro/shared";
import { emptyLocalTrash, listTrash, restorePhoto, type Photo } from "../db/photos";
import { listAllAnimals } from "../db/repo";
import { api, ApiError } from "../lib/api";
import { useFarm, useFarmId } from "../lib/farm";
import { isPdf } from "../lib/receipts";
import { loadSession } from "../lib/session";
import { useDbQuery } from "../lib/useDb";
import { dropFile } from "../sync/photos";
import { ConfirmSheet } from "../ui/ConfirmSheet";
import { Icon } from "../ui/Icon";
import { Banner, Empty, GreenHeader, Txt } from "../ui/kit";
import { Tap } from "../ui/motion";

/**
 * The farm's Papelera: photos and papers someone deleted, on every phone of the farm. Anyone who can register can
 * restore them for TRASH_DAYS days; only the owner or an administrator empties it for good.
 */
export default function Papelera() {
  const db = useSQLiteContext();
  const { farmId: param } = useLocalSearchParams<{ farmId?: string }>();
  const farmId = useFarmId(param);
  const { roleOf, can } = useFarm();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<string>();
  const { data, reload } = useDbQuery(async (d) => {
    const [items, animals, farm] = await Promise.all([
      listTrash(d, farmId), listAllAnimals(d, farmId), d.getFirstAsync<{ is_demo: number }>("SELECT is_demo FROM farms WHERE id = ?", farmId)]);
    return { items, names: new Map(animals.map((a) => [a.id, animalLabel(a)])), demo: !!farm?.is_demo };
  }, [farmId]);

  const today = todayDay();
  const canEmpty = canManageTeam(roleOf(farmId));
  const canRestore = can("events");
  const left = (p: Photo) => Math.max(0, TRASH_DAYS - daysBetween(p.deletedAt!.slice(0, 10), today));

  const restore = async (p: Photo) => {
    await restorePhoto(db, p.id);
    setDone(p.doc ? `${animalDocLabel(p.doc)} restaurado.` : "Foto restaurada: vuelve a verse en la ficha y en Fotos.");
    reload();
  };

  const empty = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const session = await loadSession();
      if (!data?.demo && session) {
        try {
          await api.emptyTrash(session.token, farmId);
        } catch (e) {
          // A farm that never went to the cloud has nothing to empty there.
          if (!(e instanceof ApiError) || e.status !== 403) throw e;
          const [up] = await db.getAllAsync<{ n: number }>("SELECT COUNT(*) AS n FROM photos WHERE farm_id = ? AND deleted_at IS NOT NULL AND uploaded = 1", farmId);
          if (up?.n) throw e;
        }
      }
      for (const p of data?.items ?? []) dropFile(p.uri);
      const n = await emptyLocalTrash(db, farmId);
      setConfirm(false);
      setDone(`Papelera vacía: ${n} ${n === 1 ? "foto borrada" : "fotos borradas"} para siempre.`);
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "No se pudo vaciar: revisa la señal e inténtalo otra vez.");
    } finally {
      setBusy(false);
    }
  };

  const items = data?.items ?? [];
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 48 }}>
        <GreenHeader back kicker="FOTOS Y DOCUMENTOS" title="Papelera" waveHeight={40}>
          <Txt w="semibold" size={14} color={colors.onDarkMuted}>
            {`Lo borrado en cualquier celular de la finca. Se puede restaurar durante ${TRASH_DAYS} días; después se borra solo.`}
          </Txt>
        </GreenHeader>

        <View style={{ padding: 16, gap: 12 }}>
          {done ? <Banner icon="check" tone="ok" title={done} /> : null}
          {data && !items.length ? <Empty title="La papelera está vacía" text="Cuando alguien borre una foto o un documento, queda aquí unos días por si fue un error." /> : null}

          {items.map((p) => (
            <View key={p.id} style={s.row}>
              {isPdf(p.uri) ? (
                <View style={[s.thumb, s.pdf]}><Icon name="report" color={colors.selva} size={26} /><Txt w="bold" size={11} color={colors.selva}>PDF</Txt></View>
              ) : (
                <Image source={{ uri: p.uri }} style={s.thumb} accessibilityIgnoresInvertColors />
              )}
              <View style={{ flex: 1, gap: 2 }}>
                <Txt w="bold" size={15} numberOfLines={1}>{p.doc ? animalDocLabel(p.doc) : p.eventId ? "Foto de un registro" : "Foto del animal"}</Txt>
                <Txt size={13} color={colors.textMuted} numberOfLines={1}>{data?.names.get(p.animalId ?? "") ?? "Sin animal"}</Txt>
                <Txt size={12} color={left(p) <= 3 ? colors.danger : colors.textMuted}>
                  {`Borrada el ${shortDate(p.deletedAt!.slice(0, 10), today)} · ${left(p) === 0 ? "se borra hoy" : `quedan ${left(p)} ${left(p) === 1 ? "día" : "días"}`}`}
                </Txt>
              </View>
              {canRestore ? (
                <Tap accessibilityRole="button" accessibilityLabel="Restaurar" onPress={() => restore(p)} style={s.restore}>
                  <Txt w="bold" size={14} color={colors.selva}>Restaurar</Txt>
                </Tap>
              ) : null}
            </View>
          ))}

          {items.length && canEmpty ? (
            <Tap accessibilityRole="button" accessibilityLabel="Vaciar la papelera" onPress={() => setConfirm(true)} style={s.empty}>
              <Icon name="trash" color={colors.danger} size={18} />
              <Txt w="bold" size={15} color={colors.danger}>Vaciar la papelera</Txt>
            </Tap>
          ) : items.length ? (
            <Txt size={12} color={colors.textMuted} style={{ textAlign: "center" }}>Solo el dueño o un administrador pueden vaciarla.</Txt>
          ) : null}
        </View>
      </ScrollView>

      <ConfirmSheet open={confirm} onClose={() => setConfirm(false)} onConfirm={empty} busy={busy} error={error}
        title="¿Vaciar la papelera?" confirmLabel="Vaciar para siempre"
        text={`Se borran para siempre ${items.length} ${items.length === 1 ? "foto o documento" : "fotos y documentos"} en todos los celulares de la finca y en la nube. No se puede deshacer.`} />
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 10, backgroundColor: colors.card, borderRadius: radius.md, ...shadow },
  thumb: { width: 64, height: 64, borderRadius: 12, backgroundColor: colors.sand },
  pdf: { alignItems: "center", justifyContent: "center", gap: 2, backgroundColor: colors.crema },
  restore: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1.5, borderColor: colors.selva, justifyContent: "center" },
  empty: { height: 52, marginTop: 8, borderRadius: 26, borderWidth: 1.5, borderColor: colors.dangerSoft, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
});
