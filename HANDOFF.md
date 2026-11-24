# Capital Kranti website: handoff

The paper's website and its Aavtikal section, with their own news engine. Split from the newsroom app's repository
(`smit061205/Newsletter`) on 31 Oct 2026, with this history. Notes below that mention the app's folders, `site-guard` or
`NewsPaper_Site` date from before the split.

## Where it stands

### What changed on 24 Nov (wasted AI requests and page rebuilds)

- The paid backup reaches its ₹30 every day (`/api/status?full=1`, `usage` kind `paid_paise`), so a wasted request is
  often a paid one: askJson falls through to the paid Gemma when the free ones fail.
- **Writing:** a story whose writer failed only because the free routes were used up or busy now waits (`ai.ts` counts
  "used up" as busy); before, it used one of its three tries and good events were dropped. An event with too little to
  write from even with Wikipedia's most is sent back without any AI question (`BACKGROUND_MOST`), and the "which reports
  are about this event" question is asked once, not twice.
- **"Already up?" (sameEvent):** an event whose question got no answer waits 45 minutes (`state` key `twin_wait:<id>`)
  instead of being asked every round.
- **Photos:** a search the busy models couldn't answer is tried again after an hour, three times at most
  (`checks.photo_busy_at`, `photo_busy_n`).
- **Translations:** a failed one waits 20, 40, then 60 minutes (`checks.translate_at`), and no longer marks the story
  changed (its three pages were made again for nothing).
- **Aavtikal pages:** an article's pages renew once a day, and at once through `/api/refresh` when it's new or changed
  (they renewed every hour: about 1,150 page saves a day); the desk marks an article changed only when its picture,
  figures or status changed. The section lists renew hourly and with any article change.
- Vercel's bill is mostly story pages made again after each deploy (78% of their saves are old stories): keep merging
  website changes together.

### What changed on 23 Nov (bug fixes; nothing new spent on AI)

- **Ask the newsroom** answered "too busy" most of the day: it shared the engine's free Gemma and its per-minute
  allowance. It now asks Flash Lite 3.5, then 3.1, then Gemma, each with no retries and a short wait, and when none
  answers it lists the matching stories as links instead of an error. The engine stops 75 short of each Flash Lite's 500
  a day so readers always have some (`WEBSITE.gemini.askReserve`, `engine/ai.ts engineDaily`). Its prompt now answers
  every news question from the stories and refuses only non-news requests.
- **`/api/status`** showed the AI spend, the engine's logs and the database's heaviest queries to anyone. The public
  answer is counts only; `/api/status?full=1` (the editor signed in, or the publish key) has the rest and is never cached.
- **Sitemaps:** `/sitemap.xml` is an index of `/sitemaps/pages.xml` and one file a week of stories
  (`/sitemaps/w-YYYY-MM-DD.xml`, India's weeks); a past week is kept a day by the CDN, so Google's reads cost almost
  nothing. The single file had grown past what the CDN keeps.
- **Most read:** one reader's address counts at most five times a story a day (`db.ts countRead`), so refreshing can't
  push a story up.
- **Photos:** Commons and official photos that time out or aren't pictures no longer error (a redirect instead);
  `/media` resizes only JPEG and PNG. Stories whose photo search failed only because the free models were busy are tried
  again (`wikiphoto.ts BUSY_PHOTO`). On Pro the upload caps are raised (engine 400 a day, editor 400, share pictures
  300, `BLOB_LIMIT` 30,000 a month, about ₹13): share pictures run again.
- **Writing:** a story written whose fact check couldn't run (every checker busy) is kept for six hours
  (`clusters.draft`) and only checked next round, not written again (saves the writing requests). Triage's English event
  line drops stray Gujarati/Hindi letters so clusters match. A story page lists each source outlet once.
- **Aavtikal:** lasting subjects (when the news has none) are asked for by section, so an AI article is about AI, and the
  "architecture and working mechanism of …" headline is no longer suggested.

### What changed on 19 Nov (the Buildathon; read with the 11 Nov block below)

- **Shortlisted:** Capital Kranti is on the Ahmedabad list of the Buildathon 2026; the City Buildathon is 20–21 Nov.
  The deck's notes are in `docs/buildathon/` (not committed: `DECK.md` carries the user's phone and email).
