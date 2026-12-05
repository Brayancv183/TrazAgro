import { useRef } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { colors } from "@trazagro/shared";
import { Txt } from "./kit";
import { Tap } from "./motion";

/**
 * Reads the animal's printed QR label with the phone camera (for animals without a chip). Calls `onCode` once per
 * different code; the same code is ignored for 3 s so one label is not read twice in a row.
 */
export function QrScanner({ onCode, size = 220 }: { onCode: (text: string) => void; size?: number }) {
  const [perm, ask] = useCameraPermissions();
  const lastRef = useRef<{ text: string; at: number } | undefined>(undefined);

  if (!perm) return <View style={{ width: size, height: size }} />;
  if (!perm.granted) {
    return (
      <View style={[s.box, { width: size, height: size }]}>
        <Txt size={13} color={colors.onDarkMuted} style={{ textAlign: "center" }}>
          {Platform.OS === "web" ? "Permite la cámara del navegador para leer el código QR." : "TrazAgro necesita la cámara para leer el código QR del arete."}
        </Txt>
        {perm.canAskAgain ? (
          <Tap accessibilityRole="button" accessibilityLabel="Permitir cámara" onPress={ask} style={s.btn}>
            <Txt w="extrabold" size={14} color={colors.selva}>Permitir cámara</Txt>
          </Tap>
        ) : <Txt size={12} color={colors.onDarkMuted} style={{ textAlign: "center" }}>Actívala en los ajustes del celular.</Txt>}
      </View>
    );
  }
  return (
    <View style={{ width: size, height: size, borderRadius: 20, overflow: "hidden" }}>
      <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={({ data }) => {
          const now = Date.now();
          if (lastRef.current && lastRef.current.text === data && now - lastRef.current.at < 3000) return;
          lastRef.current = { text: data, at: now };
          onCode(data);
        }} />
    </View>
  );
}

/** What a scanned code points to: an animal id (TrazAgro label) or an ear-tag number to look up. */
export function parseAnimalCode(text: string): { id?: string; tag?: string } {
  const m = /^trazagro:animal:([^|]+)\|?(.*)$/.exec(text.trim());
  if (m) return { id: m[1], tag: m[2] || undefined };
  return { tag: text.trim() };
}

const s = StyleSheet.create({
  box: { alignItems: "center", justifyContent: "center", gap: 12, padding: 16 },
  btn: { height: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: colors.lima, alignItems: "center", justifyContent: "center" },
});
