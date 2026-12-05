import { useState } from "react";
import { Image, Modal, Pressable, StyleSheet, View, type ImageStyle, type StyleProp } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors } from "@trazagro/shared";
import { Icon } from "./Icon";
import { Txt } from "./kit";
import { Tap } from "./motion";

/** Full-screen photo on black, whole image visible (contain), with its caption and a close button. */
export function PhotoViewer({ uri, caption, onClose }: { uri?: string; caption?: string; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={!!uri} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={s.bg}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Cerrar foto" />
        {uri ? <Image source={{ uri }} style={s.full} resizeMode="contain" accessibilityLabel={caption ?? "Foto"} /> : null}
        <View style={[s.top, { top: insets.top + 12 }]}>
          <Tap accessibilityRole="button" accessibilityLabel="Cerrar" onPress={onClose} style={s.close}>
            <Icon name="x" color={colors.onDark} size={22} width={2.4} />
          </Tap>
        </View>
        {caption ? (
          <View style={[s.caption, { bottom: insets.bottom + 20 }]}>
            <Txt w="semibold" size={14} color={colors.onDark} style={{ textAlign: "center" }}>{caption}</Txt>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

/** A photo that opens full screen when tapped. Use it instead of <Image> for any picture the person may want to see bigger. */
export function ZoomImage({ uri, style, caption, label }: { uri: string; style?: StyleProp<ImageStyle>; caption?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable accessibilityRole="imagebutton" accessibilityLabel={`${label ?? caption ?? "Foto"}. Toca para verla en grande`} onPress={() => setOpen(true)} style={style as never}>
        <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      </Pressable>
      <PhotoViewer uri={open ? uri : undefined} caption={caption} onClose={() => setOpen(false)} />
    </>
  );
}

const s = StyleSheet.create({
  bg: { flex: 1, backgroundColor: "rgba(0,0,0,0.94)", alignItems: "center", justifyContent: "center" },
  full: { width: "100%", height: "78%" },
  top: { position: "absolute", right: 16 },
  close: { width: 46, height: 46, borderRadius: 23, backgroundColor: "rgba(255,255,255,0.16)", alignItems: "center", justifyContent: "center" },
  caption: { position: "absolute", left: 24, right: 24, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 16, backgroundColor: "rgba(0,0,0,0.5)" },
});
