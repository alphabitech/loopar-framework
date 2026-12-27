
'use strict';

import { BaseDocument, loopar, __ } from 'loopar';
import OpenAI from "openai";
import type definition from './ai.def.ts';
import { INCLUDED, includedSettings } from '../../ai-included.ts';

/** Silence of the provider after which it isn't coming back. Writing, however long it takes, is not silence. */
/** A picture weighs about 1,000 tokens. */
const PICTURE = "x".repeat(4000);
const SILENCE = 240_000;

/** Adds a piece of a streamed message to what came before: texts go on, the rest replaces or joins. */
function merge(into: Record<string, any>, piece: Record<string, any>, skip: string[] = []) {
  for (const [key, value] of Object.entries(piece)) {
    if (value == null || skip.includes(key)) continue;
    if (typeof value === "string") into[key] = (into[key] ?? "") + value;
    else if (Array.isArray(value)) into[key] = [...(into[key] ?? []), ...value];
    else into[key] = value;
  }
}

export default interface AI extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], AI> {} }

export default class AI extends BaseDocument {
  constructor(props) {
    super(props);
  }

  /** How to reach a model: the one given (the plan's too), or the one the site uses. */
  async getSettings(which: string | null = null): Promise<Record<string, any>> {
    if (which === INCLUDED) return includedSettings();
    const name = which || this.ai_model;
    !name && loopar.throw(`Please select an AI Model in <a href="/desk/AI/update">AI Settings</a>`);

    const model = await loopar.getDocument("AI Model", name);

    !model.ai_provider && loopar.throw(`Please set the Provider in the AI Model <a href="/desk/AI Model/update?name=${name}">${name}</a>`);

    const provider = await loopar.getDocument("AI Provider", model.ai_provider);

    !provider.api_key && loopar.throw(`Please set the API key in the AI Provider <a href="/desk/AI Provider/update?name=${model.ai_provider}">${model.ai_provider}</a>`);

    const attributes = await loopar.db.getAll("AI Attribute", ["attribute", "value"], {
      parent_id: await model.__ID__(),
      parent_document: "AI Model"
    });

    // AI Attribute rows -> request params, numeric when possible
    const params = {};
    for (const { attribute, value } of attributes) {
      if (!attribute || value == null || value === "") continue;
      params[attribute] = isNaN(value) ? value : Number(value);
    }

    return {
      model: model.model_id || model.name,
      apiKey: provider.api_key,
      baseURL: provider.base_url || undefined,
      params
    };
  }

  /**
   * One chat completion that must answer JSON, with the degradation ladder
   * every caller needs: strict json_schema (OpenAI, Ollama) → json_object
   * (DeepSeek) → unconstrained. chat.completions is the surface every
   * OpenAI-compatible provider implements; /responses is OpenAI-only.
   * Returns the raw text of the answer (callers parse it tolerantly).
   */
  async completeJSON({ system, user, schema = null, name = "response" }) {
    const { model, apiKey, baseURL, params } = await this.getSettings();
    const client = new OpenAI({ apiKey, baseURL });
    const messages = [
      { role: "system" as const, content: system },
      { role: "user" as const, content: user }
    ];

    const call = (extra: Record<string, any> = {}) => client.chat.completions.create({ model, messages, ...extra, ...params });

    let response;
    try {
      response = schema
        ? await call({ response_format: { type: "json_schema", json_schema: { name, schema, strict: true } } })
        : await call({ response_format: { type: "json_object" } });
    } catch (error) {
      console.warn("AI: provider rejected the structured format, trying json_object:", error.message);
      try {
        response = await call({ response_format: { type: "json_object" } });
      } catch (error2) {
        console.warn("AI: provider rejected json_object, unconstrained call:", error2.message);
        response = await call();
      }
    }

    return response.choices[0].message.content || "";
  }

