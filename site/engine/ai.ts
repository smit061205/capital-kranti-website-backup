// The engine's AI: free Gemma models first (decided 25 Oct: free, ₹0, and Gemma;
// never Anthropic, CLAUDE.md), and a paid Gemma only when every free one has failed (the user, 4 Nov: at most ₹30 a
// day, askPaid below); by two free routes, best first:
//   1. Google's own Gemini API with the paper's free AI Studio key (GOOGLE_AI_KEY):
//      its own free quota, so not the crowd's (added 26 Oct, after OpenRouter's
//      shared free Gemma was "rate-limited upstream" for five hours straight);
//   2. OpenRouter's free Gemma (OPENROUTER_API_KEY), shared by all its users.
// Which Gemmas each route has changes, so each run asks both for their list and
// keeps the ones the site's settings name first (site/lib/config.ts). A model is
// named "google:<id>" or by its OpenRouter id. Every request is counted against
// its route's daily allowance (shared with the hourly run's translations).
import type { NeonQueryFunction } from "@neondatabase/serverless";
import { WEBSITE } from "../lib/config.ts";
import { count } from "../lib/write.ts";

type Sql = NeonQueryFunction<false, false>;
const KEY = process.env.OPENROUTER_API_KEY ?? "";
const GOOGLE_KEY = process.env.GOOGLE_AI_KEY ?? "";
/** Groq's free plan (the user's key, 4 Nov), for the short English jobs: sorting the new items, "is this the same event?",
 *  the photo questions. They took the Gemmas' 16,000 tokens a minute from the writing and checking. */
const GROQ_KEY = process.env.GROQ_API_KEY ?? "";
const GROQ = "https://api.groq.com/openai/v1";
/** NVIDIA's free inference (the user's key, 5 Nov): Gemma 4 31B, the writers' own model, with no daily limit */
const NVIDIA_KEY = process.env.NVIDIA_API_KEY ?? "";
const NVIDIA = "https://integrate.api.nvidia.com/v1";
/** the longest answer NVIDIA is asked for (5 Nov: it answered 14 requests, then the first translation, which asks for up to
 *  20,000 tokens, set it aside for the day; a Gujarati story and its English and Hindi take well under this) */
const NVIDIA_MAX_OUT = 8192;
/** how long a long job (a story, its check, its translation) waits for NVIDIA (5 Nov: at 150 seconds some of its stories
 *  were cut off unfinished; the round's own end still comes first) */
const NVIDIA_LONG_S = 240;
/** what happens to a route (NVIDIA set aside, and why), for the round's log: engine/run.ts gives the log */
let note: (line: string) => void = () => {};
export const aiNotes = (f: (line: string) => void) => { note = f; };
const noted = new Set<number>();
/** how long NVIDIA took to answer this run, in seconds, and how many it didn't answer in time (5 Nov: about three answers
 *  a minute, well under its 40 a minute, so its speed is what to watch) */
const nvidiaSeconds: number[] = [];
let nvidiaLate = 0;
export function nvidiaTimes() {
  const t = [...nvidiaSeconds].sort((x, y) => x - y);
  return t.length || nvidiaLate ? { answers: t.length, late: nvidiaLate, median: t[Math.floor(t.length / 2)] ?? 0, slowest: t.at(-1) ?? 0 } : null;
}
const GOOGLE = "https://generativelanguage.googleapis.com/v1beta";
const isGoogle = (m: string) => m.startsWith("google:");
const isGroq = (m: string) => m.startsWith("groq:");
const isNvidia = (m: string) => m.startsWith("nvidia:");
/** the route a model is reached by: each has its own requests a minute */
const route = (m: string) => (isGoogle(m) ? "google" : isGroq(m) ? "groq" : isNvidia(m) ? "nvidia" : "openrouter");
/** extra length for Gemma's thinking, on top of the answer's own */
const GOOGLE_THINKING_ROOM = 8192;
/** how much each Gemma may think, as aiprobe.ts found it accepts (none = its default) */
const thinkingOf = (model: string) => WEBSITE.googleThinking[model.slice(7)] ?? null;
/** which daily allowance a model's requests count against */
const counter = (m: string) => (isGoogle(m) ? "ai_google" : isGroq(m) ? "ai_groq" : isNvidia(m) ? "ai_nvidia" : "ai_free");
/** The share of a day's allowance that may be used by now (India time): a twelfth at midnight, one more twenty-fourth
 *  with every hour, all of it from ten at night, so each hour has its own slice and the evening's news still has models
 *  to write it (11 Nov: OpenRouter's free 900 and the paid backup's ₹30 were gone by late afternoon, and from eight to
 *  midnight one or two stories an hour went up). */
export const dayShare = (now = Date.now()) => Math.min(1, (new Date(now + 5.5 * 3600_000).getUTCHours() + 2) / 24);
const ceiling = (m: string) => (isGoogle(m) ? WEBSITE.dailyGoogleRequests : isGroq(m) ? WEBSITE.dailyGroqRequests
  : isNvidia(m) ? WEBSITE.dailyNvidiaRequests : Math.round(WEBSITE.dailyFreeRequests * dayShare()));
