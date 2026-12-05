import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { colors } from "@trazagro/shared";
import { Icon } from "./Icon";
import { Button, Sheet, Txt } from "./kit";

/** Notice when a plan limit is reached ("limit") or when a free trial of the next plan starts ("gift"). */
export function PlanSheet({ open, onClose, kind, title, text }: { open: boolean; onClose: () => void; kind: "limit" | "gift"; title: string; text: string }) {
  const router = useRouter();
  return (
    <Sheet open={open} onClose={onClose} title={kind === "gift" ? "Plan" : "Límite de tu plan"}>
      <View style={{ gap: 14 }}>
        <View style={[s.icon, { backgroundColor: kind === "gift" ? colors.limaSoft : colors.warnSoft }]}>
          <Icon name={kind === "gift" ? "star" : "lock"} color={kind === "gift" ? colors.selva : colors.amberText} size={30} />
        </View>
        <Txt w="extrabold" size={20} style={{ textAlign: "center" }}>{title}</Txt>
        <Txt size={14} color={colors.textMuted} style={{ textAlign: "center", lineHeight: 21 }}>{text}</Txt>
        {kind === "limit" ? (
          <>
            <Button label="Ver planes" icon="star" onPress={() => { onClose(); router.push("/suscripcion"); }} />
            <Button kind="ghost" label="Ahora no" onPress={onClose} />
          </>
        ) : (
          <>
            <Button label="¡Genial!" onPress={onClose} />
            <Button kind="ghost" label="Ver los planes" onPress={() => { onClose(); router.push("/suscripcion"); }} />
          </>
        )}
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  icon: { alignSelf: "center", width: 72, height: 72, borderRadius: 36, alignItems: "center", justifyContent: "center" },
});
