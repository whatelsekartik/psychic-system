/**
 * BriefReady — model transport.
 *
 * Reads model keys server-side only. Groq failures carry a fixed, sanitized
 * diagnostic; routes fall back to deterministic extraction.
 */
export interface LlmCompletion {
  text: string;
  mode: "groq" | "openai" | "gemini";
  model: string;
}

export interface LlmFailure { failure: string }

export interface JsonEnvelope {
  points?: unknown;
  conflicts?: unknown;
  answers?: unknown;
  [key: string]: unknown;
}

/** Parse the complete response first. A fenced code sample inside a quoted
 * requirement is ordinary data, not an outer response fence. */
export function parseJsonObject(raw: string): JsonEnvelope | null {
  if (!raw) return null;
  const decode=(candidate:string):JsonEnvelope|null=>{
    try {
      let parsed:unknown=JSON.parse(candidate);
      if(typeof parsed==="string")parsed=JSON.parse(parsed);
      if(Array.isArray(parsed))return {points:parsed};
      return parsed && typeof parsed==="object" ? parsed as JsonEnvelope : null;
    } catch {return null;}
  };
  const text=raw.trim();
  const direct=decode(text);if(direct)return direct;
  const fence=text.match(/^```(?:json)?\s*([\s\S]*?)```\s*$/i);
  if(fence){const result=decode(fence[1].trim());if(result)return result;}
  const start=text.indexOf("{"),end=text.lastIndexOf("}");
  return start>=0&&end>start?decode(text.slice(start,end+1)):null;
}

// Vercel environment variable names are case-sensitive. Accept the existing
// deployment's spelling as well as the conventional Groq name.
function getGroqKey(): string | undefined {
  return process.env.Groq_api_key?.trim() || process.env.GROQ_API_KEY?.trim();
}

export function hasModelKey(): boolean {
  return Boolean(getGroqKey() || process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY);
}

// Both endpoints request the same wire format. The strict schema constrains
// syntax and shape only: evidence verification still runs on every point.
const pointsSchema = {
  type: "object",
  properties: {
    points: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          type: { type: "string", enum: ["deliverable", "feature", "constraint", "date", "budget", "responsibility", "content"] },
          text: { type: "string" },
          label: { type: "string", enum: ["Confirmed", "Unclear", "Missing"] },
          quote: { type: ["string", "null"] },
          question: { anyOf: [
            { type: "null" },
            {
              type: "object",
              properties: { text: { type: "string" }, priority: { type: "integer" }, reason: { type: "string" } },
              required: ["text", "priority", "reason"],
              additionalProperties: false,
            },
          ] },
        },
        required: ["id", "type", "text", "label", "quote", "question"],
        additionalProperties: false,
      },
    },
  },
  required: ["points"],
  additionalProperties: false,
};

function groqStatusMessage(status: number): string {
  if (status === 400 || status === 422) return "request or JSON output rejected; retry or check GROQ_MODEL";
  if (status === 401) return "API key rejected; check the Groq key in Vercel";
  if (status === 403) return "model or project permission denied; check Groq model access";
  if (status === 404) return "model not found; check GROQ_MODEL";
  if (status === 429) return "rate limit or quota reached; wait and retry";
  if (status >= 500) return "Groq service temporarily unavailable; retry shortly";
  return "provider request failed";
}

function groqFailure(reason: string): LlmFailure {
  // Only locally authored messages/status codes reach the UI or log.
  // Never relay the provider's raw response, prompt, or request headers.
  console.warn(`[BriefReady] Groq: ${reason}`);
  return { failure: `Groq provider unavailable: ${reason}` };
}

async function callGroq(key: string, system: string, user: string): Promise<LlmCompletion | LlmFailure> {
  const model = process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-20b";
  const gptOss = model === "openai/gpt-oss-20b" || model === "openai/gpt-oss-120b";
  const deadline = AbortSignal.timeout(30_000);
  // Retry just once with JSON-object mode if the provider rejects a strict
  // request. Do not retry authentication, quota or permission failures.
  for (let attempt = 0; attempt < (gptOss ? 2 : 1); attempt++) {
    const strict = gptOss && attempt === 0;
    let res: Response;
    try {
      res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model,
          temperature: attempt === 0 ? 0 : 0.2,
          max_completion_tokens: 3072,
          ...(gptOss ? { reasoning_effort: "low", include_reasoning: false } : {}),
          response_format: strict
            ? { type: "json_schema", json_schema: { name: "brief_points", strict: true, schema: pointsSchema } }
            : { type: "json_object" },
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
        }),
        signal: deadline,
        cache: "no-store",
      });
    } catch {
      return groqFailure(deadline.aborted ? "request timed out; retry shortly" : "network request failed; retry shortly");
    }
    if (!res.ok) {
      if (strict && (res.status === 400 || res.status === 422) && !deadline.aborted) {
        console.warn(`[BriefReady] Groq strict output rejected (HTTP ${res.status}); retrying JSON object mode`);
        continue;
      }
      return groqFailure(`HTTP ${res.status}: ${groqStatusMessage(res.status)}`);
    }
    try {
      const data = (await res.json()) as {
        choices?: { message?: { content?: string }; finish_reason?: string }[];
      };
      const choice = data.choices?.[0];
      const text = choice?.message?.content;
      if (choice?.finish_reason === "length") {
        return groqFailure("output token limit reached; shorten the request");
      }
      const envelope=typeof text==="string"?parseJsonObject(text):null;
      if (envelope && Array.isArray(envelope.points)) {
        return { text:JSON.stringify(envelope), mode: "groq", model };
      }
      if (strict && !deadline.aborted) continue;
      return groqFailure("no valid points JSON returned; retry");
    } catch {
      if (strict && !deadline.aborted) continue;
      return groqFailure("invalid provider response; retry");
    }
  }
  return groqFailure("structured output failed; retry");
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
): Promise<LlmCompletion | LlmFailure | null> {
  const groqKey = getGroqKey();
  if (groqKey) {
    // Do not send the same client material to another vendor unexpectedly.
    return await callGroq(groqKey, system, user);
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
