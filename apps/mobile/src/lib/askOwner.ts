import { sendByWhatsApp } from "./alertPrefs";
import type { AskOwner } from "./plan";

/** Opens WhatsApp with a message for the owner, the only one who can change the farm's plan. */
export const askOwnerForPlan = ({ farm, owner }: AskOwner, reason = "necesitamos un plan mayor para seguir creciendo") =>
  sendByWhatsApp(`Hola${owner ? ` ${owner}` : ""}, en TrazAgro ${reason} en la finca ${farm}. El plan lo cambias tú, que eres el dueño: entra a Módulos → Suscripción.`);