/** the free routes allow 20-30 requests a minute, each its own */
const GAP_MS = 2500;
/** how long a Gemma has to answer before the next model is asked (4 Nov: 200 seconds, and a story's check sat three
 *  minutes on a Gemma that never answered while the round's time went) */
const GEMMA_S = 90;

/** A Gemma's free tokens a minute on Google (AI Studio, 29 Oct: 16,000), counted on what is sent: each request waits for its
 *  share instead of being sent with others at once (5 Nov: five stories sent to two Gemmas together were refused, and a
 *  refused Gemma rested a minute) */
const GEMMA_TPM = 16_000 * 0.9;
/** the longest a request waits for a Gemma's minute before the next model is asked */
const GEMMA_WAIT_MS = 40_000;
/** what a request's text comes to in Gemma's tokens, on the safe side: Indian letters two to a token, others three and a half */
const tokensOf = (text: string) => {
  const indic = (text.match(/[\u0900-\u0DFF]/g) ?? []).length;
  return Math.ceil(indic / 2 + (text.length - indic) / 3.5);
};
/** each Gemma's requests of the last minute (and those waiting their turn): when, and how many tokens */
const sent = new Map<string, { at: number; n: number }[]>();
/** The soonest a request of `n` tokens fits in a Gemma's minute, booked for it; -1 when it won't fit within the wait. */
function gemmaSlot(model: string, n: number): number {
  const now = Date.now();
  const list = (sent.get(model) ?? []).filter((x) => x.at > now - 60_000);
  sent.set(model, list);
  if (n > GEMMA_TPM) return list.length ? -1 : now;
  // every minute the request falls in has room for it: the one ending as it's sent, and those ending at a later booking
  const used = (end: number) => list.filter((x) => x.at > end - 60_000 && x.at <= end).reduce((a, x) => a + x.n, 0);
  const fits = (t: number) => [t, ...list.map((x) => x.at).filter((e) => e > t && e < t + 60_000)].every((end) => used(end) + n <= GEMMA_TPM);
  const at = [now, ...list.map((x) => x.at + 60_001)].filter((t) => t >= now).sort((a, b) => a - b).find(fits);
  if (at === undefined || at - now > GEMMA_WAIT_MS || at > stopAt - 30_000) return -1;
  list.push({ at, n });
  return at;
}

let models: string[] | null = null;
const last: Record<string, number> = {};
let usedThisRun = 0;
export const aiUsed = () => usedThisRun;
/** Free models are shared by everyone: one its provider says is busy ("temporarily
 * rate-limited upstream", 25 Oct: both Gemma models for half an hour) is set
 * aside for the rest of the run, not retried, and the next one is asked. */
const resting = new Map<string, number>();
/** When the round's time is up (engine/run.ts sets it): no request runs past it, and none starts within five seconds of
 *  it (4 Nov: a story begun before the writing's deadline waited 200 seconds on a slow Gemma, the round ran past its
 *  13-minute stop, and its last steps were lost). */
let stopAt = Infinity;
export const stopAiAt = (t: number) => { stopAt = t; };
const left = () => stopAt - Date.now();
const within = (seconds: number) => Math.max(1, Math.min(seconds, Math.floor(left() / 1000)));
const late = () => new Response("the round's time is up", { status: 504 });
const REST_MS = 3 * 60_000;
export const restingModels = () => [...resting.keys()];

/** One request to Google, once, its answer returned in OpenRouter's shape. Gemma
 * on the Gemini API takes no system instruction and no JSON mode, so the
 * instructions lead the prompt and the JSON is read from the text. */
async function callGoogle(model: string, a: { system: string; user: string; temperature: number; maxTokens: number }, seconds: number): Promise<Response> {
  if (left() < 5000) return late();
  seconds = within(seconds);
  try {
    const res = await fetch(`${GOOGLE}/models/${model.slice(7)}:generateContent`, {
      method: "POST", signal: AbortSignal.timeout(seconds * 1000),
      headers: { "x-goog-api-key": GOOGLE_KEY, "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: `${a.system}\n\n---\n\n${a.user}` }] }],
        // Gemma 4 thinks before it answers, and its thinking counts against the length: room for both,
        // and the thinking kept short where the model takes the setting (26 Oct: 3,500 tokens went on
        // thinking and the answer came back empty)
        generationConfig: { temperature: a.temperature, maxOutputTokens: a.maxTokens + GOOGLE_THINKING_ROOM,
                            ...(thinkingOf(model) ? { thinkingConfig: thinkingOf(model) } : {}) },
      }),
    });
    const text = await res.text();
    if (!res.ok) return new Response(text, { status: res.status });
    const g = JSON.parse(text) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[] };
    const c = g.candidates?.[0];
    const content = (c?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join("");
    return new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason: c?.finishReason?.toLowerCase() }] }), { status: 200 });
  } catch (e) {
    return new Response(`no answer in ${seconds}s (${e instanceof Error ? e.message : e})`, { status: 504 });
  }
}

