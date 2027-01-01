/**
 * BriefReady — model transport.
 *
 * Reads Groq, OpenAI and Gemini keys server-side only. Returns null when no
 * key is configured or when every attempt fails, which lets the route handlers
 * fall back to the deterministic mock extractor.
 */
export interface LlmCompletion {
  text: string;
  mode: "groq" | "openai" | "gemini";
  model: string;
}

export interface JsonEnvelope {
  points?: unknown;
  conflicts?: unknown;
  answers?: unknown;
  [key: string]: unknown;
}

/** Pulls the first balanced JSON object out of a model response. */
export function parseJsonObject(raw: string): JsonEnvelope | null {
  if (!raw) return null;
  let text = raw.trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) text = fence[1].trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    const parsed: unknown = JSON.parse(text.slice(start, end + 1));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as JsonEnvelope;
    }
    if (Array.isArray(parsed)) return { points: parsed };
    return null;
  } catch {
    return null;
  }
}

// Vercel environment variable names are case-sensitive. Accept the existing
// deployment's spelling as well as the conventional Groq name.
function getGroqKey(): string | undefined {
  return process.env.Groq_api_key?.trim() || process.env.GROQ_API_KEY?.trim();
}

export function hasModelKey(): boolean {
  return Boolean(getGroqKey() || process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY);
}

async function callGroq(key: string, system: string, user: string): Promise<LlmCompletion> {
  const model = process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-20b";
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      max_completion_tokens: 4096,
      ...(model.startsWith("openai/gpt-oss-") ? { reasoning_effort: "low" } : {}),
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
    signal: AbortSignal.timeout(30_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Groq ${res.status}`);
  const data = (await res.json()) as {
    choices?: { message?: { content?: string }; finish_reason?: string }[];
  };
  const choice = data.choices?.[0];
  const text = choice?.message?.content;
  if (!text || choice.finish_reason === "length") throw new Error("Groq incomplete response");
  return { text, mode: "groq", model };
}

async function callOpenAI(key: string, system: string, user: string): Promise<LlmCompletion> {
  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) throw new Error(`OpenAI ${res.status}`);
  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error("OpenAI empty response");
  return { text, mode: "openai", model };
}

async function callGemini(key: string, system: string, user: string): Promise<LlmCompletion> {
  const candidates = [
    process.env.GEMINI_MODEL,
    "gemini-2.5-flash",
    "gemini-2.0-flash",
  ].filter(Boolean) as string[];

  let lastError: unknown = null;
  for (const model of candidates) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": key,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: "user", parts: [{ text: user }] }],
            generationConfig: {
              temperature: 0,
              responseMimeType: "application/json",
            },
          }),
          signal: AbortSignal.timeout(45_000),
        },
      );
      if (!res.ok) {
        lastError = new Error(`Gemini ${res.status}`);
        continue;
      }
      const data = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) {
        lastError = new Error("Gemini empty response");
        continue;
      }
      return { text, mode: "gemini", model };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError ?? new Error("Gemini unavailable");
}

/**
 * Groq is preferred when configured; otherwise use the existing OpenAI/Gemini path.
 * Never throws — callers fall back
 * to the mock extractor so the endpoint always answers.
 */
export async function callLLM(
  system: string,
  user: string,
): Promise<LlmCompletion | null> {
  const groqKey = getGroqKey();
  if (groqKey) {
    try {
      return await callGroq(groqKey, system, user);
    } catch {
      // Do not send the same client material to another vendor unexpectedly.
      return null;
    }
  }
  const openaiKey = process.env.OPENAI_API_KEY;
  const geminiKey = process.env.GEMINI_API_KEY;

  if (openaiKey) {
    try {
      return await callOpenAI(openaiKey, system, user);
    } catch {
      /* fall through to Gemini / mock */
    }
  }
  if (geminiKey) {
    try {
      return await callGemini(geminiKey, system, user);
    } catch {
      /* fall through to mock */
    }
  }
  return null;
}
