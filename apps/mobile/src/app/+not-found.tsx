import { useRouter } from "expo-router";
import { TroubleScreen } from "../ui/TroubleScreen";

/** Any address the app doesn't have: an old link, or one typed wrong in the computer version. */
export default function NotFound() {
  const router = useRouter();
  return (
    <TroubleScreen mark="?" title="Esta página no existe" text="El enlace está mal escrito o es de una versión anterior. Tus datos siguen guardados."
      action={{ label: "Ir al inicio", onPress: () => router.replace("/") }}
      second={router.canGoBack() ? { label: "Volver", onPress: () => router.back() } : undefined} />
  );
}
