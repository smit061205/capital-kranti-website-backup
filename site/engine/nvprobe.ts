// Each text model NVIDIA offers for free writes the same Gujarati story, to choose the writers' model by its writing
// (27 Nov: Gemma 4 31B, the one used since 5 Nov, was retired on 24 Nov). Prints the time, the story and its English deck.
// Run: NVIDIA_API_KEY=... node --experimental-strip-types site/engine/nvprobe.ts [model ...]
import { askJson } from "./ai.ts";

const models = process.argv.slice(2).length ? process.argv.slice(2) : ["mistralai/mistral-large-4-1t-a52b", "moonshotai/kimi-k3.1-pro",
  "z-ai/glm-5.3-flash", "minimaxai/minimax-m3.1-flash", "nvidia/nemotron-3-ultra-550b-a55b", "stepfun-ai/step-5-preview", "google/gemma-3-12b-it"];
const ask = {
  system: `You write ONE news story in Gujarati for a Gujarati newspaper website, 150-250 words, only from the source, in plain modern
Gujarati as a Gujarati newspaper prints it. Reply with JSON only: {"headline":"","deck":"","body":"","deck_en":""}
(deck_en: the deck in English).`,
  user: `SOURCE: The Gujarat government on 26 November 2026 declared four districts (Kutch, Banaskantha, Patan and Surendranagar)
drought-affected after rainfall was 40 per cent below normal. Relief of Rs 450 crore was announced for farmers, and fodder depots
will open in 120 villages from 1 December. Chief Minister Bhupendra Patel chaired the meeting in Gandhinagar. Farmers with up to
two hectares will get Rs 13,500 per hectare; the money is to reach bank accounts within 30 days.`,
  temperature: 0.3, maxTokens: 6000,
};
for (const m of models) {
  const t = Date.now();
  const r = await askJson(null, { ...ask, only: `nvidia:${m}` }, (v) => (v && typeof v === "object" && "body" in v ? v as Record<string, string> : null));
  console.log(`\n===== ${m}: ${((Date.now() - t) / 1000).toFixed(0)}s`);
  console.log(r.ok ? `${r.value.headline}\n${r.value.deck}\n${r.value.body}\n[en] ${r.value.deck_en}` : `FAILED ${r.why.slice(0, 300)}`);
}
