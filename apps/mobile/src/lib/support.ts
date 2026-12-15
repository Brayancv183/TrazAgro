import { Linking } from "react-native";

/**
 * TrazAgro customer service. WhatsApp real (el mismo de la feria). CAMBIAR antes de publicar: el correo real del equipo.
 */
export const SUPPORT = {
  whatsapp: "573248276377",
  email: "soporte@trazagro.com",
  hours: "Lunes a sábado, 7 a. m. a 6 p. m.",
};

/** Page to download the app (QR at the end of every PDF). CAMBIAR por el enlace de Play Store cuando se publique. */
export const APP_URL = "https://trazagro.com/app";

export const openWhatsApp = (text: string) =>
  Linking.openURL(`https://wa.me/${SUPPORT.whatsapp}?text=${encodeURIComponent(text)}`).catch(() => undefined);

export const openEmail = (subject: string) =>
  Linking.openURL(`mailto:${SUPPORT.email}?subject=${encodeURIComponent(subject)}`).catch(() => undefined);

/** Short answers to what farmers ask most; the rest goes to WhatsApp. */
export const FAQ: [string, string][] = [
  ["¿Funciona sin internet?", "Sí. Todo se guarda en el celular y se sube solo cuando hay señal."],
  ["¿Cómo paso mis animales de un cuaderno o Excel?", "En Ajustes y datos, “Traer animales desde Excel”: descarga la plantilla, llénala y pégala o súbela."],
  ["¿Cómo se calculan los días de retiro?", "Fecha en que aplicaste + los días del producto que escribiste en Inventario. Se calcula solo."],
  ["¿Mis datos son míos?", "Sí. Puedes sacar todo en Excel o en PDF cuando quieras, aunque cambies de plan."],
  ["¿Cómo agrego a mi mayordomo o vaquero?", "En Usuarios: escribe su celular y elige su rol. Él entra con su propio número."],
];
