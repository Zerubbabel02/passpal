import Anthropic from "@anthropic-ai/sdk";

// Claude Haiku 5.5 is the cheapest current model ($0.10 / $0.50 per million tokens). Override with AI_MODEL.
export const MODEL = process.env.AI_MODEL || "claude-haiku-5-5";

// Haiku 4.5 rejects the effort setting, so only send it to newer models.
export function effort(level: "low" | "medium" | "high") {
  return MODEL.includes("haiku-4") ? {} : { effort: level };
}

export function getAI() {
  const k = process.env.ANTHROPIC_API_KEY;
  return k && k.startsWith("sk-") ? new Anthropic({ apiKey: k, maxRetries: 1 }) : null;
}

export const NO_KEY =
  "Kiki's brain isn't switched on yet. The owner still needs to add an Anthropic API key with credit.";

export function textOf(msg: Anthropic.Message) {
  if (msg.stop_reason === "refusal") throw new Error("REFUSAL");
  return msg.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
}

// AI replies are asked for as JSON; this strips code fences and tolerates extra text around it.
export function parseJson<T>(raw: string): T {
  const s = raw.replace(/```json|```/g, "").trim();
  try {
    return JSON.parse(s) as T;
  } catch {
    const a = s.search(/[[{]/);
    const b = Math.max(s.lastIndexOf("]"), s.lastIndexOf("}"));
    return JSON.parse(s.slice(a, b + 1)) as T;
  }
}

// Turns any AI failure into a short message a student can act on.
export function aiError(e: unknown) {
  if (e instanceof Error && e.message === "REFUSAL") return "Kiki can't help with that one. Try asking about your course material.";
  if (e instanceof Anthropic.AuthenticationError) return "The Anthropic API key was rejected. The owner needs to check it.";
  if (e instanceof Anthropic.RateLimitError) return "Kiki is a bit busy right now. Try again in a minute.";
  if (e instanceof Anthropic.APIConnectionError) return "Couldn't reach Kiki's brain. Check your connection and try again.";
  if (e instanceof Anthropic.APIError) {
    if (/credit/i.test(e.message)) return "The Anthropic account is out of credit. The owner needs to top it up.";
    return `Kiki hit a snag (${e.status ?? "error"}). Please try again.`;
  }
  return "Kiki hit a snag. Please try again.";
}