/** One request, once: no retrying here (the caller moves to the next model). OpenRouter's, Groq's or NVIDIA's (the same shape). */
async function call(model: string, body: Record<string, unknown>, seconds: number): Promise<Response> {
  if (left() < 5000) return late();
  seconds = within(seconds);
  const began = Date.now();
  try {
    const res = isNvidia(model)
      ? await fetch(`${NVIDIA}/chat/completions`, {
          method: "POST", signal: AbortSignal.timeout(seconds * 1000),
          headers: { authorization: `Bearer ${NVIDIA_KEY}`, "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({ model: model.slice(7), ...body }),
        })
      : isGroq(model)
      ? await fetch(`${GROQ}/chat/completions`, {
          method: "POST", signal: AbortSignal.timeout(seconds * 1000),
          headers: { authorization: `Bearer ${GROQ_KEY}`, "content-type": "application/json" },
          body: JSON.stringify({ model: model.slice(5), ...body }),
        })
      : await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST", signal: AbortSignal.timeout(seconds * 1000),
      headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json", "http-referer": WEBSITE.url, "x-title": "Capital Kranti website" },
      body: JSON.stringify({ model, ...body }),
    });
    const text = await res.text();
    if (isNvidia(model) && res.ok) nvidiaSeconds.push(Math.round((Date.now() - began) / 1000));
    return new Response(text, { status: res.status });
  } catch (e) {
    if (isNvidia(model)) nvidiaLate++;
    return new Response(`no answer in ${seconds}s (${e instanceof Error ? e.message : e})`, { status: 504 });
  }
}

