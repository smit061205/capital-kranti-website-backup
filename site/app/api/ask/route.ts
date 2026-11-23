// "Ask the newsroom" (lib/ask.ts): a reader's question, answered as it is written (the Vercel AI SDK's UI message
// stream, read by components/Ask.tsx with useChat), from the paper's own stories, which come first as the answer's
// sources. Only from the site's own pages (no one else's app uses the paper's free AI), at most ASK.perReader questions
// a day for one reader and ASK.day for the site. Free models only (MODELS below), never the paid backup.
import { createHash } from "node:crypto";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createUIMessageStream, createUIMessageStreamResponse, streamText, type ModelMessage, type UIMessage } from "ai";
import { ASK, promptFor, storiesFor, storyUrl } from "@/lib/ask.ts";
import { db } from "@/lib/db.ts";
import { WEBSITE } from "@/lib/config.ts";
import { words } from "@/components/cards.tsx";
import { count } from "@/lib/write.ts";
import type { Lang } from "@/lib/types.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SORRY: Record<Lang, { busy: string; limit: string; failed: string; list: string }> = {
  gu: { busy: "આજે પ્રશ્નો ઘણા આવ્યા છે; કાલે ફરી પૂછજો.", limit: "આજના તમારા પ્રશ્નો પૂરા થયા; કાલે ફરી પૂછજો.", failed: "હમણાં જવાબ આપી શકાતો નથી; થોડી વાર પછી ફરી પૂછો.",
        list: "હમણાં જવાબ લખી શકાયો નહીં (AI વ્યસ્ત છે). તમારા પ્રશ્નને લગતા અમારા સમાચાર નીચે છે; થોડી વાર પછી ફરી પૂછી શકો." },
  en: { busy: "Many questions came in today; please ask again tomorrow.", limit: "You've asked today's questions; please ask again tomorrow.", failed: "The answer couldn't be written just now; please try again in a little while.",
        list: "The answer couldn't be written just now (the AI is busy). Our stories on your question are below; you can ask again in a little while." },
  hi: { busy: "आज बहुत प्रश्न आए हैं; कल फिर पूछिए।", limit: "आज के आपके प्रश्न पूरे हुए; कल फिर पूछिए।", failed: "अभी उत्तर नहीं दिया जा सका; थोड़ी देर बाद फिर पूछिए।",
        list: "अभी उत्तर नहीं लिखा जा सका (AI व्यस्त है)। आपके प्रश्न से जुड़े हमारे समाचार नीचे हैं; थोड़ी देर बाद फिर पूछ सकते हैं।" },
};

const textOf = (m: UIMessage) => m.parts.map((p) => (p.type === "text" ? p.text : "")).join("").trim();
const why = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/\s+/g, " ").slice(0, 240);
/** Google's free day ends at midnight in California; the engine counts each Gemini's requests by it (engine/ai.ts) */
const googleDay = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
const indiaDay = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

/** a short answer that isn't the model's: the same stream, so the page shows it like any answer */
const say = (text: string) => createUIMessageStreamResponse({
  stream: createUIMessageStream({ execute: ({ writer }) => {
    writer.write({ type: "start" });
    writer.write({ type: "text-start", id: "t" });
    writer.write({ type: "text-delta", id: "t", delta: text });
    writer.write({ type: "text-end", id: "t" });
    writer.write({ type: "finish" });
  } }),
});

/** The models asked, in turn (23 Nov: Ask had only the engine's Gemma, and failed whenever the engine had used its free
 *  minute or day; Google's retries then ran past the function's minute and the reader saw "lost connection"): Flash Lite
 *  with the part of its day the engine leaves for readers (WEBSITE.gemini.askReserve), then Gemma. Each is asked once and
 *  given FIRST_MS to start; when none answers, the reader gets the stories on the question instead of an error. */
const MODELS = [...WEBSITE.gemini.lite.map((m) => ({ id: m.id, daily: m.daily })), { id: ASK.model, daily: 0 }];
const FIRST_MS = 12_000;
/** no new model is tried after this long, so the answer is written inside the function's minute */
const LAST_START_MS = 32_000;