  /**
   * One turn of a conversation where the model may call `tools` (OpenAI's
   * format, which DeepSeek and the rest share). Returns its message as it
   * came: the caller runs the calls and sends both back. It is read as the
   * model writes it, so a long answer never times out; `onText` gets the text
   * so far, `onThinking` its reasoning if it sends it, `signal` stops it.
   */
  async chat({ messages, tools, model: which = null, signal, onText, onThinking, onUsage }: { messages: any[]; tools: any[]; model?: string | null; signal?: AbortSignal; onText?: (text: string) => void; onThinking?: (text: string) => void; onUsage?: (usage: { input: number; output: number; cached?: number }) => void }) {
    const settings = await this.getSettings(which);
    let counted = true;
    // What the plan lends is paid by turns; the next one waits for it to be written down.
    let paid: Promise<unknown> = Promise.resolve();
    const told = !settings.spend ? onUsage : (usage) => { paid = settings.spend(usage).catch((e) => console.error("[ai-included] not written down:", usage, e?.message || e)); onUsage?.(usage); };
    try { for (let attempt = 1; ; attempt++) {
      try {
        return await this.#read(settings, { messages, tools, signal, onText, onThinking, onUsage: told, counted });
      } catch (e) {
        signal?.throwIfAborted();
        // A provider that doesn't know how to count: asked again without it.
        if (counted && e?.status === 400 && /stream_options|include_usage/i.test(String(e?.message))) { counted = false; continue; }
        if ([400, 404, 415, 422].includes(e?.status) && /image|vision|multimodal|content.{0,20}(type|part|string)/i.test(String(e?.message)) && messages.some((m) => Array.isArray(m.content) && m.content.some((c) => c.type === "image_url"))) {
          throw new Error(__("The AI that answers can't look at pictures. Use a PDF with text, or another model that can."));
        }
        // The connection dropped: nothing was lost, the turn is asked again once.
        const dropped = e instanceof OpenAI.APIConnectionError || (!(e instanceof OpenAI.APIError) && /terminated|socket|network|ECONN|closed/i.test(String(e?.message)));
        if (attempt > 1 || !dropped) {
          // The provider's words are for whoever has the key.
          if (settings.included && (e instanceof OpenAI.APIError || dropped)) {
            console.error("[ai-included]", e?.message || e);
            throw new Error(__("The AI of your plan can't answer right now. Try again in a while."));
          }
          throw e;
        }
      }
    } } finally { await paid; }
  }

  async #read({ model, apiKey, baseURL, params }: Record<string, any>, { messages, tools, signal, onText, onThinking, onUsage, counted }) {
    const silence = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const alive = () => { clearTimeout(timer); timer = setTimeout(() => silence.abort(), SILENCE); };
    const client = new OpenAI({ apiKey, baseURL, timeout: SILENCE, maxRetries: 1 });
    const message: Record<string, any> = { role: "assistant", content: null };
    const calls: any[] = [];
    let usage: { input: number; output: number; cached?: number } | null = null;
    let answering = false;
    alive();
    try {
      const stream = await client.chat.completions.create({ model, messages, tools, ...params, ...(counted ? { stream_options: { include_usage: true } } : {}), stream: true } as OpenAI.ChatCompletionCreateParamsStreaming, { signal: AbortSignal.any([silence.signal, ...(signal ? [signal] : [])]) });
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
        // DeepSeek's name for it, and OpenRouter's.
        else if (delta.reasoning_content || delta.reasoning) onThinking?.(message.reasoning_content ?? message.reasoning);
      }
    } catch (e) {
      if (silence.signal.aborted) throw new Error(__("{0} stopped answering. Try again.", [model]));
      throw e;
    } finally {
      clearTimeout(timer);
      // Stopped or not told: about four characters per token.
      const size = (v: unknown) => Math.ceil(JSON.stringify(v).replace(/data:image[^"]+/g, PICTURE).length / 4);
      if (answering) onUsage?.(usage ?? { input: size(messages) + size(tools), output: size([message, calls]) });
    }
    // The stream of an aborted request just ends.
    signal?.throwIfAborted();
    if (silence.signal.aborted) throw new Error(__("{0} stopped answering. Try again.", [model]));
    const tool_calls = calls.filter(Boolean);
    if (!message.content && !tool_calls.length) throw new Error(__("{0} gave no answer. Try again.", [model]));
    return { ...message, ...(tool_calls.length ? { tool_calls } : {}) } as OpenAI.ChatCompletionMessage & Record<string, any>;
  }
}
