import type { FastifyInstance } from "fastify";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { Db } from "./db";
import { planOf } from "./plans";
import { fixedWindow } from "./rateLimit";

const SYSTEM = `Eres VetConecta, el asistente veterinario de TrazAgro para ganaderos de Colombia (bovinos de leche, carne y doble propósito).
Responde en español sencillo, como le hablarías a un finquero: frases cortas, pasos concretos, sin tecnicismos innecesarios.
- Orienta sobre manejo, sanidad, reproducción, nutrición y días de retiro de leche y carne. Recuerda que los días de retiro los fija la etiqueta del producto.
- Ten en cuenta el calendario y las normas del ICA (aftosa, brucelosis, registro de novedades en SINIGAN).
- No reemplazas al veterinario. Si hay señales de urgencia (animal caído, sangrado, dificultad para respirar, parto que no avanza, fiebre alta, varios animales enfermos o muertos de golpe), di primero que llame a un veterinario ya.
- No des dosis exactas de medicamentos de prescripción: indica el tipo de tratamiento y que el veterinario defina la dosis.
- Si no sabes o falta información, pregunta lo necesario (edad, síntomas, desde cuándo, qué se le aplicó).`;

/** Longest question accepted (the app doesn't let anyone write more). Answers are longer: they come back in the history. */
const MAX_QUESTION = 2000;
const Body = z.object({
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(100_000) })).min(1).max(500),
});

/** What Claude reads of a long conversation: the last messages, up to this many and this many letters. */
const MAX_MESSAGES = 12;
const MAX_LETTERS = 24_000;

/** The end of the conversation that fits, always starting with a question (Claude requires it) and with the last one in it. */
export function recentMessages(all: VetMessage[]): VetMessage[] {
  let letters = 0;
  let from = all.length;
  while (from > 0 && all.length - from < MAX_MESSAGES) {
    letters += all[from - 1]!.content.length;
    if (letters > MAX_LETTERS && from < all.length) break;
    from -= 1;
  }
  while (from < all.length - 1 && all[from]!.role !== "user") from += 1;
  return all.slice(from);
}

export type VetMessage = z.infer<typeof Body>["messages"][number];
/** Answers a conversation; throws the Anthropic SDK errors. Returns undefined when Claude declines. */
export type VetAsk = (messages: VetMessage[]) => Promise<string | undefined>;

function claudeAsk(): VetAsk | undefined {
  if (!process.env.ANTHROPIC_API_KEY) return undefined;
  const client = new Anthropic();
  return async (messages) => {
    const response = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      output_config: { effort: "medium" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM,
      messages,
    });
    if (response.stop_reason === "refusal") return undefined;
    return response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
  };
}

/**
 * VetConecta: a veterinary assistant backed by Claude. Needs ANTHROPIC_API_KEY on the server; without it the
 * endpoint answers 503 and the app explains that the service is not active yet. Each answer counts against the
 * monthly quota of the person's plan (aiQuota), and nobody can ask more than a few per minute: every answer costs.
 */
export function vetRoutes(app: FastifyInstance, db: Db, ask: VetAsk | undefined = claudeAsk()) {
  const perMinute = fixedWindow(4, 60_000);

  app.post("/vet/ask", { onRequest: [app.authenticate] }, async (req, reply) => {
    if (!ask) return reply.code(503).send({ error: "VetConecta todavía no está activo en este servidor" });
    const body = Body.safeParse(req.body);
    const last = body.success ? body.data.messages[body.data.messages.length - 1]! : undefined;
    if (!body.success || last!.role !== "user") return reply.code(400).send({ error: "Pregunta no válida" });
    if (last!.content.length > MAX_QUESTION) return reply.code(400).send({ error: `La pregunta es muy larga: escríbela en menos de ${MAX_QUESTION} letras.` });
    const userId = req.user.sub;
    const wait = perMinute.hit(userId);
    if (wait) return reply.code(429).send({ error: "Vas muy rápido. Espera un minuto para la siguiente pregunta." });
    const plan = await planOf(db, userId);
    if (plan.aiQuota !== null) {
      const [used] = await db.query<{ n: number }>("SELECT COUNT(*)::int AS n FROM vet_questions WHERE user_id = $1 AND asked_at > now() - interval '30 days'", [userId]);
      if ((used?.n ?? 0) >= plan.aiQuota) {
        return reply.code(429).send({ error: `Usaste las ${plan.aiQuota} preguntas de los últimos 30 días del plan ${plan.name}. Para casos urgentes llama a tu veterinario.` });
      }
    }
    try {
      const answer = await ask(recentMessages(body.data.messages));
      await db.query("INSERT INTO vet_questions (user_id) VALUES ($1)", [userId]);
      if (answer === undefined) return { answer: "No puedo ayudarte con esa pregunta. Para este caso consulta directamente a un veterinario." };
      return { answer: answer || "No tengo una respuesta ahora. Intenta preguntar de otra forma." };
    } catch (e) {
      req.log.error(e);
      if (e instanceof Anthropic.RateLimitError) return reply.code(429).send({ error: "VetConecta está ocupado. Intenta en un minuto." });
      if (e instanceof Anthropic.AuthenticationError) return reply.code(503).send({ error: "VetConecta no está bien configurado en el servidor" });
      return reply.code(502).send({ error: "VetConecta no respondió. Intenta de nuevo." });
    }
  });
}