- **Vercel Pro since 14 Nov** (the free plan paused the site). Deploys and bots drive the cost: merge website changes
  together; robots.txt turns away AI training crawlers and SEO tools, keeping search and AI-answer bots (`app/robots.ts`).
- **No approval for news again (the user, 22 Nov, after the Buildathon):** the editor's Publish for sensitive and
  important stories (19 Nov) is removed; every story goes up after its fact check, as since 30 Oct. The stories that
  were still waiting went up once at their own time (`engine/run.ts settleApprovals`). Instagram sets and video Reels
  still wait for the editor.
- **Listen** (the deck's "Gemini speech models"): every story and the day's brief read aloud by Gemini 3.8 Flash-Lite
  TTS with `GOOGLE_AI_KEY`, the phone's own voice when that fails (README, "Listen"). The request shape (Interactions
  API) was checked only against Google's docs and a refused dummy key: if `/api/listen?…&part=0` answers 502, the
  function log says why.
- **Reels** (19 Nov): each Instagram set is also made into a Reel with the headlines read out (`engine/reel.ts`, on the
  Instagram runner, which installs ffmpeg the first time); the editor sees it on his Instagram tab, and his approval
  posts it with the carousel (`lib/instagram.ts postReel`). The first went up on 19 Nov.
  The whole Reel is read in one request and cut at the pauses between lines (the cards' separate requests hit Gemini's
  free rate limit); the first card is the cover (no fade from black).
