import type { Env } from "../config/env";
import { logger } from "../lib/logger";

/**
 * Optional generative features (PDF p. 27–28): format naming copy and rephrasing of factual match summaries.
 * Every caller has a deterministic fallback, and every response states whether AI was used. The model is
 * never asked to invent statistics — prompts only contain facts already computed by the engine.
 */
export interface AiClient {
  readonly enabled: boolean;
  readonly model: string | null;
  complete(prompt: string, options?: { maxTokens?: number; temperature?: number; system?: string }): Promise<string | null>;
}

export function createAiClient(env: Env): AiClient {
  const key = env.OPENAI_API_KEY;
  if (!key) {
    return {
      enabled: false,
      model: null,
      async complete() {
        return null;
      },
    };
  }
  const model = env.OPENAI_MODEL;
  return {
    enabled: true,
    model,
    async complete(prompt, options = {}) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 20_000);
        const res = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            model,
            temperature: options.temperature ?? 0.7,
            max_tokens: options.maxTokens ?? 300,
            messages: [
              { role: "system", content: options.system ?? "You write concise, factual cricket copy. Never invent statistics, players or results; use only the facts provided." },
              { role: "user", content: prompt },
            ],
          }),
        });
        clearTimeout(timer);
        if (!res.ok) {
          logger.warn({ status: res.status }, "openai request failed; using deterministic fallback");
          return null;
        }
        const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
        return json.choices?.[0]?.message?.content?.trim() ?? null;
      } catch (err) {
        logger.warn({ err }, "openai request errored; using deterministic fallback");
        return null;
      }
    },
  };
}
