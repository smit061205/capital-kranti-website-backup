// A story (DESIGN.md §3.5), with its trust pieces (§3.4) and NewsArticle markup for Google.
import { serverVoice } from "../lib/listen.ts";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Lang, Story } from "../lib/types.ts";
import { largest, pic, shareCopy, SIZES } from "../lib/photo.ts";
import { missingMeta, pageMeta, langsOf } from "../lib/meta.ts";
import { article, breadcrumbs, JsonLd } from "../lib/jsonld.tsx";
import { moreOnSubject, storiesIn, storyById as loadStory } from "../lib/db.ts";
import { href, SIZE_LETTER, t } from "../lib/i18n.ts";
import { placeOf, sectionName } from "../lib/sections.ts";
import { dateText, minutes, num, paragraphs, timeText } from "../lib/format.ts";
import { PAPER, PREFERRED_SOURCE, SITE_URL } from "../lib/site.ts";
import { Cmp, Credit, Head, MoreOn, Std, strong, words } from "../components/cards.tsx";
import CountRead from "../components/CountRead.tsx";
import { Flag, Star } from "../components/icons.tsx";
import ArticleTools from "../components/ArticleTools.tsx";
import ReadProgress from "../components/ReadProgress.tsx";
import PhotoZoom from "../components/PhotoZoom.tsx";
import { cache, ViewTransition } from "react";
import Frame from "../components/Frame.tsx";
import AdSlot from "../components/AdSlot.tsx";

const STORY_ID = /^[a-z][a-z0-9-]{1,40}$/;
/** A story of a suicide ends with where help is (the Press Council of India's norms for reporting suicide, after the
 *  WHO's; 10 Nov): Tele-MANAS, the Government of India's free mental-health helpline, 14416, day and night. */
const ABOUT_SUICIDE = /આત્મહત્યા|આપઘાત|જીવન ટૂંકાવ|જીવનલીલા સંકેલ|ગળાફાંસો/;
const HELP: Record<Lang, [string, string]> = {
  gu: ["મદદ ઉપલબ્ધ છે: તમે કે તમારું કોઈ ઓળખીતું મુશ્કેલ સમયમાંથી પસાર થતું હોય તો ભારત સરકારની ટેલી-માનસ હેલ્પલાઇન ", " પર ફોન કરો (૨૪ કલાક, નિઃશુલ્ક)."],
  en: ["Help is available: if you or someone you know is going through a hard time, call Tele-MANAS, the Government of India's helpline, on ", " (24 hours, free)."],
  hi: ["मदद उपलब्ध है: अगर आप या आपका कोई परिचित कठिन समय से गुज़र रहा है, तो भारत सरकार की टेली-मानस हेल्पलाइन ", " पर कॉल करें (24 घंटे, निःशुल्क)।"],
};
/** A story read once per page, though its title data and its page both ask for it */
const storyById = cache(loadStory);

/** A story page's title, description, language versions and share preview. */
export async function articleMeta(id: string, lang: Lang) {
  const s = STORY_ID.test(id) ? await storyById(id) : null;
  if (!s) return missingMeta(lang);
  const w = words(s, lang);
  return pageMeta({ lang, path: `/news/${s.id}`, title: w.headline, description: w.deck || w.body.slice(0, 160),
                    image: s.photo ? shareCopy(s.photo) : lang === "gu" && s.share ? `${SITE_URL}${s.share}` : null,
                    article: { publishedAt: s.publishedAt, updatedAt: s.editedAt ?? s.publishedAt }, langs: langsOf(s) });
}

/** NewsArticle and its breadcrumbs for Google; an untranslated copy describes the Gujarati page it shows. */
function articleLd(s: Story, lang: Lang) {
  const shown: Lang = langsOf(s).includes(lang) ? lang : "gu";
  const place = placeOf(s);
  const w = words(s, shown);
  return [
    article({ url: `${SITE_URL}${href(shown, `/news/${s.id}`)}`, lang: shown, headline: w.headline, description: w.deck, section: sectionName(s.tier, shown),
              publishedAt: s.publishedAt, updatedAt: s.editedAt ?? s.publishedAt,
              // its photo, else its own picture with its headline (made for the Gujarati only)
              image: s.photo ? shareCopy(s.photo) : shown === "gu" && s.share ? `${SITE_URL}${s.share}` : null, basedOn: s.source?.url ?? s.sources[0]?.url,
              author: s.byEditor ? "editor" : { name: t(shown, "desk"), url: `${SITE_URL}${href(shown, "/desk")}` },
              words: w.body.split(/\s+/).filter(Boolean).length }),
    breadcrumbs(shown, [{ name: PAPER[shown].name, path: "/" }, { name: sectionName(s.tier, shown), path: `/section/${s.tier}` },
      ...(place ? [{ name: sectionName(place, shown), path: `/section/${place}` }] : []), { name: w.headline, path: `/news/${s.id}` }]),
  ];
}

