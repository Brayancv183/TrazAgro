import { Stack } from "expo-router";
import { SQLiteProvider, useSQLiteContext } from "expo-sqlite";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useFonts, Outfit_400Regular, Outfit_500Medium, Outfit_600SemiBold, Outfit_700Bold, Outfit_800ExtraBold } from "@expo-google-fonts/outfit";
import { colors, fonts } from "@trazagro/shared";
import { migrate } from "../db/schema";
import { FarmProvider } from "../lib/farm";
import { setupNotifications } from "../lib/notify";
import { startAutoSync } from "../sync/auto";
import { DesktopShell } from "../ui/web/DesktopShell";
import { OffersLoader } from "../lib/offers";
import { BrandLoader } from "../ui/BrandLoader";

setupNotifications();

/** Automatic backup: on returning to the app, after saving and when the signal comes back. */
function AutoSync() {
  const db = useSQLiteContext();
  useEffect(() => startAutoSync(db), [db]);
  return null;
}

export default function RootLayout() {
  const [dbError, setDbError] = useState<Error>();
  const [fontsLoaded] = useFonts({ Outfit_400Regular, Outfit_500Medium, Outfit_600SemiBold, Outfit_700Bold, Outfit_800ExtraBold });
  if (!fontsLoaded) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.selva, alignItems: "center", justifyContent: "center" }}>
        <BrandLoader tone="dark" label="Abriendo TrazAgro" />
      </View>
    );
  }
  if (dbError) {
    // Most often on web: the database file is locked by another open TrazAgro tab.
    return (
      <View style={{ flex: 1, backgroundColor: colors.crema, alignItems: "center", justifyContent: "center", padding: 24, gap: 8 }}>
        <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: fonts.extrabold, fontSize: 22, color: colors.text, textAlign: "center" }}>No se pudo abrir tus datos</Text>
        <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: fonts.regular, fontSize: 15, color: colors.textMuted, textAlign: "center" }}>
          Cierra otras ventanas de TrazAgro y vuelve a abrir la app. Tus datos siguen guardados.
        </Text>
      </View>
    );
  }
  return (
    <SQLiteProvider databaseName="trazagro.db" onInit={migrate} onError={setDbError}>
      <StatusBar style="light" />
      <AutoSync />
      <OffersLoader />
      <FarmProvider>
        <DesktopShell>
        {/* iPhone-like push: slide from the right, full-screen swipe back on both platforms. */}
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.crema }, animation: "ios_from_right", gestureEnabled: true, fullScreenGestureEnabled: true, animationMatchesGesture: true }}>
          <Stack.Screen name="bienvenida" options={{ animation: "fade", gestureEnabled: false }} />
        </Stack>
        </DesktopShell>
      </FarmProvider>
    </SQLiteProvider>
  );
}
