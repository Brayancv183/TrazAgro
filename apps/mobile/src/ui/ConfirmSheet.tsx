import { useEffect, useState } from "react";
import { Animated, Modal, Platform, Pressable, StyleSheet, TextInput, View } from "react-native";
import { colors, fonts, radius } from "@trazagro/shared";
import { Icon } from "./Icon";
import { Button, Txt } from "./kit";

const native = Platform.OS !== "web";
const plain = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

/**
 * Floating window that asks before deleting something. With `typeToConfirm`, the button only wakes up after typing
 * that word (for a whole farm, where a slip of the finger would cost a lot).
 */
export function ConfirmSheet({ open, onClose, onConfirm, title, text, confirmLabel, typeToConfirm, busy, error }: {
  open: boolean; onClose: () => void; onConfirm: () => void; title: string; text: string; confirmLabel: string;
  typeToConfirm?: string; busy?: boolean; error?: string;
}) {
  const [typed, setTyped] = useState("");
  const [mounted, setMounted] = useState(open);
  const v = useState(() => new Animated.Value(0))[0];
  // Opening again starts with the box empty (reset during render, not in the effect).
  if (open && !mounted) { setMounted(true); setTyped(""); }
  useEffect(() => {
    if (open) {
      Animated.spring(v, { toValue: 1, useNativeDriver: native, speed: 16, bounciness: 6 }).start();
    } else if (mounted) {
      Animated.timing(v, { toValue: 0, duration: 160, useNativeDriver: native }).start(() => setMounted(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  if (!mounted) return null;
  const ready = !typeToConfirm || plain(typed) === plain(typeToConfirm);

  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim, opacity: v }]}>
        <Pressable style={{ flex: 1 }} onPress={busy ? undefined : onClose} accessibilityLabel="Cancelar" />
      </Animated.View>
      <View style={s.center} pointerEvents="box-none">
        <Animated.View accessibilityViewIsModal accessibilityRole="alert"
          style={[s.card, { opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) }] }]}>
          <View style={s.icon}><Icon name="trash" color={colors.danger} size={30} /></View>
          <Txt w="extrabold" size={20} style={{ textAlign: "center" }}>{title}</Txt>
          <Txt size={15} color={colors.textMuted} style={{ textAlign: "center", lineHeight: 22 }}>{text}</Txt>
          {typeToConfirm ? (
            <View style={{ gap: 6 }}>
              <Txt w="bold" size={13}>{`Para confirmar, escribe: ${typeToConfirm}`}</Txt>
              <TextInput value={typed} onChangeText={setTyped} placeholder={typeToConfirm} placeholderTextColor={colors.hint}
                autoCapitalize="none" autoCorrect={false} accessibilityLabel={`Escribe ${typeToConfirm} para confirmar`} style={s.input} />
            </View>
          ) : null}
          {error ? <Txt size={13} color={colors.danger} style={{ textAlign: "center" }}>{error}</Txt> : null}
          <View style={{ gap: 8, marginTop: 4 }}>
            <Button kind="danger" icon="trash" label={busy ? "Eliminando…" : confirmLabel} disabled={!ready || busy} onPress={onConfirm} />
            <Button kind="ghost" label="No, dejarlo así" disabled={busy} onPress={onClose} />
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  center: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", padding: 20 },
  card: { width: "100%", maxWidth: 400, backgroundColor: colors.card, borderRadius: radius.xl, padding: 22, gap: 12, shadowColor: colors.selvaDeep, shadowOpacity: 0.2, shadowRadius: 30, shadowOffset: { width: 0, height: 12 }, elevation: 12 },
  icon: { alignSelf: "center", width: 68, height: 68, borderRadius: 34, backgroundColor: colors.dangerSoft, alignItems: "center", justifyContent: "center" },
  input: { height: 50, borderRadius: 25, paddingHorizontal: 18, backgroundColor: colors.crema, borderWidth: 2, borderColor: colors.line, fontFamily: fonts.medium, fontSize: 16, color: colors.text },
});
