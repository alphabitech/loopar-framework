/**
 * One turn of a model that may call tools, read as it writes it (OpenAI's
 * format, which the rest share). Without the framework, which only says which
 * model and what is counted (entities/ai/ai.ts).
 */
import OpenAI from "openai";

/** Silence of the provider after which it isn't coming back. Writing, however long it takes, is not silence. */
const SILENCE = 240_000;
/** A picture weighs about 1,000 tokens. */
const PICTURE = "x".repeat(4000);

export interface Usage { input: number; output: number; cached?: number }

export interface ChatTurn {
  messages: any[];
  tools?: any[];
  signal?: AbortSignal;
  /** The text so far. */
  onText?: (text: string) => void;
  onUsage?: (usage: Usage) => void;
  /** Ask the provider to count its tokens: one that doesn't know how is asked again without it. */
  counted?: boolean;
}

/** The provider went silent, or ended without a word. */
export class NoAnswer extends Error {
  declare silent: boolean;
  constructor(model: string, silent: boolean) {
    super(silent ? `${model} stopped answering. Try again.` : `${model} gave no answer. Try again.`);
    this.silent = silent;
  }
}

/** Adds a piece of a streamed message to what came before: texts go on, the rest replaces or joins. */
function merge(into: Record<string, any>, piece: Record<string, any>, skip: string[] = []) {
  for (const [key, value] of Object.entries(piece)) {
    if (value == null || skip.includes(key)) continue;
    if (typeof value === "string") into[key] = (into[key] ?? "") + value;
    else if (Array.isArray(value)) into[key] = [...(into[key] ?? []), ...value];
    else into[key] = value;
  }
}

export async function readChat({ model, apiKey, baseURL, params = {} }: Record<string, any>, { messages, tools, signal, onText, onUsage, counted = true }: ChatTurn) {
  const silence = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => silence.abort(), SILENCE); };
  const client = new OpenAI({ apiKey, baseURL, timeout: SILENCE, maxRetries: 1 });
  const message: Record<string, any> = { role: "assistant", content: null };
  const calls: any[] = [];
  let usage: Usage | null = null;
  let answering = false;
  alive();
  try {
    const stream = await client.chat.completions.create({ model, messages, ...(tools?.length ? { tools } : {}), ...params, ...(counted ? { stream_options: { include_usage: true } } : {}), stream: true } as OpenAI.ChatCompletionCreateParamsStreaming, { signal: AbortSignal.any([silence.signal, ...(signal ? [signal] : [])]) });
    answering = true;
    for await (const chunk of stream) {
      alive();
      if (chunk.usage) usage = { input: chunk.usage.prompt_tokens || 0, output: chunk.usage.completion_tokens || 0, cached: chunk.usage.prompt_tokens_details?.cached_tokens ?? (chunk.usage as any).prompt_cache_hit_tokens ?? 0 };
      const delta = chunk.choices?.[0]?.delta as Record<string, any>;
      if (!delta) continue;
      merge(message, delta, ["role", "tool_calls"]);
      for (const piece of delta.tool_calls ?? []) {
        // Some providers send each call whole and without its index.
        const at = piece.index ?? (piece.id || !calls.length ? calls.length : calls.length - 1);
        const call = calls[at] ??= { id: "", type: "function", function: { name: "", arguments: "" } };
        if (piece.id) call.id = piece.id;
        if (piece.function?.name) call.function.name ||= piece.function.name;
        call.function.arguments += piece.function?.arguments ?? "";
        merge(call, piece, ["index", "id", "type", "function"]);
      }
      if (delta.content) onText?.(message.content);
    }
  } catch (e) {
    if (silence.signal.aborted) throw new NoAnswer(model, true);
    throw e;
  } finally {
    clearTimeout(timer);
    // Stopped or not told: about four characters per token.
    const size = (v: unknown) => Math.ceil(JSON.stringify(v ?? []).replace(/data:image[^"]+/g, PICTURE).length / 4);
    if (answering) onUsage?.(usage ?? { input: size(messages) + size(tools), output: size([message, calls]) });
  }
  // The stream of an aborted request just ends.
  signal?.throwIfAborted();
  if (silence.signal.aborted) throw new NoAnswer(model, true);
  const tool_calls = calls.filter(Boolean);
  if (!message.content && !tool_calls.length) throw new NoAnswer(model, false);
  return { ...message, ...(tool_calls.length ? { tool_calls } : {}) } as OpenAI.ChatCompletionMessage & Record<string, any>;
}

/** The connection dropped: nothing was lost, the turn can be asked again. */
export const dropped = (e: any) => e instanceof OpenAI.APIConnectionError || (!(e instanceof OpenAI.APIError) && /terminated|socket|network|ECONN|closed/i.test(String(e?.message)));
