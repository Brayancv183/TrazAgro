import { useEffect, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { usePathname, useRouter } from "expo-router";
import { colors } from "@trazagro/shared";
import { loadSession, onSessionChange, type Session } from "../../lib/session";
import { isNarrow, NARROW_WIDTH, NO_SHELL, useDesktop } from "./desktop";
import { Sidebar } from "./Sidebar";
import { BrandLoader } from "../BrandLoader";

/**
 * Computer layout for the web version: side menu on the left, the screen on the right.
 * On the computer the farm is always tied to an account, so without a session it sends to /ingresar
 * (on the phone, and in narrow browser windows, the app keeps working without an account as before).
 */
export function DesktopShell({ children }: { children: ReactNode }) {
  const desktop = useDesktop();
  const pathname = usePathname();
  const router = useRouter();
  const bare = NO_SHELL.includes(pathname);
  // Without an account only the sign-in page is open, also before the welcome questions.
  const open = pathname === "/ingresar";
  // undefined while reading; read again when the session is saved or cleared (signing in, or out in Cuenta).
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    if (!desktop) return;
    let alive = true;
    const read = () => { loadSession().then((s) => { if (alive) setSession(s); }); };
    read();
    const off = onSessionChange(read);
    return () => { alive = false; off(); };
  }, [desktop]);

  useEffect(() => {
    if (desktop && session === null && !open) router.replace("/ingresar");
  }, [desktop, session, open, router]);

  if (!desktop) return <>{children}</>;
  // The navigator always stays mounted (expo-router needs it); until the account is confirmed a cover hides the farm data.
  const checking = !open && !session;
  // The welcome questions are phone-sized: on the computer they show as a centered column.
  const column = pathname === "/bienvenida";
  const narrow = !column && isNarrow(pathname);
  return (
    <View style={[s.row, column && s.rowColumn]}>
      {bare || !session ? null : <Sidebar session={session} />}
      <View style={[s.main, column && s.column, narrow && s.center]}><View style={[s.fill, narrow && s.narrow]}>{children}</View></View>
      {checking ? (
        <View style={[StyleSheet.absoluteFill, s.cover]}><BrandLoader /></View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flex: 1, flexDirection: "row", backgroundColor: colors.crema },
  main: { flex: 1, minWidth: 0, overflow: "hidden" },
  center: { alignItems: "center" },
  fill: { flex: 1, width: "100%" },
  narrow: { maxWidth: NARROW_WIDTH },
  rowColumn: { justifyContent: "center", backgroundColor: colors.selvaDeep },
  column: { maxWidth: 560, backgroundColor: colors.crema, boxShadow: "0 0 60px rgba(0,0,0,.35)" },
  cover: { backgroundColor: colors.crema, alignItems: "center", justifyContent: "center" },
});