- **Reels from the paper's own videos** (19 Nov): on the Instagram tab the editor picks a story, says who filmed it and
  ticks that the paper filmed it or has written permission (other outlets' clips aren't used: credit isn't permission),
  and chooses a video; it goes straight from the phone to the photo store (`clipPass`, a one-time pass), the runner makes
  a 9:16 Reel with the headline and "વીડિયો: …" over it and its own sound (`engine/clips.ts`, at most 90 s), and he posts
  it from the tab (`approveClip`). `lib/clips.ts`, table `insta_clips`; at most 10 videos a day, 300 MB each.
- **Ask the newsroom** (19 Nov, `/ask`): questions answered from the paper's own stories with links, through the Vercel
  AI SDK and Gemma 4 26B on `GOOGLE_AI_KEY` (README). The AI SDK packages are pinned to versions two weeks old.

### Where it stands now (11 Nov; read this first)

*For whoever takes over next (two Claude Code accounts take turns). Where this block and the older ones below disagree,
this block is right. The commit messages are the fullest record: `git log --no-merges --since=2026-11-04`.*

- **Live:** https://www.capitalkranti.co.in. Everything in the 4 Nov block below about the address, the look, the fonts,
  Instagram / Facebook and the editor page still holds.
- **The engine since 5 Nov:** NVIDIA's free Gemma 4 31B (`NVIDIA_API_KEY`) writes first; Google's and OpenRouter's Gemmas,
  Flash Lite and the paid Gemma 4 26B (₹30 a day, usually ₹24–31 used) stand behind it. Reports are sorted by Flash Lite,
  40 at a time. A story is written only from the reports of its own event, nothing under 150 words goes up, Gujarat's
  news goes first. 10 Nov: breaking news (importance 9.5: the bar, a phone alert) only when a report itself scored 8.5 or
  more; logos, flags, seals and maps are never photos (`wikiphoto.ts notPhoto`); a headline with a misspelt word (two
  vowel signs in a row) is written again; the writer opens with the news and follows the Press Council's suicide norms.
  11 Nov: the free models and the paid ₹30 ran out by evening (one or two stories an hour from eight to midnight);
  OpenRouter's free requests and the paid backup are now spread over the day, an hour's slice at a time
  (`engine/ai.ts dayShare`). Watch the evening hours on `/api/status` (`last_day.per_hour`) to see whether it's enough.
- **Vercel's free plan is the tightest limit** (memory note "Vercel free limits"). ISR writes were 306K of 200K on 7 Nov
  and the photo store's uploads 1.7K of 2K, both counted over the last 30 days. Since then:
  - a page never carries the time or anything that changes by itself (an unchanged page made again costs nothing);
  - `/api/refresh` renews only the stories changed since its last call, and the list pages at most every 20 minutes;
    the two busy pages (`/`, `/latest`) and stories are marked stale, the quieter lists expire (`lib/renew.ts`);
  - a story's page renews itself weekly; engine-only pushes skip the deploy (`site/vercel.json`);
  - feeds and sitemaps are plain answers kept ten to thirty minutes by the CDN, not kept-ready pages (`lib/feeds.ts xml`);
  - every upload is counted (`lib/write.ts blobRoom`): share pictures stop below 400 left, the engine's photos below 120.
    (23 Nov, on Pro: those caps were raised, see the 23 Nov block.)
- **No `loading.tsx` anywhere (10 Nov), and don't add one.** With it Next kept every page as a grey skeleton with the real
  page hidden inside, shown by a script 0.3 s or more later: slow to open, hidden from Google's first read, links doing
  full reloads until it ran, and missing pages answering 200. Without it a missing story, day or article is a real 404.
- **Search:** Search Console is verified, sitemaps in. 10 Nov: 59 clicks and 1,120 impressions a day; 2.4K pages indexed,
  1.9K "discovered, not indexed" and 447 "crawled, not indexed" (expected to improve now that pages are whole in their
  HTML; ask the user for a new screenshot in a week).
- **Search, 13 Nov:** each `/api/refresh` tells IndexNow (Bing and those it feeds; the key is the file in `site/public/`)
  and the feeds' WebSub hub of the new stories; a story's `lastmod` and `dateModified` are when it went up or when the
  editor changed its words (`checks.edited`), never `updated_at`. Indexing on 9 Nov: 3.68K indexed, 3.85K "discovered,
  not indexed": the site adds 250–500 stories a day in three languages, more than Google crawls on a new site. Put to
  the user, not decided: fewer and better stories, translating only the important ones, first-visit language only on
  the home page, topic pages, custom ad slots.
- **Banner ads (13 Nov):** the editor puts up the paper's own banners on the ads tab (`lib/banners.ts`); the pages'
  ad places (`components/AdSlot.tsx`: front page between sections, inside and at the end of a story) ask
  `/api/ads` for them, so no page is made again for an ad; clicks are counted through `/api/ads/go`. `?adtest=1` shows
  a sample in each place. Views aren't counted (each would be a function call on the free plan).
- **Lists in English and Hindi show only translated stories**; a day's archive is in pages of 100
  (`/archive/<date>/page/2`); "Updated" under a headline shows only when the editor changed the words
  (`checks.edited`); a story about suicide ends with the Tele-MANAS line (14416), which the editor may want reworded.

**Open, as of 11 Nov:**
1. **A share picture for every story without a photo, without the photo store** (for Google Discover and WhatsApp
   previews): draw it when asked for and let the CDN keep it. Gujarati letters must be shaped right (Next's own picture
   maker gets them wrong); show the user the result beside today's card first.
2. **The printed paper's e-paper stopped at 22 Oct** on the site; the About page still says it comes every evening.
3. **Twin story** `live-9b37374e98fe` / `live-c589c1c61d30` (2 Nov) and the 2 Nov Hodeidah photo: check they're gone.
4. **The user's own steps, not confirmed:** the Google sign-in redirect for the new address, BigRock auto-renew,
   `FACEBOOK_PAGE_ID` / `FACEBOOK_PAGE_TOKEN` in Vercel, `UNSPLASH_ACCESS_KEY` in GitHub.
5. **Ideas put to the user, not decided:** a "new stories" notice on open pages, a contact and correction form, topic
   and person pages, a WhatsApp channel, a weather / gold / fuel strip, listen-to-this-story, live update pages.
6. Search reads every story for each query (fine at 3,000 stories; needs an index before 50,000).

### Where it stood on 4 Nov (older)

*Written for a new Claude Code account taking over (the first one hit its usage limit on 4 Nov). Where this block and
the older notes below disagree, this block is right. The commit messages are written in plain words and are the
fullest record of what changed and why: `git log --no-merges --since=2026-11-02` covers everything since this block's
last rewrite.*

- **Live:** https://www.capitalkranti.co.in (since 2 Nov). Vercel deploys `main`. The domain is registered at BigRock
  (renews 19 Dec 2026) and its DNS is Vercel's (`ns1/ns2.vercel-dns.com`); `capitalkranti.co.in` forwards to `www`. The
  old address `capital-kranti.vercel.app` sends pages to the same page on `www`, but not `/api/` (the engine and
  Telegram may still call it there). Status and the engine's latest logs: `https://capital-kranti.vercel.app/api/status`.
  **Don't poll the site from a script:** on 2 Nov a check every 20 seconds made Vercel put this Mac behind its "Security
  Checkpoint" (even the browser) for about an hour. Check every 5 minutes at most.
- **Working copy:** `/Users/smitthakkar/CapitalKranti_Website` (its own public repository,
  `smit061205/capital-kranti-website`). `CLAUDE.md` has the rules, the checks and the merge steps.
- **The look:** the Magazine look, chosen by eye on 2 Nov: warm paper, narrow heavy Anek headlines ("CK Cond"), one big
  centred headline, a pair with pictures, latest / most read as blocks, Aavtikal as a dark band, a centred story page.
  The side menu matches it; all motion shares one timing (0.3 s, one curve). **The fonts are final** (the user, 3 Nov):
  don't propose trimming or swapping them. Serif Gujarati headlines and NYT-style grids read as dated to the user; for a
  new look, show clearly different directions side by side.
- **The engine** (`site/engine/run.ts`, GitHub Actions about every 15 minutes, a 13-minute round): since 4 Nov it writes
  several stories at once, puts a story up as soon as its check passes and adds its English, Hindi and file photo a
  minute later in the same round. Models: Google's Gemmas and Gemini Flash Lite write, a Gemma checks (Gemini Flash
  when every Gemma fails), Groq's free models do the short jobs (sorting, "same event?", photo questions), and a
  **paid Gemma 4 26B on OpenRouter is the last backup, at most ₹30 a day and ₹1,000 a month** (the user, 4 Nov). Sources:
  PIB and `site/engine/sources.ts` (about 150, 30 added on 4 Nov). Official photos are shown from the government's own
  site through `/official`; file photos come from Wikimedia Commons; when neither has one, a symbolic stock photo from
  Unsplash (`UNSPLASH_ACCESS_KEY`, a free developer key; added 4 Nov because Pexels gave the user no key), then Pexels
  (`PEXELS_API_KEY`) and Commons. Every photo is checked by the AI against the story before it is used.