export async function POST(req: Request) {
  const t0 = Date.now();
  // the site's own pages only
  const site = req.headers.get("sec-fetch-site");
  const origin = req.headers.get("origin");
  if ((site && site !== "same-origin") || (origin && new URL(origin).host !== new URL(req.url).host)) return new Response("not here", { status: 403 });
  const body = (await req.json().catch(() => null)) as { messages?: UIMessage[]; lang?: string } | null;
  const lang = (["gu", "en", "hi"].includes(body?.lang ?? "") ? body!.lang : "gu") as Lang;
  const messages = Array.isArray(body?.messages) ? body!.messages.slice(-7) : [];
  const last = messages.at(-1);
  const q = last?.role === "user" ? textOf(last).slice(0, ASK.letters) : "";
  if (!q) return new Response("no question", { status: 400 });
  const key = process.env.GOOGLE_AI_KEY;
  if (!key) return say(SORRY[lang].failed);

  const sql = db();
  if (sql) {
    // a reader is counted by a hash of their address and the day (India's, as the counts are), never the address itself
    const ip = (req.headers.get("x-forwarded-for") ?? req.headers.get("x-real-ip") ?? "").split(",")[0].trim();
    const who = createHash("sha256").update(`${ip}|${indiaDay()}|${process.env.CK_SESSION_SECRET ?? ""}`).digest("hex").slice(0, 16);
    const [mine, all] = await Promise.all([count(sql, `ask_reader:${who}`, 1), count(sql, "ask", 1)]).catch(() => [0, 0]);
    if (Number(all) > ASK.day) return say(SORRY[lang].busy);
    if (Number(mine) > ASK.perReader) return say(SORRY[lang].limit);
    // yesterday's readers' counts aren't needed any more
    if (Number(all) % 50 === 1) await sql.query(`delete from usage where kind like 'ask_reader:%' and day < (now() at time zone 'Asia/Kolkata')::date`).catch(() => 0);
  }

  const stories = await storiesFor(q, lang);
  // the conversation so far, short, then the question with the stories it may use
  const before: ModelMessage[] = messages.slice(0, -1).map((m) => ({ role: m.role === "user" ? "user" : "assistant", content: textOf(m).slice(0, 600) } as ModelMessage))
    .filter((m) => m.content).slice(-4);
  const prompt: ModelMessage[] = [...before, { role: "user", content: promptFor(q, stories, lang) }];
  const google = createGoogleGenerativeAI({ apiKey: key });

  const stream = createUIMessageStream({
    execute: async ({ writer }) => {
      writer.write({ type: "start" });
      stories.forEach((s, i) => writer.write({ type: "source-url", sourceId: `s${i + 1}`, url: storyUrl(s, lang), title: words(s, lang).headline }));
      let answered = false;
      for (const m of MODELS) {
        if (Date.now() - t0 > LAST_START_MS) break;
        const counter = `ai_gemini:${m.id}:${googleDay()}`;
        if (m.daily && sql) {
          // Flash Lite's day used up (by the engine and the readers together): the next model
          const [r] = await sql.query(`select coalesce(sum(n), 0)::int as n from usage where kind = $1`, [counter]).catch(() => [{ n: 0 }]);
          if (Number(r?.n) >= m.daily) continue;
          await count(sql, counter).catch(() => 0);
        }
        const stop = new AbortController();
        const first = setTimeout(() => stop.abort(), FIRST_MS);
        const end = setTimeout(() => stop.abort(), Math.max(5000, 56_000 - (Date.now() - t0)));
        let started = false;
        let failed: unknown = null;
        try {
          const result = streamText({
            model: google(m.id), messages: prompt, temperature: 0.2, maxOutputTokens: 2000, maxRetries: 0, abortSignal: stop.signal,
            // its failure is logged below in one line, not as the whole request (the library's own logging)
            onError: () => {},
            // Gemma thinks only when told not to think long (lib/config.ts googleThinking); Flash Lite answers at once
            ...(m.daily ? {} : { providerOptions: { google: { thinkingConfig: { thinkingLevel: "minimal", includeThoughts: false } } } }),
          });
          for await (const part of result.fullStream) {
            if (part.type === "text-delta" && part.text) {
              if (!started) { started = true; clearTimeout(first); writer.write({ type: "text-start", id: "t" }); }
              writer.write({ type: "text-delta", id: "t", delta: part.text });
            } else if (part.type === "error") { failed = part.error; break; }
            else if (part.type === "abort") { failed = started ? "the minute ran out" : `no answer in ${FIRST_MS / 1000} seconds`; break; }
          }
        } catch (e) {
          failed = e;
        } finally {
          clearTimeout(first);
          clearTimeout(end);
        }
        if (failed) console.error(`ask: ${m.id}: ${why(failed)}`);
        if (started) { writer.write({ type: "text-end", id: "t" }); answered = true; break; }
      }
      if (!answered) {
        // no model answered: the stories on the question, which the page lists under this line
        writer.write({ type: "text-start", id: "t" });
        writer.write({ type: "text-delta", id: "t", delta: stories.length ? SORRY[lang].list : SORRY[lang].failed });
        writer.write({ type: "text-end", id: "t" });
      }
      writer.write({ type: "finish" });
    },
    onError: (e) => { console.error(`ask: ${why(e)}`); return SORRY[lang].failed; },
  });
  return createUIMessageStreamResponse({ stream });
}
