import type { LlmRequest } from "./llm";

/** An HTTP error from a provider, with the wait it asked for if it sent one. */
export class ProviderError extends Error {
  constructor(
    readonly status: number,
    readonly retryAfterMs: number | null,
    message: string,
  ) {
    super(message);
  }
}

export interface Provider {
  readonly name: string;
  complete(request: LlmRequest, signal: AbortSignal): Promise<string>;
}

/** Reasoning models spend output tokens on thinking, so leave room on top of the visible answer. */
const THINKING_HEADROOM = 1_024;

async function fetchJson<T>(url: string, init: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  if (response.ok) return (await response.json()) as T;
  const seconds = Number(response.headers.get("retry-after"));
  const detail = (await response.text().catch(() => "")).slice(0, 300);
  throw new ProviderError(response.status, seconds > 0 ? seconds * 1000 : null, detail);
}

/** Looks the model up once and remembers it. A failed lookup is tried again on the next call. */
abstract class HttpProvider implements Provider {
  abstract readonly name: string;
  private model: Promise<string> | undefined;

  constructor(
    protected readonly apiKey: string,
    private readonly configuredModel?: string,
  ) {}

  async complete(request: LlmRequest, signal: AbortSignal): Promise<string> {
    return this.generate(await this.resolveModel(), request, signal);
  }

  /** Not tied to one request's timeout, because later requests share the result. */
  resolveModel(): Promise<string> {
    if (this.configuredModel) return Promise.resolve(this.configuredModel);
    this.model ??= this.findModel(AbortSignal.timeout(10_000));
    this.model.catch(() => (this.model = undefined));
    return this.model;
  }

  protected abstract findModel(signal: AbortSignal): Promise<string>;
  protected abstract generate(model: string, request: LlmRequest, signal: AbortSignal): Promise<string>;
}

interface GeminiModel {
  name: string;
  supportedGenerationMethods?: string[];
}

/** The newest stable Flash-Lite model, or the newest stable Flash if there is none. */
export function pickGeminiModel(models: GeminiModel[]): string | null {
  const stable = models
    .filter((model) => model.supportedGenerationMethods?.includes("generateContent"))
    .map((model) => /^models\/(gemini-(\d+(?:\.\d+)?)-flash(-lite)?)$/.exec(model.name))
    .filter((match) => match !== null)
    .map((match) => ({ id: match[1]!, version: Number(match[2]), isLite: Boolean(match[3]) }))
    .sort((a, b) => Number(b.isLite) - Number(a.isLite) || b.version - a.version);
  return stable[0]?.id ?? null;
}

const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta";

export class GeminiProvider extends HttpProvider {
  readonly name = "gemini";

  protected async findModel(signal: AbortSignal): Promise<string> {
    const { models } = await fetchJson<{ models: GeminiModel[] }>(`${GEMINI_URL}/models?pageSize=1000`, {
      headers: { "x-goog-api-key": this.apiKey },
      signal,
    });
    const model = pickGeminiModel(models);
    if (!model) throw new Error("Gemini lists no stable Flash model. Set GEMINI_MODEL.");
    return model;
  }

  protected async generate(model: string, request: LlmRequest, signal: AbortSignal): Promise<string> {
    // Gemini 3 and later accept a thinking level; older models reject it.
    const canThink = Number(/^gemini-(\d+)/.exec(model)?.[1] ?? 0) >= 3;
    const body = {
      systemInstruction: { parts: [{ text: request.system }] },
      contents: [{ role: "user", parts: [{ text: request.user }] }],
      generationConfig: {
        responseMimeType: "application/json",
        maxOutputTokens: request.maxTokens + THINKING_HEADROOM,
        ...(canThink ? { thinkingConfig: { thinkingLevel: "LOW" } } : {}),
      },
    };
    const reply = await fetchJson<{
      candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
    }>(`${GEMINI_URL}/models/${model}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": this.apiKey, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    const parts = reply.candidates?.[0]?.content?.parts ?? [];
    return requireText(
      parts
        .filter((part) => !part.thought)
        .map((part) => part.text ?? "")
        .join(""),
    );
  }
}

interface GroqModel {
  id: string;
  active?: boolean;
}

/** In order of preference. All are fast and cheap; the first follows JSON instructions best. */
const GROQ_PREFERENCES = [/^openai\/gpt-oss-20b$/, /^llama-.*-instant$/, /^llama-.*-versatile$/, /gpt-oss/];

export function pickGroqModel(models: GroqModel[]): string | null {
  const active = models.filter((model) => model.active !== false && !model.id.includes("safeguard"));
  for (const pattern of GROQ_PREFERENCES) {
    const match = active.find((model) => pattern.test(model.id));
    if (match) return match.id;
  }
  return null;
}

const GROQ_URL = "https://api.groq.com/openai/v1";

export class GroqProvider extends HttpProvider {
  readonly name = "groq";

  protected async findModel(signal: AbortSignal): Promise<string> {
    const { data } = await fetchJson<{ data: GroqModel[] }>(`${GROQ_URL}/models`, {
      headers: { authorization: `Bearer ${this.apiKey}` },
      signal,
    });
    const model = pickGroqModel(data);
    if (!model) throw new Error("Groq lists no suitable text model. Set GROQ_MODEL.");
    return model;
  }

  protected async generate(model: string, request: LlmRequest, signal: AbortSignal): Promise<string> {
    const reply = await fetchJson<{ choices?: { message?: { content?: string } }[] }>(
      `${GROQ_URL}/chat/completions`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${this.apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: request.system },
            { role: "user", content: request.user },
          ],
          response_format: { type: "json_object" },
          max_completion_tokens: request.maxTokens + THINKING_HEADROOM,
          ...(model.includes("gpt-oss") ? { reasoning_effort: "low" } : {}),
        }),
        signal,
      },
    );
    return requireText(reply.choices?.[0]?.message?.content ?? "");
  }
}

function requireText(text: string): string {
  if (!text.trim()) throw new Error("The model returned no text");
  return text;
}
