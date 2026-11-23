# The Capital Kranti website (`site/`)

This repository is the website alone (moved out of the app's repository on 31 Oct).

The paper's website: the plan is [docs/website/ROADMAP.md](../docs/website/ROADMAP.md),
the look [docs/website/DESIGN.md](../docs/website/DESIGN.md). Next.js 16 (read
`node_modules/next/dist/docs` before changing Next code: it differs from what you
know), with its own installs: it is not in the root workspaces, so the desktop
app never carries it.

## Where things run (free plans, ROADMAP §1.1)

| What | Where | Keys |
|---|---|---|
| The site | Vercel project `capital-kranti` (root directory `site/`, connected to this repository) | `DATABASE_URL`, `BLOB_READ_WRITE_TOKEN` (from its Storage tab) |
| Stories, issues, runs | Neon Postgres `capital-kranti-db` | |
| Photos, e-paper pages and PDFs | Vercel Blob `capital-kranti-photos` (a **private** store: the site serves its files itself at `/media/…`, cached for a year by the CDN) | |
| The hourly run | GitHub Actions `site-run.yml` | repository secrets `DATABASE_URL`, `OPENROUTER_API_KEY` |
| **The news engine** (every 15 min) | GitHub Actions `site-engine.yml` (`engine/run.ts`) | `DATABASE_URL`, `OPENROUTER_API_KEY`, `BLOB_READ_WRITE_TOKEN`; for notes to the editor `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_IDS`. Each run queues the next itself; between rounds `engine/listen.ts` answers the bot within seconds: `/start` replies with that chat's number, the one to put in `TELEGRAM_CHAT_IDS` |
| **The engine's AI** (4 Nov) | free first: Google's Gemmas and Gemini Flash Lite / Flash, OpenRouter's free Gemmas, Groq's free models for the short jobs (sorting, "same event?", photo questions); a **paid Gemma 4 26B on OpenRouter** only when every free one fails, at most ₹30 a day and ₹1,000 a month (`engine/ai.ts`) | GitHub secrets `GOOGLE_AI_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`; `UNSPLASH_ACCESS_KEY` (an Unsplash developer app's Access Key; `PEXELS_API_KEY` works too) for symbolic stock photos when neither the source nor Wikimedia Commons has a photo |
| **Instagram cards** (3–4 Nov: sets for Gujarat, India and World, made at the editor's times or on request, approved on the editor page's Instagram tab; since 19 Nov each set is also a **Reel**: its cards as a 9:16 video, each over a blurred copy of itself and slowly zooming, the headlines read out by Gemini's voice (`engine/reel.ts`, ffmpeg, installed on the runner when missing), shown on the tab beside the cards and posted with them on approval unless the editor presses "don't post the Reel"; and a **Reel from the paper's own video**: the editor uploads it on the tab with the story and who filmed it, the runner puts the headline and credit over it (`engine/clips.ts`), and he posts it there) | GitHub Actions `site-insta.yml` (`engine/instawatch.ts`, looks every 20 seconds for a set to make); posting from the site (`lib/instagram.ts`); the cards are drawn at `/cards/...`, the looks compared at `/cards` | the runner: the engine's secrets; Vercel: `INSTAGRAM_TOKEN`, `INSTAGRAM_USER_ID`, `INSTAGRAM_API` |
| The same sets on the paper's Facebook Page (optional) | the site (`lib/facebook.ts`), with Instagram's | Vercel: `FACEBOOK_PAGE_ID`, `FACEBOOK_PAGE_TOKEN` (`FACEBOOK_API` optional) |
| The engine's checks and dry run | GitHub Actions `site-engine-try.yml` (on every engine change, any branch) | `OPENROUTER_API_KEY` (stores nothing) |
| **The editor's page** (`/editor`: search, change, take off and put back any story or article; the engine's stop switch, the day's use; linked from both menus) | the site (`lib/editor.ts`, `app/(gu)/editor`), Google sign-in | Vercel: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (a Google Cloud OAuth client, redirect `https://www.capitalkranti.co.in/api/editor/callback`), `CK_EDITORS` (the allowed Google addresses, comma-separated), `CK_SESSION_SECRET` (32+ random characters) |
| **Banner ads** (13 Nov: the paper's own, put up on the editor page's ads tab: a picture, where a click leads, where it shows and for how many days; shown between the front page's sections and inside or at the end of stories, marked as an ad, each click counted; `?adtest=1` on any page shows a grey sample in each place) | the site (`lib/banners.ts`, `components/AdSlot.tsx`, `app/api/ads`, `app/(gu)/editor/BannerForm.tsx`); the pages ask for the day's banners themselves, so none is made again when an ad changes | none (the picture goes to the photo store like the editor's own photos) |
| **Listen** (19 Nov, the Buildathon deck: a "Listen" button on every story, in the tools row and the phone's reading bar, and "Listen to today's top stories" over the front page's lead: the eight biggest of the day's stories, headline and sub-heading each) | Gemini's speech model (`WEBSITE.listen` in `lib/config.ts`: Gemini 3.8 Flash-Lite TTS, free of charge on the free tier, reads Gujarati, Hindi and English) through `app/api/listen` (`lib/listen.ts`), a story in parts of about 600 letters, each a WAV kept by the CDN, played one after another by `components/Listen.tsx`; at most 30,000 letters a day (`usage` kind `listen_letters`); without the key, past the day's letters, or when Gemini fails, the phone's own voice reads it, and the button shows only where the phone has one for the language | Vercel: `GOOGLE_AI_KEY` (already there for the AI help) |
| **Ask the newsroom** (`/ask`, `/en/ask`, `/hi/ask`; in the menu's services and beside "Listen" on the front page: a reader types or speaks a question (the phone's speech recognition) and the answer is written as it comes, only from the paper's published stories of the last 45 days that match its words (else the day's top stories), each point marked with its story's number, the stories listed as links; at most 30 questions a day per reader, counted by a hash of their address and the day, and 600 for the site; only from the site's own pages) | `app/api/ask` (the Vercel AI SDK: `streamText` with Google's provider, `useChat` in `components/Ask.tsx`), `lib/ask.ts`, `db.ts storiesForQuestion`; Flash Lite 3.5, then 3.1, then Gemma 4 26B (`ASK.model`), all free on the AI Studio key, with 75 of each Flash Lite's day kept from the engine (`WEBSITE.gemini.askReserve`); when none answers, the matching stories are listed | Vercel: `GOOGLE_AI_KEY` |
| **The editor's own news** (`/editor/write`: headline, sub-heading, story, where it's from and its topic, photos from the phone made smaller in the browser and kept in the photo store, the first the main photo and the rest spread through the story; on the site at once, word for word, at the top of the home page; the engine adds its English and Hindi; optional AI help that corrects spelling and suggests a headline, undone with one button and never changing a number; the unfinished words kept on the phone) | the site (`app/(gu)/editor/Write.tsx`, `app/api/editor/photo`, `lib/aihelp.ts`) | Vercel: `GOOGLE_AI_KEY` for the AI help only (the same key as the engine's GitHub secret); without it the button says AI help isn't switched on |
| **The editor's own Aavtikal articles** (`/editor/write?for=aavtikal`, the same page: its section (AI, Tech, Science, Politics) instead of where it's from, `## ` for sub-headings, the first photo leading it and the others placed between paragraphs as pictures; in Aavtikal at once under the editor's name, word for word; the desk adds its English and Hindi at the start of its next round and never rewrites it) | the site (`lib/editor.ts` `addFeature`, `engine/desk.ts`) | as above |
| **Aavtikal's desk** (deep explainers for AI, Tech and Science, never Politics: 15 a day (10 until 30 Oct), more on the days `lib/config.ts` names; 1,200–1,800 words for a smaller development, up to 3,500 for a big one; a real photo on every article (every picture first looked at by Gemini Flash Lite, `engine/cover.ts`: the top one must be real, sharp, landscape and 1,200 px wide or more, shown 1,920 wide when it's that large: a photo of the subject first, then its official launch image, then a photo of something the article names; nothing drawn and nothing that looks AI-made; when the first pictures have none, Commons and NASA's image library are searched more widely; a subject with no real picture is set aside for another; the published articles' pictures looked at again the same way, ten minutes a round, and an article with no real picture comes off the site (held), is tried again each day and comes back by itself once it has one; a look-alike (a rival's product, another country's spacecraft) counts as unrelated; `/api/status` shows each article's `cover`: `own-subject` or `none`), and 4 to 8 graphs, tables, step diagrams and pictures (Flash Lite adds more when the writer gave too few), drawn by the site from the sources' own numbers, `[[fig N]]` in the body; the companies' own pictures, credited, or free-licence ones from Wikimedia Commons (shown from Wikimedia's servers, no uploads); fifteen published every day without fail (held ones do not count; when the news has no subject worth it, a lasting subject from Wikipedia); a subject already written about is never written again; the older articles (not Politics) written again to this standard, each replaced only when it checks out; published by itself when every number and claim checks out, else held for the editor) | `engine/desk.ts`, `.github/workflows/site-desk.yml` (its own job, a keeper like the engine's) | GitHub: `GOOGLE_AI_KEY` (Gemini Flash writes: 20 free requests a day for each Flash, 3.8, then 3.6, then 3 when both are busy, `WEBSITE.gemini`; Flash Lite translates, 500 a day; Gemma picks and checks), and the engine's |
| Messages to the Telegram bot, instantly (optional) | `/api/telegram` on the site | Vercel: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_IDS`, `TELEGRAM_WEBHOOK_SECRET` (else the engine collects the messages, within seconds while it runs) |

## How a day gets onto the site

This repository holds only the website. The newsroom app lives in `smit061205/Newsletter`; nothing here reads from it (`engine/text.ts` keeps the few text helpers both use).

1. Stories come in through the website's own runs: the site collecting PIB itself on GitHub (PIB answers GitHub's servers: `/api/status`).
   `/api/publish` and `/api/publish/file` take a day with the publish key
   (`CK_PUBLISH_KEY`), but nothing sends to them yet.
2. The site saves them (`lib/write.ts`) and renews its pages (`/api/refresh`).
3. The hourly run (`pipeline/run.ts`) gives each new story its section and English
   version with a free model (`lib/config.ts`), numbers checked against the Gujarati,
   then asks `/api/refresh` to renew the pages.

The free plans' ceilings are kept by the code: at most `WEBSITE.dailyUploads` (400 on Pro since 23 Nov) uploads a
day, 900 free AI requests a day, pages kept ready and renewed only when something changed.
`/api/status` shows the hourly runs (how late GitHub started them, whether PIB answered)
and stories waiting for their English; the logs, the day's AI use and the database's queries only with `?full=1`
for the signed-in editor or the publish key (23 Nov).

## The news engine (`engine/`, ROADMAP §0.1 and §3)

Every 15 minutes (`run.ts`), with **free OpenRouter models only** (₹0; `ai.ts` asks
OpenRouter which free models exist, the ones named in `lib/config.ts` first, and
sets a busy one aside for 10 minutes rather than retrying it):

1. **Watch** (`collect.ts`, `sources.ts`): 126 sources by their RSS/Atom feeds, PIB by
   its lists (the app's parsers, read-only). Politely: robots.txt, a pause per site,
   "nothing new" by ETag. A source that refuses us (401/403/451/robots) is switched off,
   never worked around; `probe.ts` checks them all from GitHub.
2. **Triage** (`triage.ts`): new items 40 to a request: importance 0-10 for our readers,
   tier, genres, sensitive or not, one English line and keywords. The keywords group
   items about one event into a cluster, across Gujarati, Hindi and English.
3. **Genuine?** (`newsroom.ts`, `gate`): fresh (not old news recirculating), not debunked
   by a fact-checker, and from a listed source. One outlet is enough (the user, 2 Nov: the
   old wait for a second outlet dropped most of each day's news).
4. **Write** (`newsroom.ts`): the most important confirmed events first, in Gujarati, its
   length by importance (lead/top 300-450 words, normal 150-250, brief 60-100), from the
   sources' facts only. Checked: numbers by code (`numbersNotIn`), no sentence twice, no
   copied wording, then every claim by a **different** free model. One rewrite naming
   the problems; national and world stories get English and Hindi (numbers checked).
5. **Publish** (`publish.ts`): live at once, with no approval (the user, 30 Oct), sensitive
   stories too (they get no file photo). A story still failing its checks after its one
   rewrite doesn't go up; it's tried up to three times, then dropped. Photos from official
   sources; when there's none, a file photo of the story's subject (a public figure, place
   or thing) from Wikimedia Commons, free licence only, credited (`engine/wikiphoto.ts`);
   failing that, a symbolic stock photo from Unsplash or Pexels, credited; each one checked
   by the AI against the story; the outlets' photos are never copied. Each run renews the pages.
6. **Watch after**: for 24 hours, a source correcting or withdrawing takes the story down
   (to the removed list) and tells the editor; new sources are added to its source box.
7. **Breaking news** (`lib/push.ts`): a story scored 9.5 or more is breaking for three
   hours: a bar across every page (the reader can close it), and an alert to the phones and
   computers that asked for one (the bell in the join box; at most four a day, in the
   reader's language). Free: the browsers' own push services; the site's key pair is made
   once and kept in the database.
8. **Birthdays** (`lib/leaders.ts`): the editor keeps a leaders list on the editor page (a
   name found on Wikidata fills in the Gujarati name, the birthday and a free portrait). On
   a leader's birthday the page has a greeting picture in the paper's design, drawn in the
   editor's browser, and a Gujarati email draft to open in Gmail; the run tells the editor
   on Telegram from 6 AM. **The site never sends the email.**

`try.ts` does all of it on real news and prints the stories, storing nothing;
`selftest.ts` checks the pure parts (feeds, the gate, grouping, copy detection).

## Working on it

```bash
npm install --prefix site
CK_SAMPLE=1 npm run dev --prefix site     # http://localhost:3200, with 22 Oct's stories (no keys needed)
node site/test/a11y.mjs http://localhost:3200     # the accessibility check CI runs (WCAG 2 AA; serious problems fail it)
npm run build --prefix site               # what Vercel and site.yml run
npx --prefix site tsc -p site/engine      # the engine's typecheck (it's outside the Next build)
node --experimental-strip-types site/engine/selftest.ts
node site/tools/icons.mjs                 # redraws the icon in every size (public/icon*.png, favicon*)
OPENROUTER_API_KEY=... node --experimental-strip-types site/engine/try.ts 3   # a dry run on real news
```

`lib/` is the data and words, `components/` the design system's parts, `views/` the
pages, and `app/` the routes: Gujarati at the root (`app/(gu)`), English under `/en`
(`app/(en)/en`) and Hindi under `/hi` (`app/(hi)/hi`), each a thin file over the same view.
A first visit opens in the reader's language by where they are (`proxy.ts`, from Vercel's
location headers): Gujarat in Gujarati, the rest of India in Hindi, the rest of the world in
English. A language the reader picks is kept for a year (`ck_lang`, `components/LangLink.tsx`)
and wins after that; search engines and link previews are never moved.