export default async function Article({ id, lang }: { id: string; lang: Lang }) {
  // an address that can't be a story's isn't looked up (10 Nov)
  const s = STORY_ID.test(id) ? await storyById(id) : null;
  if (!s) notFound();
  const [related, more] = await Promise.all([storiesIn(s.tier, 6), moreOnSubject(s.id)]);
  const w = words(s, lang);
  const url = `${SITE_URL}${href(lang, `/news/${s.id}`)}`;
  // "Updated" only when the editor changed the story's words (10 Nov: its translation, photo or one more source coming
  // in minutes later moved the story's own clock, and nearly every story said "Updated")
  const changed = !!s.editedAt && Date.parse(s.editedAt) - Date.parse(s.publishedAt) > 5 * 60_000;
  const toolWords = Object.fromEntries((["share", "shareShort", "copy", "copied", "save", "saved", "savedToast", "unsavedToast", "size", "seeSaved", "savedOffline", "listen", "listenStop"] as const)
    .map((k) => [k, t(lang, k)])) as Parameters<typeof ArticleTools>[0]["words"];
  const others = related.filter((x) => x.id !== s.id && !more.some((m) => m.id === x.id));
  const paras = paragraphs(w.body);
  const place = placeOf(s);
  // a long story carries one related story inside it, after its third paragraph (as news sites do)
  const inline = paras.length >= 5 ? others.find((x) => x.photo) ?? others[0] : undefined;
  const after = others.filter((x) => x !== inline).slice(0, 3);
  // the further photos (the editor's own reports) spread evenly through the text, after the paragraph nearest each place
  const shotsAfter = (i: number) => s.gallery.filter((_, j) => Math.max(0, Math.min(paras.length - 1, Math.round(((j + 1) * paras.length) / (s.gallery.length + 1)) - 1)) === i);
  const mail = `mailto:${PAPER.email}?subject=${encodeURIComponent(`${t(lang, "reportBody")} ${s.id}`)}&body=${encodeURIComponent(`${w.headline}\n${url}\n\n`)}`;

  return (
    <Frame lang={lang} path={`/news/${s.id}`} section={s.tier} bottomBar={false}>
      <JsonLd items={articleLd(s, lang)} />
      <ReadProgress target=".art" />
      <CountRead id={s.id} />
        <article className="art" lang={w.translated || lang === "gu" ? lang : "gu"}>
          <div className="crumbs"><Link prefetch={false} href={href(lang, `/section/${s.tier}`)}>{sectionName(s.tier, lang)}</Link>
            {place && <><span className="secsep" aria-hidden="true">›</span><Link prefetch={false} href={href(lang, `/section/${place}`)}>{sectionName(place, lang)}</Link></>}</div>
          {lang !== "gu" && !w.translated && <p className="fix" lang={lang}>{t(lang, "noEnglish")}</p>}
          {s.corrections.map((c, i) => (
            <p key={i} className="fix">{t(lang, "correction")}, {dateText(c.at, lang)}: {lang === "en" && c.en ? c.en : c.gu}</p>
          ))}
          <h1>{w.headline}</h1>
          {w.deck && <p className="stand">{w.deck}</p>}
          {/* the editor's own reports carry the editor's name; the engine's stories the desk's, with the editor who answers for the paper */}
          <p className="byl">{t(lang, "by")} <b>{s.byEditor ? PAPER.editor[lang] : <Link prefetch={false} href={href(lang, "/desk")}>{t(lang, "desk")}</Link>}</b>, {PAPER[lang].place}
            {!s.byEditor && <> · {t(lang, "editorTitle")}: {PAPER.editor[lang]}</>}</p>
          <p className="byt">{dateText(s.publishedAt, lang)}, {timeText(s.publishedAt, lang)}
            {changed && <> · {t(lang, "updatedAt")} {timeText(s.editedAt!, lang)}</>}
            {" · "}{num(minutes(w.body), lang)} {t(lang, "min")}</p>
          {/* the engine's stories say how they were made (Google's guidance on AI content, and Google News's transparency rules) */}
          {!s.byEditor && <p className="ainote">{t(lang, "aiNote")} <Link prefetch={false} href={href(lang, "/how-we-check")}>{t(lang, "aiHow")}</Link></p>}
          <ArticleTools id={s.id} url={url} headline={w.headline} savedHref={href(lang, "/saved")} letter={SIZE_LETTER[lang]} words={toolWords}
                        lang={w.translated || lang === "gu" ? lang : "gu"} voice={serverVoice()}
                        version={String(Date.parse(s.editedAt ?? s.publishedAt) / 1000)} />
          {s.photo && (
            <figure className={strong(s) ? "wide-ph" : "in-ph"}>
              <PhotoZoom src={largest(s.photo)} width={s.photo.width} height={s.photo.height} alt={w.caption || w.headline}
                         caption={w.caption} label={t(lang, "zoom")} close={t(lang, "close2")}>
                <ViewTransition name={`photo-${s.id}`} share="morph" default="none">
                  <span className="phw"><img className="ph" {...pic(s.photo, SIZES.inside)} fetchPriority="high" width={s.photo.width} height={s.photo.height} alt={w.caption || w.headline} /></span>
                </ViewTransition>
              </PhotoZoom>
              {w.caption && <figcaption>{w.caption}<Credit s={s} lang={lang} /></figcaption>}
            </figure>
          )}
          <div className="body">
            {paras.map((p, i) => (
              <div key={i} style={{ display: "contents" }}>
                <p>{p}</p>
                {shotsAfter(i).map((g) => (
                  <figure key={g.url} className="inph">
                    <PhotoZoom src={largest(g)} width={g.width} height={g.height} alt={w.headline} caption="" label={t(lang, "zoom")} close={t(lang, "close2")}>
                      <span className="phw"><img className="ph" {...pic(g, SIZES.inside)} width={g.width} height={g.height} alt={w.headline} loading="lazy" /></span>
                    </PhotoZoom>
                  </figure>
                ))}
                {inline && i === 2 && (
                  <aside className="readalso"><b>{t(lang, "readAlso")}</b><Cmp s={inline} lang={lang} /></aside>
                )}
                {/* a banner ad after the fifth paragraph of a long story, when one is running (components/AdSlot.tsx) */}
                {i === 4 && paras.length >= 8 && <AdSlot slot="mid" lang={lang} />}
              </div>
            ))}
          </div>
          {ABOUT_SUICIDE.test(`${s.headline} ${s.deck} ${s.body.slice(0, 700)}`) && (
            <p className="fix" lang={lang}>{HELP[lang][0]}<a href="tel:14416"><b>{num("14416", lang)}</b></a>{HELP[lang][1]}</p>
          )}
          {more.length > 0 && <MoreOn stories={more} lang={lang} />}
          <div className="srcbox">
            <h2>{t(lang, "srcTitle")}</h2>
            {/* each outlet once, with its first report (23 Nov: two reports from one outlet showed its name twice) */}
            {s.sources.length > 1 ? (
              <ul className="srcs">{s.sources.filter((x, i, all) => all.findIndex((y) => y.name === x.name) === i)
                .map((x) => <li key={x.url}><a href={x.url} target="_blank" rel="noopener">{x.name}</a></li>)}</ul>
            ) : s.source ? <a href={s.source.url} target="_blank" rel="noopener">{s.source.name}{s.source.office ? `, ${s.source.office}` : ""}</a>
                      : <span>{t(lang, "desk")}</span>}
            <a className="report" href={mail}><Flag />{t(lang, "report")}</a>
          </div>
          <a className="prefsrc" href={PREFERRED_SOURCE} target="_blank" rel="noopener"><Star />{t(lang, "prefSource")}</a>
          <AdSlot slot="end" lang={lang} />
          {after.length > 0 && (
            <section className="ctr"><Head label={t(lang, "related")} to={href(lang, `/section/${s.tier}`)} />
              <div className="rellist">{after.map((x) => <Std key={x.id} s={x} lang={lang} sec={false} photo={false} />)}</div></section>
          )}
        </article>
    </Frame>
  );
}