/** Google's Gemmas for this key, the site's named ones first, then other big enough ones. */
async function googleModels(): Promise<string[]> {
  if (!GOOGLE_KEY) return [];
  try {
    const res = await fetch(`${GOOGLE}/models?pageSize=200`, { headers: { "x-goog-api-key": GOOGLE_KEY }, signal: AbortSignal.timeout(20_000) });
    const all = ((await res.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] }).models ?? [];
    const ids = all.filter((m) => /gemma/i.test(m.name) && (m.supportedGenerationMethods ?? []).includes("generateContent")).map((m) => m.name.replace(/^models\//, ""));
    const big = (id: string) => Number(id.match(/(\d+)b/)?.[1] ?? 0) >= 12;
    const named = WEBSITE.googleModels.filter((id) => ids.includes(id));
    return [...named, ...ids.filter((id) => !named.includes(id) && big(id))].slice(0, 4).map((id) => `google:${id}`);
  } catch {
    return WEBSITE.googleModels.map((id) => `google:${id}`);
  }
}

/** Groq's models for this key, the site's named ones in their order (a model Groq has retired is passed over). */
let groq: string[] | null = null;
export async function groqModels(): Promise<string[]> {
  if (groq) return groq;
  if (!GROQ_KEY) return (groq = []);
  try {
    const res = await fetch(`${GROQ}/models`, { headers: { authorization: `Bearer ${GROQ_KEY}` }, signal: AbortSignal.timeout(20_000) });
    const ids = new Set((((await res.json()) as { data?: { id: string }[] }).data ?? []).map((m) => m.id));
    groq = WEBSITE.groqModels.filter((id) => ids.has(id)).map((id) => `groq:${id}`);
  } catch {
    groq = WEBSITE.groqModels.map((id) => `groq:${id}`);
  }
  return groq;
}

/** The free models to use, best first: Google's (the paper's own quota), then
 * OpenRouter's free ones (never a paid one: the id ends ":free" and its price is 0). */
export async function freeModels(): Promise<string[]> {
  if (models) return models;
  const google = await googleModels();
  const named = [...WEBSITE.freeModels];
  try {
    const res = await fetch("https://openrouter.ai/api/v1/models", { signal: AbortSignal.timeout(20_000) });
    const all = ((await res.json()) as { data: { id: string; context_length?: number; pricing?: { prompt?: string; completion?: string } }[] }).data;
    const free = all.filter((m) => m.id.endsWith(":free") && Number(m.pricing?.prompt ?? 1) === 0 && Number(m.pricing?.completion ?? 1) === 0);
    const ids = new Set(free.map((m) => m.id));
    // Gemma only (the user's choice, 25 Oct)
    const others = free.filter((m) => !named.includes(m.id) && /gemma/i.test(m.id) && (m.context_length ?? 0) >= 16_000)
      .sort((a, b) => (b.context_length ?? 0) - (a.context_length ?? 0)).map((m) => m.id);
    models = [...named.filter((id) => ids.has(id)), ...others].slice(0, 10);
  } catch {
    models = named;
  }
  models = models.filter((m) => /gemma/i.test(m));
  if (!models.length) models = named;
  if (!KEY) models = [];
  // NVIDIA's Gemma first: no daily limit, so Google's and OpenRouter's are kept for when it's busy, and the checker (the
  // second model) is Google's, a different route from the writer's
  const nvidia = NVIDIA_KEY ? WEBSITE.nvidiaModels.map((id) => `nvidia:${id}`) : [];
  models = [...nvidia, ...google, ...models];
  return models;
}

export interface Ask {
  system: string;
  user: string;
  /** "writer" starts from the first model; "checker" from the second, so a
   * story is checked by a different model from the one that wrote it */
  role?: "writer" | "checker";
  /** a model to avoid (the one that wrote what's being checked) */
  avoid?: string;
  /** ask only this model (aiprobe.ts) */
  only?: string;
  /** a short English job: Groq's models first, the Gemmas after */
  small?: boolean;
  temperature?: number;
  maxTokens?: number;
}
export type AiResult<T> = { ok: true; value: T; model: string } | { ok: false; why: string; stop?: boolean; busy?: boolean };

/** One JSON answer: from the free models, tried in order until one gives valid JSON that `check` accepts; when none
 *  does, from the paid backup, within its day's rupees. */
export async function askJson<T>(sql: Sql | null, a: Ask, check: (v: unknown) => T | null,
  /** another free try when every free model has failed, before the paid one (Gemini, for the news's writing and checking) */
  also?: (failed: AiResult<T>) => Promise<AiResult<T> | null>): Promise<AiResult<T>> {
  const free = await askFree(sql, a, check);
  if (free.ok || a.only || !sql) return free;
  const more = also && await also(free);
  if (more?.ok) return more;
  const paid = await askPaid(sql, { system: a.system, user: a.user, temperature: a.temperature ?? 0.2, maxTokens: a.maxTokens ?? 3000 }, check, a.small);
  if (!paid) return free;
  return paid.ok ? paid : { ...free, why: `${free.why} | ${paid.why}` };
}

async function askFree<T>(sql: Sql | null, a: Ask, check: (v: unknown) => T | null): Promise<AiResult<T>> {
  if (!KEY && !GOOGLE_KEY && !GROQ_KEY && !NVIDIA_KEY) return { ok: false, why: "no GOOGLE_AI_KEY or OPENROUTER_API_KEY", stop: true };
  const list = await freeModels();
  const fast = await groqModels();
  // the checker starts from the second model of the best route, so it differs from the writer; Groq's last, when every
  // Gemma is busy (never for the writing or the translations: their Gujarati and Hindi stay the Gemmas' and Gemini's)
  const order = a.only ? [a.only] : a.small ? [...fast, ...list]
    : a.role === "checker" ? [...(list.length > 1 ? [list[1], list[0], ...list.slice(2)] : list), ...fast] : list;
  const whys: string[] = [];
  let why = "no free model answered";
  // every Gemma busy: wait for the first to rest (up to 90 s), else give up for this run
  const soonest = Math.min(...order.map((m) => resting.get(m) ?? 0));
  if (soonest > Date.now() && soonest - Date.now() <= 90_000 && soonest < stopAt - 30_000 && order.every((m) => (resting.get(m) ?? 0) > Date.now())) {
    await new Promise((r) => setTimeout(r, soonest - Date.now()));
  }
  const awake = order.filter((m) => (resting.get(m) ?? 0) < Date.now());
  // the model to avoid (the writer) only as the last resort: a check by the same model is better than none
  const tryList = [...awake.filter((m) => m !== a.avoid), ...(a.avoid && awake.includes(a.avoid) ? [a.avoid] : [])];
  if (!tryList.length) return { ok: false, why: "every free model is busy for now", busy: true };
  for (const model of tryList) {
    // a route whose day's allowance is used up is skipped; when every route is, the run's AI stops
    if (sql && (await count(sql, counter(model), 0)) >= ceiling(model)) {
      whys.push(`${model}: its route's free requests for today are used up`);
      if (await aiLeft(sql) <= 0) return { ok: false, why: "the day's free AI requests are used up", stop: true };
      continue;
    }
    // a Gemma's minute already spoken for: the next model, or the paid one
    const booked = isGoogle(model) ? gemmaSlot(model, tokensOf(a.system + a.user)) : Date.now();
    if (booked < 0) { whys.push(`${model}: 429 its minute's tokens are spoken for`); continue; }
    // each request its own slot, also when several ask at once (4 Nov: the round's steps and stories side by side)
    const at = Math.max(booked, (last[route(model)] ?? 0) + GAP_MS);
    last[route(model)] = at;
    if (at > Date.now()) await new Promise((r) => setTimeout(r, at - Date.now()));
    usedThisRun++;
    if (sql) await count(sql, counter(model));
    let res = isGoogle(model)
      ? await callGoogle(model, { system: a.system, user: a.user, temperature: a.temperature ?? 0.2, maxTokens: a.maxTokens ?? 3000 }, GEMMA_S)
      : isNvidia(model)
      // NVIDIA's: the plain request (it takes neither OpenRouter's thinking setting nor, for every model, a JSON mode)
      ? await call(model, { temperature: a.temperature ?? 0.2, max_tokens: Math.min(a.maxTokens ?? 3000, NVIDIA_MAX_OUT),
          messages: [{ role: "system", content: a.system }, { role: "user", content: a.user }] }, (a.maxTokens ?? 3000) > 4000 ? NVIDIA_LONG_S : 60)
      : await call(model, {
      temperature: a.temperature ?? 0.2, max_tokens: a.maxTokens ?? 3000, response_format: { type: "json_object" },
      // thinking models spend their tokens thinking first: keep it short so the answer fits (Groq names it its own way,
      // and only for the models that think)
      ...(isGroq(model) ? (/gpt-oss/.test(model) ? { reasoning_effort: "low" } : {}) : { reasoning: { effort: "low", exclude: true } }),
      messages: [{ role: "system", content: a.system }, { role: "user", content: a.user }],
    }, isGroq(model) ? 60 : 120);
    // Google's "Internal error" (500) means try again: once, after a few seconds (26 Oct: most were passing)
    if (isGoogle(model) && res.status === 500) {
      await new Promise((r) => setTimeout(r, 4000));
      if (sql) await count(sql, counter(model));
      usedThisRun++;
      res = await callGoogle(model, { system: a.system, user: a.user, temperature: a.temperature ?? 0.2, maxTokens: a.maxTokens ?? 3000 }, GEMMA_S);
    }
    if (!res.ok) {
      const said = await res.text();
      why = `${model}: ${res.status} ${said.slice(0, 160)}`;
      whys.push(why);
      // a day's allowance used up (OpenRouter's account, a Google model's per-day quota, Groq's tokens per day): that model
      // rests till tomorrow (4 Nov: read from the first 160 letters, Groq's "tokens per day" was cut to "tokens per d" and
      // its spent model was asked again every minute)
      if (res.status === 429 && /per[- ]?day|free-models-per-day|PerDay|\(RPD\)|\(TPD\)/i.test(said)) { resting.set(model, Date.now() + 24 * 3600_000); continue; }
      // busy, gone, or too slow: set aside for a while, ask the next
      // ("rate-limited upstream" asks to retry shortly: a minute; anything else longer)
      if ([404, 408, 429, 500, 502, 503, 504].includes(res.status)) resting.set(model, Date.now() + (res.status === 429 || res.status === 500 ? 60_000 : REST_MS));
      // a model its provider has retired (27 Nov: NVIDIA's Gemma 4 31B answered 410 "reached its end of life" from 24 Nov,
      // and was asked about 6,000 times a day): not asked again today
      if (res.status === 410) resting.set(model, Date.now() + 24 * 3600_000);
      // NVIDIA refusing the key: not asked again today; refusing a request: set aside a quarter of an hour (5 Nov: one refusal
      // set it aside for the day, the round's log didn't say why)
      if (isNvidia(model)) {
        const off = [401, 403].includes(res.status) ? 24 * 3600_000 : [400, 422].includes(res.status) ? 15 * 60_000 : 0;
        if (off) resting.set(model, Date.now() + off);
        // a busy minute (429) isn't news; anything else is, once per kind of answer
        if (res.status !== 429 && !noted.has(res.status)) {
          noted.add(res.status);
          const mins = Math.round(((resting.get(model) ?? Date.now()) - Date.now()) / 60_000);
          note(`NVIDIA: ${res.status} ${said.slice(0, 200).replace(/\s+/g, " ")}${mins > 0 ? `; set aside ${mins} min` : ""}`);
        }
      }
      continue;
    }
    const answer = (await res.json().catch(() => ({}))) as { choices?: { message?: { content?: string }; finish_reason?: string }[] };
    const text = answer.choices?.[0]?.message?.content ?? "";
    const parsed = readJson(text);
    if (parsed === undefined) {
      why = `${model}: not the JSON asked for (${text.length} chars${answer.choices?.[0]?.finish_reason ? `, ${answer.choices[0].finish_reason}` : ""}): ${text.slice(0, 80).replace(/\s+/g, " ")}`;
      whys.push(why);
      continue;
    }
    const value = check(parsed);
    if (value !== null) return { ok: true, value, model };
    why = `${model}: JSON without what was asked for`;
    whys.push(why);
  }
  // nothing but busy, used-up or missing models: try again later, it's not the story's fault (24 Nov: "its route's free
  // requests for today are used up" counted as the story's failure, and good events were dropped after three of those)
  const busy = whys.length > 0 && whys.every((w) => /: (404|408|410|429|500|502|503|504) |free requests for today are used up/.test(w));
  return { ok: false, why: whys.join(" | ") || why, busy };
}

/** Gemini on Google's free tier, for Aavtikal's long explainers and the news's writing (the user's choice, 29 Oct, 1 Nov), counted
 * apart from Gemma's. Each model has its own daily allowance (AI Studio, 29 Oct: 20 for each Flash, 500
 * for each Flash Lite), so a pool's models are used in order: the first until its allowance is used, then
 * the next. "writer" writes the articles; "lite" translates them (Gemma's 16,000 tokens a minute is too
 * little for a 2,500-word article). Unlike Gemma, Gemini takes a system instruction and a JSON mode. */
export type GeminiPool = "writer" | "lite";
let geminiIds: string[] | null = null;
async function geminiModels(pool: GeminiPool): Promise<{ id: string; daily: number }[]> {
  if (!GOOGLE_KEY) return [];
  if (!geminiIds) {
    try {
      const res = await fetch(`${GOOGLE}/models?pageSize=200`, { headers: { "x-goog-api-key": GOOGLE_KEY }, signal: AbortSignal.timeout(20_000) });
      geminiIds = (((await res.json()) as { models?: { name: string }[] }).models ?? []).map((m) => m.name.replace(/^models\//, ""));
    } catch { return []; }
  }
  const has = geminiIds;
  // a model under its exact name, else under a longer one (29 Oct: 3 Flash is listed as "gemini-3-flash-preview" or the like
  // and went unused all day); never a speech, picture or live variant
  const named = (id: string) => has.includes(id) ? id
    : has.filter((h) => h.startsWith(`${id}-`) && !/lite|tts|image|live|audio|thinking|exp/i.test(h.slice(id.length))).sort()[0];
  return WEBSITE.gemini[pool].flatMap((m) => { const id = named(m.id); return id ? [{ ...m, id }] : []; });
}
/** a model this run found used up (Google said 429 before our count did: its day ends at midnight in California) */
const spent = new Set<string>();
/** Google's free day ends at midnight in California (12:30 pm in India), so each model's count is kept by that day */
const googleDay = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
const geminiCounter = (id: string) => `ai_gemini:${id}:${googleDay()}`;
/** a model's requests in Google's day so far (its count may fall on two of India's days) */
const geminiUsed = async (sql: Sql, id: string) =>
  Number((await sql.query(`select coalesce(sum(n), 0)::int as n from usage where kind = $1`, [geminiCounter(id)]))[0]?.n ?? 0);
/** a model's day for the engine: Flash Lite's last requests are kept for readers' questions (WEBSITE.gemini.askReserve) */
const engineDaily = (pool: GeminiPool, daily: number) => daily - (pool === "lite" ? WEBSITE.gemini.askReserve : 0);
async function geminiNext(sql: Sql, pool: GeminiPool, busy?: Set<string>): Promise<string | null> {
  for (const m of await geminiModels(pool)) {
    if (!spent.has(m.id) && !busy?.has(m.id) && (await geminiUsed(sql, m.id)) < engineDaily(pool, m.daily)) return m.id;
  }
  return null;
}
/** how many of a pool's requests are left today */
export async function geminiRemaining(sql: Sql, pool: GeminiPool): Promise<number> {
  let n = 0;
  for (const m of await geminiModels(pool)) if (!spent.has(m.id)) n += Math.max(0, engineDaily(pool, m.daily) - (await geminiUsed(sql, m.id)));
  return n;
}
/** whether a pool has a request left today */
export const geminiLeft = async (sql: Sql, pool: GeminiPool) => (await geminiNext(sql, pool)) !== null;

/** o.wait false: no minute's wait when every model is busy, and o.timeoutMs a shorter limit per request, for the news
 *  engine, whose rounds have a few minutes (29 Oct: waits for Flash Lite, shared with the desk, ran its rounds past their time) */
/** A picture shown to Gemini (it sees images; Aavtikal's covers, 30 Oct): a line naming it, then the picture as a JPEG. */
export interface GeminiImage { label: string; jpeg: string }

export async function askGemini<T>(sql: Sql, pool: GeminiPool, a: { system: string; user: string; maxTokens?: number; temperature?: number; images?: GeminiImage[] }, check: (v: unknown) => T | null,
  o: { wait?: boolean; timeoutMs?: number } = {}): Promise<AiResult<T>> {
  const free = await askGeminiFree(sql, pool, a, check, o);
  // the photo questions (Instagram's cards, Aavtikal's covers) go to the paid Gemma, which sees pictures too, when Gemini
  // is busy or its day is used up; the long writing doesn't
  if (free.ok || !a.images?.length || !(free.busy || free.stop)) return free;
  const paid = await askPaid(sql, { system: a.system, user: a.user, temperature: a.temperature ?? 0.2, maxTokens: Math.min(a.maxTokens ?? 2000, 4000), images: a.images }, check);
  if (!paid) return free;
  return paid.ok ? paid : { ...free, why: `${free.why} | ${paid.why}` };
}

async function askGeminiFree<T>(sql: Sql, pool: GeminiPool, a: { system: string; user: string; maxTokens?: number; temperature?: number; images?: GeminiImage[] }, check: (v: unknown) => T | null,
  o: { wait?: boolean; timeoutMs?: number } = {}): Promise<AiResult<T>> {
  if (!(await geminiModels(pool)).length) return { ok: false, why: `no Gemini ${pool} model for this key`, stop: true };
  // a model Google says is too busy right now ("high demand", 29 Oct) is set aside for this request and the next one
  // asked; when all are busy, once more after a minute
  const busy = new Set<string>();
  let lastBusy = "";
  for (;;) {
    let model = await geminiNext(sql, pool, busy);
    if (!model && busy.size && o.wait !== false && !lastBusy.startsWith("waited") && left() > 120_000) {
      lastBusy = `waited; ${lastBusy}`;
      busy.clear();
      await new Promise((r) => setTimeout(r, 60_000));
      model = await geminiNext(sql, pool, busy);
    }
    if (!model && busy.size) return { ok: false, why: `every Gemini ${pool} model is busy (${lastBusy.slice(0, 160)})`, busy: true };
    if (!model) return { ok: false, why: `Gemini's free ${pool} requests for today are used up`, stop: true };
    if (left() < 5000) return { ok: false, why: "the round's time is up", busy: true };
    await count(sql, geminiCounter(model));
    usedThisRun++;
    try {
      const res = await fetch(`${GOOGLE}/models/${model}:generateContent`, {
        method: "POST", signal: AbortSignal.timeout(Math.max(1000, Math.min(o.timeoutMs ?? 300_000, left()))),
        headers: { "x-goog-api-key": GOOGLE_KEY, "content-type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: a.system }] },
          contents: [{ role: "user", parts: [{ text: a.user }, ...(a.images ?? []).flatMap((i) => [{ text: i.label }, { inlineData: { mimeType: "image/jpeg", data: i.jpeg } }])] }],
          generationConfig: { temperature: a.temperature ?? 0.4, maxOutputTokens: a.maxTokens ?? 48_000, responseMimeType: "application/json" },
        }),
      });
      const text = await res.text();
      // this model's day is used up: the next one in the pool
      if (res.status === 429 && /per ?day|PerDay|daily/i.test(text)) { spent.add(model); continue; }
      // a model the key lists but Google won't serve (29 Oct: "gemini-2.5-flash is no longer available to new users"): the next one
      if (res.status === 403 || res.status === 404) { spent.add(model); await count(sql, geminiCounter(model), -1); continue; }
      // a busy answer wrote nothing: not counted against the day (29 Oct: Google's busy spells used up the day's count)
      if ([500, 503, 504].includes(res.status)) await count(sql, geminiCounter(model), -1);
      if ([429, 500, 503, 504].includes(res.status)) { busy.add(model); lastBusy = `${lastBusy.startsWith("waited") ? "waited; " : ""}${model}: ${res.status}`; continue; }
      if (!res.ok) return { ok: false, why: `${model}: ${res.status} ${text.slice(0, 200)}` };
      const g = JSON.parse(text) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[] };
      const c = g.candidates?.[0];
      const out = (c?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join("");
      const parsed = readJson(out);
      if (parsed === undefined) return { ok: false, why: `${model}: not JSON (${out.length} chars, ${c?.finishReason ?? "?"})` };
      const value = check(parsed);
      return value === null ? { ok: false, why: `${model}: JSON without what was asked for` } : { ok: true, value, model: `google:${model}` };
    } catch (e) {
      busy.add(model);
      lastBusy = `${lastBusy.startsWith("waited") ? "waited; " : ""}${model}: ${e instanceof Error ? e.message : e}`;
    }
  }
}

// ---- the paid backup (the user, 4 Nov): Gemma 4 26B on OpenRouter, the same model as the free ones, asked only when
// every free one has failed. What each answer cost (OpenRouter says, in dollars) is added up in paise by the day; at the
// day's rupees it stops till midnight, and the short sorting jobs stop at half, so the stories' writing and checking and
// Instagram's photos have the rest. OpenRouter's credit is paid ahead, so it can't spend more than is there.

const PAID = "paid_paise";
const PAID_THINKING_ROOM = 2048;
/** the paid backup's rupees spent today */
export const paidToday = async (sql: Sql) => (await count(sql, PAID, 0)) / 100;
let paidOff = "";

async function askPaid<T>(sql: Sql, a: { system: string; user: string; temperature: number; maxTokens: number; images?: GeminiImage[] },
  check: (v: unknown) => T | null, small = false): Promise<AiResult<T> | null> {
  if (!KEY || paidOff) return null;
  const cap = WEBSITE.paidDailyRupees * (small ? 0.5 : 1) * dayShare();
  if ((await paidToday(sql)) >= cap) return null;
  if (left() < 10_000) return null;
  const content = a.images?.length
    ? [{ type: "text", text: a.user }, ...a.images.flatMap((i) => [{ type: "text", text: i.label }, { type: "image_url", image_url: { url: `data:image/jpeg;base64,${i.jpeg}` } }])]
    : a.user;
  const model = `paid:${WEBSITE.paidModel}`;
  // a second try on another provider when the first answered nothing or not in time (4 Nov: sorted by price, the
  // cheapest provider sent back empty answers and others took over two minutes)
  const avoid: string[] = [], whys: string[] = [];
  for (let tries = 0; tries < 2 && left() > 30_000; tries++) {
    await count(sql, "ai_paid");
    usedThisRun++;
    const res = await call(WEBSITE.paidModel, {
      // a little room for Gemma's thinking on top of the answer, as little thinking as it takes (5 Nov: 8,000 tokens of room
      // and a provider sent back 50,000 letters of nothing, paid for)
      temperature: a.temperature, max_tokens: a.maxTokens + PAID_THINKING_ROOM, response_format: { type: "json_object" },
      // its thinking sent back too, as some providers put the whole answer there
      reasoning: { effort: "minimal" }, usage: { include: true },
      // the fastest of the providers under the price cap (5 Nov: the fastest at up to $0.15 and $0.40 cost twice what the
      // cheap ones ask; the cheapest of all sent back empty answers; the cheap ones asked in a fixed order left the stories'
      // writing unanswered after a minute, five times in a round)
      provider: { sort: "throughput", max_price: WEBSITE.paidMaxPrice, ignore: [...WEBSITE.paidAvoid, ...avoid] },
      messages: [{ role: "system", content: a.system }, { role: "user", content }],
    }, a.maxTokens > 4000 ? 90 : 30);
    if (!res.ok) {
      const why = `${model}: ${res.status} ${(await res.text()).slice(0, 160)}`;
      // no credit left (402), or the key may not spend: no more paid asks this run
      if (res.status === 401 || res.status === 402 || res.status === 403) { paidOff = why; return { ok: false, why }; }
      whys.push(why);
      continue;
    }
    const answer = (await res.json().catch(() => ({}))) as { provider?: string;
      choices?: { message?: { content?: string; reasoning?: string }; finish_reason?: string }[];
      usage?: { cost?: number; prompt_tokens?: number; completion_tokens?: number } };
    // its cost: OpenRouter's own figure, else the tokens at the most it may ask
    const u = answer.usage ?? {};
    const dollars = typeof u.cost === "number" ? u.cost
      : ((u.prompt_tokens ?? 4000) * WEBSITE.paidMaxPrice.prompt + (u.completion_tokens ?? 1000) * WEBSITE.paidMaxPrice.completion) / 1e6;
    await count(sql, PAID, Math.max(1, Math.ceil(dollars * WEBSITE.rupeesPerDollar * 100)));
    const msg = answer.choices?.[0]?.message ?? {};
    const text = msg.content?.trim() ? msg.content : (msg.reasoning ?? "");
    const parsed = readJson(text);
    const by = answer.provider ? ` (${answer.provider})` : "";
    if (parsed === undefined) {
      whys.push(`${model}${by}: not the JSON asked for (${text.length} chars, ${answer.choices?.[0]?.finish_reason ?? "?"}): ${text.slice(0, 80).replace(/\s+/g, " ")}`);
      // OpenRouter names a provider "Io Net"; its slug is io-net
      if (answer.provider) avoid.push(answer.provider.toLowerCase().replace(/\s+/g, "-"));
      continue;
    }
    const value = check(parsed);
    return value === null ? { ok: false, why: `${model}${by}: JSON without what was asked for` } : { ok: true, value, model };
  }
  return whys.length ? { ok: false, why: whys.join(" | ") } : null;
}

/** Free requests left today, over the routes this run has. */
export async function aiLeft(sql: Sql): Promise<number> {
  const google = GOOGLE_KEY ? Math.max(0, WEBSITE.dailyGoogleRequests - (await count(sql, "ai_google", 0))) : 0;
  const open = KEY ? Math.max(0, WEBSITE.dailyFreeRequests - (await count(sql, "ai_free", 0))) : 0;
  const nvidia = NVIDIA_KEY ? Math.max(0, WEBSITE.dailyNvidiaRequests - (await count(sql, "ai_nvidia", 0))) : 0;
  return google + open + nvidia;
}

/** The JSON in a model's answer: the whole of it, or inside a code fence, or
 * the outermost braces; a list cut off part-way is closed after its last
 * complete entry (a long answer that hit its length). Undefined if none. */
/** JSON with the slips models make in long texts mended: a line break or tab written raw inside a string, and a
 *  quotation mark inside a string left unescaped (one not followed by what may follow a string's end: , } ] :). */
export function repairJson(t: string): string {
  let out = "", inside = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (!inside) { out += c; if (c === '"') inside = true; continue; }
    if (c === "\\") { out += c + (t[i + 1] ?? ""); i++; continue; }
    if (c === '"') {
      const next = t.slice(i + 1).match(/^\s*(.)/)?.[1];
      if (next === undefined || ",}]:".includes(next)) { out += c; inside = false; } else out += '\\"';
      continue;
    }
    out += c === "\n" ? "\\n" : c === "\r" ? "" : c === "\t" ? "\\t" : c;
  }
  return out;
}

export function readJson(text: string): unknown {
  const tries: string[] = [];
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) tries.push(fence[1]);
  const start = text.indexOf("{");
  if (start >= 0) tries.push(text.slice(start, text.lastIndexOf("}") + 1), text.slice(start));
  for (const t of tries) {
    try { return JSON.parse(t); } catch { /* next */ }
  }
  // a long answer with a slip in it (29 Oct, Gemini Flash: "not JSON" for a whole article): repaired and read again
  if (start >= 0) {
    try { return JSON.parse(repairJson(text.slice(start, text.lastIndexOf("}") + 1))); } catch { /* cut off? */ }
  }
  // cut off: keep everything up to the last complete "}," inside the first list, then close it
  if (start >= 0) {
    const body = text.slice(start);
    const list = body.indexOf("[");
    for (let end = body.lastIndexOf("}"); end > list && list >= 0; end = body.lastIndexOf("}", end - 1)) {
      try { return JSON.parse(`${body.slice(0, end + 1)}]}`); } catch { /* shorter */ }
    }
  }
  return undefined;
}
