import type { FastifyInstance } from "fastify";
import type { Db } from "./db";
import { forgetFarmExtras } from "./members";

/** WhatsApp de soporte (también en la app, apps/mobile/src/lib/support.ts). */
const SUPPORT_WHATSAPP = process.env.SUPPORT_WHATSAPP ?? "573248276377";

const deletionPage = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Borrar tu cuenta · TrazAgro</title><style>body{font-family:Helvetica,Arial,sans-serif;background:#F7F5EF;color:#1F2A1F;margin:0;padding:24px;line-height:1.5}
main{background:#fff;border-radius:20px;padding:28px;max-width:640px;margin:0 auto}h1{color:#1B5E20;margin-top:0}h2{color:#1B5E20;font-size:18px}a{color:#1B5E20;font-weight:bold}</style></head>
<body><main><h1>Borrar tu cuenta de TrazAgro</h1>
<h2>Desde la app</h2><p>Entra a <b>Cuenta</b>, baja hasta el final y toca <b>Borrar mi cuenta</b>. Escribe BORRAR para confirmar. Se borra al instante.</p>
<h2>Sin la app</h2><p>Escríbenos por WhatsApp al <a href="https://wa.me/${SUPPORT_WHATSAPP}?text=Quiero%20borrar%20mi%20cuenta%20de%20TrazAgro">+57 324 827 6377</a>
desde el celular con el que entras a TrazAgro y di «Quiero borrar mi cuenta». La borramos en máximo 15 días hábiles y te confirmamos.</p>
<h2>Qué se borra</h2><ul><li>Tu cuenta (celular y nombre).</li>
<li>Las fincas donde eres el dueño, con sus animales, eventos, fotos, recibos y enlaces compartidos (también dejan de verlas las personas de tu equipo).</li>
<li>Tu acceso a las fincas de otras personas y tu ficha en «Veterinarios cerca».</li>
<li>Tus pedidos de la Tienda y tus recordatorios. Lo que anotaste en fincas de otras personas se queda, sin tu nombre.</li></ul>
<h2>Qué no se borra</h2><ul><li>Los animales que ya le pasaste a otro usuario: ahora son de esa persona.</li>
<li>Las facturas que la ley obliga a guardar, si pagaste un plan.</li>
<li>Una marca cifrada de tu número (no el número) que solo dice que ya usaste un código de invitación o ya ganaste tu mes gratis, para que no se repita.</li></ul>
<p>Lo que esté guardado solo en tu celular se borra al desinstalar la app.</p></main></body></html>`;

/** Lets a person erase their account (Google Play and Ley 1581 require it), in the app and with a public page. */
export function accountRoutes(app: FastifyInstance, db: Db) {
  app.get("/borrar-cuenta", async (_req, reply) => reply.type("text/html; charset=utf-8").send(deletionPage));

  app.delete("/me", { onRequest: [app.authenticate] }, async (req) => {
    const { sub: userId, phone } = req.user;
    const farms = await db.tx(async (t) => {
      // Farms they own go with them: their animals, history, photos, links and everyone's access.
      const owned = (await t.query<{ farm_id: string }>("SELECT farm_id FROM farm_members WHERE user_id = $1 AND role = 'dueno'", [userId])).map((r) => r.farm_id);
      if (owned.length) {
        await t.query("DELETE FROM records WHERE farm_id = ANY($1)", [owned]);
        await t.query("DELETE FROM photos WHERE farm_id = ANY($1)", [owned]);
        await t.query("DELETE FROM share_links WHERE farm_id = ANY($1)", [owned]);
        await t.query("DELETE FROM farm_members WHERE farm_id = ANY($1)", [owned]);
        await t.query("DELETE FROM transfers WHERE from_farm = ANY($1) AND status = 'pendiente'", [owned]);
        await forgetFarmExtras(t, owned);
      }
      await t.query("DELETE FROM farm_members WHERE user_id = $1", [userId]);
      await t.query("DELETE FROM deleted_farms WHERE owner = $1", [userId]);
      await t.query("DELETE FROM share_links WHERE created_by = $1", [userId]);
      await t.query("DELETE FROM transfers WHERE from_user = $1 OR (to_phone = $2 AND status = 'pendiente')", [userId, phone]);
      await t.query("UPDATE photos SET uploaded_by = NULL WHERE uploaded_by = $1", [userId]);
      await t.query("DELETE FROM vets WHERE user_id = $1", [userId]);
      await t.query("DELETE FROM subscriptions WHERE user_id = $1", [userId]);
      await t.query("DELETE FROM referrals WHERE invitee = $1 OR inviter = $1", [userId]);
      await t.query("DELETE FROM referral_codes WHERE user_id = $1", [userId]);
      await t.query("DELETE FROM vet_questions WHERE user_id = $1", [userId]);
      await t.query("DELETE FROM otp_codes WHERE phone = $1", [phone]);
      // Their CRM file goes too (notes and stage), and the prospect card with the same phone.
      await t.query("DELETE FROM crm_notes WHERE user_id = $1", [userId]);
      await t.query("DELETE FROM crm WHERE user_id = $1", [userId]);
      await t.query("DELETE FROM leads WHERE phone = $1", [phone]);
      await t.query("DELETE FROM farm_people WHERE user_id = $1", [userId]);
      await t.query("DELETE FROM farm_invites WHERE phone = $1", [phone]);
      await t.query("DELETE FROM farm_handovers WHERE to_phone = $1", [phone]);
      // Their orders, the invitations they sent and the alerts they read go with the account (ON DELETE CASCADE).
      await t.query("DELETE FROM users WHERE id = $1", [userId]);
      return owned.length;
    });
    return { ok: true, farmsDeleted: farms };
  });
}