- **Instagram and Facebook** (3–4 Nov): twice-a-day sets of cards (Gujarat, India, World; 5 to 8 cards each, in
  Gujarati), made by `engine/instawatch.ts` on its own runner (`site-insta.yml`), **approved by the editor** on the
  editor page's Instagram tab (the one exception to "no approvals"). The editor sets up to four times a day, the
  sections, and can make a set now: don't hard-code the times. Card look: the photo fills the 1080×1350 card, headline
  and a two-line summary on a soft fade at the bottom (look 1 on the test page `/cards`). Approved sets also go to the
  paper's Facebook Page once `FACEBOOK_PAGE_ID` and `FACEBOOK_PAGE_TOKEN` are in Vercel. Instagram is `@capitalkranti`,
  with an `EAA` token (`INSTAGRAM_API=https://graph.facebook.com/v23.0`); whether it expires wasn't known.
- **The editor page** (`/editor`, Google sign-in) is in tabs: Today, Capital Kranti, Aavtikal, Instagram, birthdays, ads,
  the engine. The editor, Parth Thakkar, is named under every news story.

**Open, as of 4 Nov:**
1. **Wrong file photos.** On 2 Nov the AI check that a file photo suits its story passed a fruit market in Hodeidah beside
   a strike on Hodeidah's port (`live-8a857cfa3bfa`). 4 Nov added word rules (no war, wounds, death, arrests, disasters
   or old archive scenes) and logos never as photos. Check whether a city's everyday scene still lands beside an attack
   or disaster story; a firm rule (no place photo for such stories) may be needed.
2. **A twin story:** the Rising Stars Asia Cup squad went up twice on 2 Nov (`live-9b37374e98fe` and
   `live-c589c1c61d30`); if both are still up, withdraw `live-9b37374e98fe` on the editor page.
3. **The user's own steps, not confirmed done:** the Google sign-in's redirect
   `https://www.capitalkranti.co.in/api/editor/callback` in Google Cloud (without it the editor can't sign in on the new
   address); BigRock's auto-renew; `FACEBOOK_PAGE_ID` / `FACEBOOK_PAGE_TOKEN` in Vercel; `UNSPLASH_ACCESS_KEY` as a
   GitHub secret (without it no stock photos: the engine's log says "the stock photos wait for their key").
4. A story whose translation fails four times is no longer retried (4 Nov, so it doesn't starve the writing): it stays
   Gujarati on `/en` and `/hi`.

### Where it stands (30 Oct; older)

*Written for a new Claude Code session or account taking over. Where this block and the
older notes below disagree, this block is right.*

- **Live:** https://capital-kranti.vercel.app. Vercel deploys `main`. The site's status, with
  the engine's and the Aavtikal desk's latest logs, is public at `/api/status`.
- **Working copy:** the website is worked on in its own clone, `/Users/smitthakkar/NewsPaper_Site`,
  on a branch (`site/phase-b` until now; start a new one for new work). The app's folder
  `/Users/smitthakkar/NewsPaper_Project` is for the app. Merge pattern, after the checks:
  `git fetch -q && git checkout -q --detach origin/main && git merge -q --no-ff <branch> -m "Merge: …" && git push -q origin HEAD:main && git checkout -q <branch>`.
- **Checks before every merge:** `npx --prefix site tsc -p site --noEmit`,
  `npx --prefix site tsc -p site/engine --noEmit`,
  `node --experimental-strip-types --no-warnings site/engine/selftest.ts` (18 checks), and
  `(cd site && env -u CK_SAMPLE npm run -s build)`.
- **The look (2 Nov, chosen by eye from three side-by-side mock-ups):** "Magazine". Warm paper (`--bg:#f8f4ec`),
  big headlines in the small "CK Cond" files (Anek 800 at 75% width, `--big`), small ones in plain Anek, story text in
  Noto Serif. Front page (`site/views/Home.tsx`): one centred headline (a picture across the page only when it is wide
  and sharp, `strong`), a pair whose pictures share one height, three across, latest, most read, sections led by one
  story, Aavtikal as a dark band. Every block has a version without pictures. The story page is centred, text 660 px.
  Rejected on the way: an NYT-style grid with serif Gujarati headlines (read as dated), lighter fonts, no rules at all.
  The user dropped the word "વિભાગો" from the menu button. Still old: section pages' list layout.
- **Seeing it locally:** the preview "flagship-dev" (port 3200, `CK_SAMPLE=1`, in
  `NewsPaper_Project/.claude/launch.json`). In sample mode the editor page signs in by itself.
  When the app's browser pane is hidden, pages don't finish loading there: check with headless
  Playwright instead (`createRequire` on `site/package.json`; the Chromium in
  `~/Library/Caches/ms-playwright`). `CK_SAMPLE_BREAKING=1` shows the breaking-news bar.
- **Roadmap Phase B is built** (30 Oct; `docs/website/ROADMAP.md` §6): Hindi, the editor's
  page, tier × genre pages, the "from other outlets" row, breaking news (bar plus opt-in
  alerts, `site/lib/push.ts`), and the leaders' birthdays (`site/lib/leaders.ts`). **What's
  left of Phase B is its review:** a day of real running, every story checked, ₹0 spent.
- **The news engine** (`site/engine/run.ts`, `site-engine.yml`): each run queues the next
  (GitHub's own schedule was unreliable), with an hourly schedule as a backstop.
- **Aavtikal's desk** (`site/engine/desk.ts`, `site-desk.yml`, 45-minute rounds that queue the
  next): writes **15 explainers a day** on AI, Tech and Science (never Politics on its own;
  never touches the editor's own articles). Gemini Flash writes on Google's free tier; Gemini
  Flash Lite looks at every picture before it is used (`site/engine/cover.ts`). **Covers are
  real pictures only (the user, 30 Oct, replacing the drawn covers of that morning):** nothing
  drawn, nothing AI-looking. If the first pictures have none, Commons and NASA are searched
  wider; a new subject with no real picture is set aside; a published article with none comes
  off the site (held) and returns by itself once one is found. **Flash Lite is shared (2 Nov):**
  the news writes and translates with it, keeping its last 300 of Google's day for Aavtikal
  (`LITE_KEPT`), then uses a Gemma until 12:30 PM IST. Busy models never end a desk round: it waits
  three minutes. A beat that fails hands its turn to the next, and subjects set aside aren't
  offered again. Lasting subjects must be something a camera can photograph. On 30 Oct the re-check of every old
  article used up Flash's free allowance by 6:27 AM IST; it resets about 1:30 PM IST.
- **No approvals (the user, 30 Oct):** news and Aavtikal go up by themselves, sensitive stories
  too. What fails its checks doesn't go up at all; a story a source corrects comes down to the
  removed list. Telegram only sends notes. The readers' pages say so (`views/Policy.tsx`, `lib/flagship.ts`).
- **Speed (30 Oct):** the site runs in Singapore (`site/vercel.json`, beside the database;
  `/api/status` shows `speed`). No font is loaded ahead, and the wide name and Aavtikal's condensed
  headlines are small files of our own (`site/app/fonts/`). Keep the fonts as they are: lighter ones were
  tried on 2 Nov and the user preferred these (Anek for the interface, Noto Serif for reading). Pictures come at the size shown
  (`site/lib/photo.ts`). Links fetch nothing ahead (`prefetch={false}`, keep it on new links).
  Each language has its own root layout, so changing language is a full page load:
  `components/LangLink.tsx` is a plain link and fetches the page on touch, and `proxy.ts` lets that through.
- **The editor's page** (`/editor`, Google sign-in for the addresses in Vercel's
  `CK_EDITORS`): change or take down any story or article,
  write their own news or Aavtikal article with photos, the engine's stop switch, the day's
  use, and the leaders list with birthday greetings and Gujarati email drafts. **The site
  never sends an email**; the editor sends it from their own Gmail.

**Next (30 Oct):**
1. Phase B's review (above): read the next days' stories and the desk's logs; fix what they show.
2. **The domain:** the user will say where `capitalkranti.co.in` (or their chosen name) is
   registered and whether it carries email. Then point it at Vercel and change the site's
   own address everywhere it is written: `site/lib/config.ts` (`WEBSITE.url`),
   `site-seed.yml` and `site-features.yml` (their `curl`), `site/pipeline/seed.ts`,
   `site/pipeline/features.ts`, the user agent in `site/engine/wikiphoto.ts` and
   `site/lib/leaders.ts`, `site/README.md` and this file; set `SITE_URL`; send
   `capital-kranti.vercel.app` there.
3. Small: the editor may fix the typo "૧૯૬ ૮" in
   one article. The Hindi backfill of old stories continues on its own.
4. The editor fills in the leaders list (it starts empty).
5. **Only when the user says:** Phase C, the social media desk.


*(Rewritten 26 Oct, evening, when the website moved from a cloud session to a local one.
Everything below is on `main`, at or after commit `f0bb961`.)*

The user wants a live website as the heart of the paper. It has its own news engine, and
later a social media desk. It is live at https://capital-kranti.vercel.app.

**The user's rules for website work (25–26 Oct):**
- Touch only `site/`, `.github/workflows/site*.yml` and `docs/website/`, plus these notes
  (`CLAUDE.md`, `HANDOFF.md`).
- Never change the app's code, and never tag an app release for website work. The site may
  *import* `backend/src/ingest/pib.ts` and `backend/src/editorial/rewrite.ts` read-only.
- **Open Claude Code in `site/`.** There a hook (`site/.claude/`) refuses edits outside the
  allowed paths, and `site-guard.yml` fails any website branch that touches the app. The
  local app session and the website session must not share a working copy: use a separate
  clone or `git worktree add ../Newsletter-site main`.
- Free AI only (₹0): Gemma models. Never Anthropic models; never paid ones.
- Don't get around any site's bot blocking. Never commit keys. Costs are shown in ₹.
- Inspiration, not imports: take ideas from WPDS, the Guardian and the BBC, never their
  components (`docs/website/UIUX.md`).
- When a round is finished and checked, merge it to `main` and push. That's how it has been
  done: `git merge --no-ff` from the work branch, after the `site` workflow passes. Vercel
  deploys `main`.

**Read first:** `site/README.md` (the manual: running it, the engine, the workflows and
keys), `docs/website/ROADMAP.md` (the plan; §0.1 the engine's purpose, §3.1 the
verification loop), `docs/website/UIUX.md` (the UI choices and where each lives), and
`docs/website/DESIGN.md`.

**Where it stands (26 Oct, evening):**
- **The news engine runs every 15 minutes** (`site-engine.yml`, started 26 Oct after the
  user approved two dry-run stories).
  - It reads 122 sources politely and triages them in batches of 12. It groups reports of
    the same event, then gates each one: fresh, not debunked, and from a listed source (one outlet
    is enough since 2 Nov; the user dropped the two-source rule).
  - It ranks by importance. Gemma writes in Gujarati, every number and claim is checked, and
    national and world news gets English and Hindi.
  - It publishes confirmed, non-sensitive stories itself and holds the rest for Telegram.
  - Code: `site/engine/`. AI calls: `site/engine/ai.ts`.
- **AI:**
  - The user's Google AI Studio key (`GOOGLE_AI_KEY`, Gemma 4 free tier) comes first.
    gemma-4-26b-a4b-it writes, with `thinkingLevel: "minimal"` (7 s rather than 100 s);
    gemma-4-31b-it checks.
  - OpenRouter's free Gemmas are the fallback, but they are usually "rate-limited upstream".
  - Google sometimes answers 500/503 ("high demand"). A story that fails is retried on the
    next run.
  - Models and limits: `site/lib/config.ts`.
- **The first real run** (26 Oct, 11:40 UTC) went cleanly. 68 of 122 sources answered and
  there was nothing new yet; 15 sources refuse programs and are left off. **The first
  scheduled hour has not been checked yet: do that first.** Read the latest `site-engine`
  runs' logs (GitHub, Actions): items collected, triaged, written, published or held.
- **Telegram approvals are off** until the user adds the secrets `TELEGRAM_BOT_TOKEN` and
  `TELEGRAM_CHAT_IDS`. Until then, held stories wait in the database (`status = 'held'`).
  With only the token set, the bot answers `/start` with that chat's number (29 Oct; it
  answered nothing before), the number `TELEGRAM_CHAT_IDS` needs. It answers within
  seconds while the engine runs (`engine/listen.ts`), so the engine must be running.
- **Dry runs** (store nothing): `site-engine-try.yml`, with input `stories` and an optional
  `probe`.
- **The site:**
  - Pages: home, story, sections, latest, search, past issues, saved, policy pages.
    Gujarati at `/`, English at `/en`, Hindi at `/hi`.
  - Design: Washington Post-style tokens and motion (loading bar, reading bar, skeletons,
    page transitions). The lead is sized by importance (the Guardian's boost levels: 7.5,
    9.5, 11). Sections are a wide row or small boxes three to a row, and a story shows once
    per page.
  - Story pages: a byline block, the photo full screen, read-also and related stories.
  - Also: instant search, and a BBC-style focus ring.
  - **New on 26 Oct:** most read (`reads` table; `/api/read`, one count per browser), an
    installable app with offline reading (`app/manifest.ts`, `public/sw.js`, production
    only), and "more on this" (stories sharing three engine key words).
  - Rules: lines and header icons line up with the page's edges. A row shows photos only
    when all its cards have one. An older printed paper is called "the latest", never
    "today's".
- **Checks:**
  - `site.yml` builds the site and runs `site/test/a11y.mjs` (axe, WCAG 2 AA, phone and
    desktop, light and dark; a serious problem fails it).
  - The engine has `npx --prefix site tsc -p site/engine` and
    `node --experimental-strip-types site/engine/selftest.ts`.
- **To work on the site:** run `CK_SAMPLE=1 npm run dev --prefix site`. It opens on
  http://localhost:3200 with 22 Oct's sample stories and needs no keys. Check layout at
  390, 800, 1440 and 2000 px wide; the user's screen is about 2000 px.

**Aavtikal (આવતીકાલ), the flagship section (28-29 Oct):** long articles on AI, tech, science
and politics at `/aavtikal` (and `/en/aavtikal`, `/hi/aavtikal`), linked from the daily site's
sections row, menu and footer. Look modelled on Pirate Wires, measured in
`docs/website/FLAGSHIP.md`; the beat's name sits on the plain page, never on a colour block
(the user, 28 Oct). Its own table `features`, so the daily queries never meet it. Code:
`site/lib/flagship.ts`, `site/components/flagship/`, `site/views/Flagship.tsx`. Articles are
published from `site/pipeline/features/<date>.json` by `site-features.yml` (photos copied
into the site's store, credited in captions); 11 explainers went live on 28 Oct, all by the
AI desk. Next for it: the editor page (shared with the daily site's), then an engine that
drafts features and always holds them for the editor; Hindi translations; the WhatsApp channel.

**The engine's schedule (checked 29 Oct):** GitHub starts `site-engine.yml` only every 4 to 6
hours, not every 15 minutes (11 runs from 26 to 28 Oct), so few stories reach the site. It
needs an outside timer calling the workflow's dispatch API (the user's to set up: a token).

**Next (the user's list, in order):**
1. Check the engine's first scheduled hours and show the user the first stories that went
   live. Fix what the logs show (only in `site/`).
2. The user adds the Telegram secrets; then test an approval end to end.
3. Keep polishing the UI from the user's screenshots. They care about alignment, a
   professional feel, motion and the reading experience. They compare the site to the
   Washington Post.
4. Later: the editor page on the site (Google sign-in); leaders' birthdays (an edited image
   and a draft email, **never sent**; ROADMAP §3.3); point `capitalkranti.co.in` at Vercel,
   then set `SITE_URL` so search engines may index it.
5. **Much later, only when the user says:** the social media desk (X, Instagram, Facebook,
   YouTube Shorts). The user explicitly put it after the website and the content pipeline.
