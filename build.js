#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const DATA_PATH = path.join(ROOT, "episodes.json");
const ASSETS = path.join(ROOT, "assets");
const OUT = path.join(ROOT, "public");

// WordPress page shortlinks found in HTTrack "Page has moved" stubs.
// Contact and privacy/appreciate pages are not rebuilt; send people to About or home.
const PAGE_SHORTLINKS = {
  281: "/about/", // About
  461: "/", // Privacy Policy — not recreated
  611: "/about/", // Contact — no form on the new site
  761: "/", // Appreciate / support — no signup or social widgets
};

// Root hashed index*.html files from HTTrack, keyed by WordPress ?p= id.
const HTTRACK_INDEX_FILES = {
  "index90ee.html": 1371,
  "index46de.html": 551,
  "index2bd3.html": 861,
  "index78e6.html": 1161,
  "index7886.html": 1191,
  "index111c.html": 1901,
  "index688e.html": 2141,
  "index8fb7.html": 2341,
  "index47f0.html": 2441,
  "index0c81.html": 2671,
  "indexfb81.html": 2731,
  "indexa6de.html": 2921,
  "indexa487.html": 3151,
  "indexb726.html": 3451,
  "indexd4fd.html": 3521,
  "index73e1.html": 3601,
  "indexace5.html": 3671,
  "index176d.html": 3751,
  "index7a2b.html": 3801,
  "index2591.html": 1821,
  "index0cca.html": 2011,
  "index73fa.html": 281,
  "indexfe24.html": 461,
  "indexb702.html": 611,
  "index5e02.html": 761,
};

// Truncated slug folders from the HTTrack/Azure path-length limit.
const TRUNCATED_SLUGS = {
  "4-peace-in-the-middle-east-and-on-your-street-s":
    "4-peace-in-the-middle-east-and-on-your-street-steven-rubenstein-of-agreedis-org",
  "find-focus-compassion-jv-crum-iii-conscious-wor":
    "find-focus-compassion-jv-crum-iii-conscious-world-conscious-millionaire",
};

// Root-style episode filenames saved by HTTrack (many of the HTML bodies were 404s).
const LEGACY_EPISODE_FILES = [
  "CP0001_Why_Compassion_Plans_with_Bentley_Davis.html",
  "CP_0002_Running_over_the_Debt_Monster_-_James_Kinson_of_Cash_Car_Convert.html",
  "CP_0003_Empowering_Other_People_-_Ellory_Wells.html",
  "CP_0004_Peace_in_the_middle_east_and_on_your_street_-_Steven_Rubenstein_of_Agreedis_org.html",
  "CP0005_Marketing_is_compassion_with_Tad_Hargraves_of_MarketingForHippies.html",
  "CP0006_Forgiving_Bullies_with_Melissa_Wilson_from_theGrassGetsGreener.html",
  "CP0007_Battling_Misinformation_with_Shane_Greenup_of_rbutr.html",
  "CP0008_Easing_Difficult_Pregnancies_with_Rachel_Dewell_of_Hyper_G_Pregnancy.html",
  "CP0009_Suicidal_Thoughts_with_Timothy_Lawson_of_One2ManyProject.html",
  "CP0010_Saving_the_Third_World_with_Gavin_and_Nicole_Welch.html",
  "CP0011_Empowering_Citizens_with_Tom_and_Felipe_from_Poplus_org.html",
  "CP0012_Easing_Childrens_Pain_with_David_Rose_from_ToGiveASmile.html",
  "CP0013_Saving_our_Future_through_education_with_Shawn_Scott_with_Schoolboard.html",
  "CP0014_How_to_Disrupt_Compassionately_with_Evo_Terra_of_bigbounce.html",
  "CP0015_Find_and_Focus_Your_Compassion_with_JV_Crum_III_from_Conscious_World_Foundation_and_Conscious_Millionaire.html",
  "CP0015_Find_and_Focus_Your_Compassion_with_JV_Crum_III_from_Conscious_World_Foundation_and_Conscious_Millionaire.ae",
  "CP0016_Inspiring_the_World_with_Robert_Neely_from_InspireMore.html",
  "CP0017_Collaboration_Saves_the_day_with_Lucas_Cioffi_of_QiqoChat.html",
  "CP0018_Improv_Builds_Compassion_with_Gary_Ware_of_Breakthrough_Cocktail.html",
  "CP0019_What_is_your_generosity_philosophy_with_Kim_Trumbo_of_Generosity_Philosophy.html",
  "Q0001_Compassion_moves_to_Vegas_-_Rachel_Rofe.html",
  "Q0002_Unromantic_Love_Esther_Day_August_3_TFIOS.html",
];

const LEGACY_FILE_PREFIXES = [
  "/",
  "/about/",
  "/page/2/",
  "/page/3/",
  "/blog/author/bentley-davis/",
  "/blog/author/bentley-davis/page/2/",
  "/blog/author/bentley-davis/page/3/",
  "/blog/tag/improv/",
  "/blog/tag/quickie/",
  "/blog/4-peace-in-the-middle-east-and-on-your-street-s/",
  "/blog/find-focus-compassion-jv-crum-iii-conscious-wor/",
];

function esc(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function episodePath(slug, trailingSlash = true) {
  return trailingSlash ? `/blog/${slug}/` : `/blog/${slug}`;
}

function episodeUrl(site, slug) {
  const base = site.url.replace(/\/$/, "");
  return `${base}${episodePath(slug)}`;
}

function youtubeWatchUrl(id) {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
}

function isListed(ep) {
  return ep.listed === true && Boolean(ep.youtube_id || ep.audio_url);
}

function episodeImageSrc(ep) {
  if (ep.image) return ep.image;
  if (ep.youtube_id) {
    return `https://i.ytimg.com/vi/${encodeURIComponent(ep.youtube_id)}/hqdefault.jpg`;
  }
  return null;
}

function episodeImageBlock(ep, { linked = false } = {}) {
  const src = episodeImageSrc(ep);
  if (!src) return "";
  const img = `<img src="${esc(src)}" alt="${esc(ep.title)}">`;
  if (linked) {
    return `      <a class="front-index-thumbnail" href="${esc(episodePath(ep.slug))}">${img}</a>\n`;
  }
  return `      <div class="single-post-thumbnail">${img}</div>\n`;
}

function formatDate(pubDate) {
  const d = new Date(pubDate);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

function layout({ title, body, extraHead = "", current = "" }) {
  const episodesClass = current === "episodes" ? " class=\"current-menu-item\"" : "";
  const aboutClass = current === "about" ? " class=\"current-menu-item\"" : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <title>${esc(title)}</title>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css?family=Lato:100,300,400,400italic,700,900,900italic%7CPT+Serif:400,700,400italic,700italic">
  <link rel="stylesheet" href="/styles.css">
  <link rel="alternate" type="application/rss+xml" title="Compassion Plans" href="/feed/podcast/">
  <link rel="icon" href="/favicon.ico" sizes="any">
  <link rel="icon" type="image/svg+xml" href="/favicon.svg">
  <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <link rel="manifest" href="/site.webmanifest">
${extraHead}</head>
<body>
  <header id="masthead" class="site-header" role="banner">
    <div class="site-branding">
      <picture class="header-art">
        <source srcset="/images/header-dark.png" media="(prefers-color-scheme: dark)">
        <img src="/images/header.png" alt="" width="1280" height="300">
      </picture>
      <div class="title-box">
        <p class="site-title"><a href="/" rel="home">${esc("Compassion Plans")}</a></p>
        <p class="site-description">${esc("inspiration and tactics to save the world")}</p>
      </div>
    </div>
    <nav id="site-navigation" class="main-navigation" role="navigation">
      <ul class="menu">
        <li${episodesClass}><a href="/">Episodes</a></li>
        <li${aboutClass}><a href="/about/">About</a></li>
      </ul>
    </nav>
  </header>
${body}
  <footer class="site-footer">
    <p><a href="/">Compassion Plans</a> · <a href="/about/">About</a> · <a href="/feed/podcast/">Podcast feed (RSS)</a></p>
  </footer>
</body>
</html>
`;
}

function paragraphs(text) {
  return String(text || "")
    .split(/\n\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `      <p>${esc(p)}</p>`)
    .join("\n");
}

function collectLinkUrls(ep) {
  const urls = [];
  const html = `${ep.intro_html || ""}${ep.notes_html || ""}`;
  for (const match of html.matchAll(/\shref="(https:\/\/[^"]+)"/g)) {
    urls.push(match[1]);
  }
  for (const link of ep.links || []) {
    if (link && link.url) urls.push(link.url);
    if (link && link.suffix_url) urls.push(link.suffix_url);
  }
  return urls;
}

function showLinkItem(link) {
  const before = link.before ? esc(link.before) : "";
  const after = link.after ? esc(link.after) : "";
  let suffix = "";
  if (link.suffix_text && link.suffix_url) {
    suffix = `<a href="${esc(link.suffix_url)}">${esc(link.suffix_text)}</a>`;
  } else if (link.suffix_text) {
    suffix = esc(link.suffix_text);
  }
  return `        <li>${before}<a href="${esc(link.url)}">${esc(link.text)}</a>${after}${suffix}</li>`;
}

function episodeContent(ep) {
  const parts = [];
  if (ep.intro_html) {
    parts.push(ep.intro_html.replace(/\s+$/, ""));
  } else if (ep.description) {
    parts.push(paragraphs(ep.description));
  }
  if (ep.notes_html) {
    parts.push(ep.notes_html.replace(/\s+$/, ""));
  }
  const links = (ep.links || []).filter((link) => link && link.text && link.url);
  if (links.length) {
    parts.push(`      <div class="show-links">
        <h2>Links from the Show</h2>
        <ul>
${links.map(showLinkItem).join("\n")}
        </ul>
      </div>`);
  }
  if (!parts.length) return "";
  return `      <div class="entry-content">
${parts.join("\n")}
      </div>`;
}

function homePage(site, episodes) {
  const listed = episodes
    .filter(isListed)
    .slice()
    .sort((a, b) => Date.parse(b.pubDate) - Date.parse(a.pubDate));
  const items = listed
    .map((ep) => {
      const date = formatDate(ep.pubDate);
      const excerpt = ep.description
        ? `      <div class="entry-content">\n        <p>${esc(ep.description)}</p>\n      </div>\n`
        : "";
      const thumb = episodeImageBlock(ep, { linked: true });
      const boxClass = episodeImageSrc(ep) ? "index-box has-thumbnail" : "index-box";
      return `    <article>
${thumb}      <div class="${boxClass}">
        <header class="entry-header">
          <h2 class="entry-title"><a href="${esc(episodePath(ep.slug))}">${esc(ep.title)}</a></h2>
          ${date ? `<p class="entry-meta"><time datetime="${esc(ep.pubDate)}">${esc(date)}</time></p>` : ""}
        </header>
${excerpt}        <p class="continue-reading"><a href="${esc(episodePath(ep.slug))}">Continue reading</a></p>
      </div>
    </article>`;
    })
    .join("\n");
  const extraHead = "";
  const intro = site.intro
    ? `    <div class="intro-box">
      <h1 class="page-title">${esc(site.name)}</h1>
${paragraphs(site.intro)}
    </div>\n`
    : "";
  return layout({
    title: `${site.name} – ${site.tagline || site.description}`,
    extraHead,
    current: "episodes",
    body: `  <div class="site-content">
    <main class="site-main" role="main">
${intro}${items}
    </main>
  </div>`,
  });
}

function videoBlock(ep) {
  const embedId = encodeURIComponent(ep.youtube_id);
  return `        <div class="video">
          <iframe
            src="https://www.youtube-nocookie.com/embed/${embedId}"
            title="${esc(ep.title)}"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowfullscreen
            referrerpolicy="strict-origin-when-cross-origin"
          ></iframe>
        </div>`;
}

function formatDuration(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

function formatMegabytes(bytes) {
  return `${(Number(bytes) / (1024 * 1024)).toFixed(1)} MB`;
}

function audioBlock(ep) {
  const meta = [];
  if (ep.duration_seconds) meta.push(formatDuration(ep.duration_seconds));
  if (ep.audio_bytes) meta.push(formatMegabytes(ep.audio_bytes));
  const info = meta.length ? ` <span class="audio-info">(${esc(meta.join(" · "))})</span>` : "";
  return `        <div class="audio-player">
          <audio controls preload="none" src="${esc(ep.audio_url)}">
            Your browser can’t play this audio. <a href="${esc(ep.audio_url)}">Download the MP3</a>.
          </audio>
          <p class="audio-download"><a href="${esc(ep.audio_url)}" download>Download MP3</a>${info}</p>
        </div>`;
}

function unavailableBlock() {
  return `        <p class="notice">The audio for this episode has been lost.</p>`;
}

function episodePage(site, ep, prev, next) {
  const mediaParts = [];
  if (ep.audio_url) mediaParts.push(audioBlock(ep));
  if (ep.youtube_id) mediaParts.push(videoBlock(ep));
  if (mediaParts.length === 0) mediaParts.push(unavailableBlock());
  const media = mediaParts.join("\n");
  const date = formatDate(ep.pubDate);
  const desc = episodeContent(ep);
  const nav = [];
  if (prev) {
    nav.push(
      `<a class="nav-previous" href="${esc(episodePath(prev.slug))}">Previous: ${esc(prev.title)}</a>`
    );
  }
  nav.push(`<a class="nav-home" href="/">All episodes</a>`);
  if (next) {
    nav.push(
      `<a class="nav-next" href="${esc(episodePath(next.slug))}">Next: ${esc(next.title)}</a>`
    );
  }
  const thumb = episodeImageBlock(ep);
  const boxClass = episodeImageSrc(ep) ? "index-box has-thumbnail" : "index-box";
  return layout({
    title: `${ep.title} — ${site.name}`,
    body: `  <div class="site-content single">
    <main class="site-main" role="main">
${thumb}      <article class="${boxClass}">
        <header class="entry-header">
          <h1 class="entry-title">${esc(ep.title)}</h1>
          ${date ? `<p class="entry-meta"><time datetime="${esc(ep.pubDate)}">${esc(date)}</time></p>` : ""}
        </header>
${media}
${desc}
      </article>
      <nav class="post-navigation">
        ${nav.join("\n        ")}
      </nav>
    </main>
  </div>`,
  });
}

function aboutPage(site) {
  return layout({
    title: `About — ${site.name}`,
    current: "about",
    body: `  <div class="site-content single">
    <main class="site-main" role="main">
      <article class="index-box">
        <header class="entry-header">
          <h1 class="entry-title">About</h1>
        </header>
        <div class="entry-content">
${paragraphs(site.intro)}
        </div>
      </article>
    </main>
  </div>`,
  });
}

function notFoundPage(site) {
  return layout({
    title: `Page not found — ${site.name}`,
    body: `  <div class="site-content single">
    <main class="site-main" role="main">
      <article class="index-box">
        <header class="entry-header">
          <h1 class="entry-title">Page not found</h1>
        </header>
        <div class="entry-content">
          <p>That address isn’t on this site.</p>
          <p><a href="/">All episodes</a></p>
        </div>
      </article>
    </main>
  </div>`,
  });
}

function rfc822(pubDate) {
  return new Date(pubDate).toUTCString().replace("GMT", "+0000");
}

function rssFeed(site, episodes) {
  const listed = episodes
    .filter((ep) => isListed(ep) && ep.audio_url)
    .slice()
    .sort((a, b) => Date.parse(b.pubDate) - Date.parse(a.pubDate));
  const base = site.url.replace(/\/$/, "");
  const selfUrl = `${base}${site.feed_path || "/feed/podcast/"}`;
  const cover = `${base}${site.cover}`;
  const lastBuild = listed.length ? rfc822(listed[0].pubDate) : rfc822(new Date());
  const items = listed
    .map((ep) => {
      const text = (ep.description || "").trim();
      const extra = [];
      if (ep.episode_number) extra.push(`      <itunes:episode>${ep.episode_number}</itunes:episode>`);
      extra.push(`      <itunes:episodeType>${ep.episode_type === "bonus" ? "bonus" : "full"}</itunes:episodeType>`);
      return `    <item>
      <title>${esc(ep.title)}</title>
      <link>${esc(episodeUrl(site, ep.slug))}</link>
      <guid isPermaLink="false">${esc(ep.guid)}</guid>
      <pubDate>${esc(ep.pubDate)}</pubDate>
      <description>${esc(text)}</description>
      <enclosure url="${esc(ep.audio_url)}" length="${ep.audio_bytes}" type="audio/mpeg"/>
      <itunes:title>${esc(ep.title)}</itunes:title>
      <itunes:author>${esc(site.author)}</itunes:author>
      <itunes:summary>${esc(text)}</itunes:summary>
      <itunes:duration>${esc(formatDuration(ep.duration_seconds))}</itunes:duration>
      <itunes:explicit>false</itunes:explicit>
${extra.join("\n")}
    </item>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">
  <channel>
    <title>${esc(site.name)}</title>
    <link>${esc(site.url)}</link>
    <description>${esc(site.description)}</description>
    <language>${esc(site.language || "en-US")}</language>
    <lastBuildDate>${lastBuild}</lastBuildDate>
    <atom:link href="${esc(selfUrl)}" rel="self" type="application/rss+xml"/>
    <image>
      <url>${esc(cover)}</url>
      <title>${esc(site.name)}</title>
      <link>${esc(site.url)}</link>
    </image>
    <itunes:author>${esc(site.author)}</itunes:author>
    <itunes:subtitle>${esc(site.itunes_subtitle || site.description)}</itunes:subtitle>
    <itunes:summary>${esc(site.itunes_summary || site.description)}</itunes:summary>
    <itunes:owner>
      <itunes:name>${esc(site.author)}</itunes:name>
      <itunes:email>${esc(site.owner_email)}</itunes:email>
    </itunes:owner>
    <itunes:image href="${esc(cover)}"/>
    <itunes:category text="Business">
      <itunes:category text="Non-Profit"/>
    </itunes:category>
    <itunes:category text="Society &amp; Culture"/>
    <itunes:explicit>false</itunes:explicit>
    <itunes:type>episodic</itunes:type>
${items}
  </channel>
</rss>
`;
}

function styles() {
  return `/* Modeled on the old Simone theme, without social widgets or signup forms.
   Vertical rhythm is locked to the 20px graph-paper grid. */

* { box-sizing: border-box; }

:root {
  color-scheme: light dark;
  --page-bg: #f6f3e9;
  --grid-minor: #c5d8ee;
  --grid-major: #9ebbd8;
  --grid-size: 20px;
  --grid-major-size: 100px;
  --col-max: 780px;
  --col-width: min(var(--col-max), round(down, 100vw, var(--grid-size)));
  --thumb-height: 240px;
  --space: var(--grid-size);
  --space-2: calc(2 * var(--grid-size));
  --space-3: calc(3 * var(--grid-size));
  --space-4: calc(4 * var(--grid-size));
  --text: #404040;
  --heading: #000;
  --link: #002e7c;
  --link-hover: #002e7c;
  --card-bg: #fffdf7;
  --card-border: var(--grid-major);
  --title-box-bg: hsla(0, 0%, 100%, 0.7);
  --title-box-border: hsla(0, 0%, 100%, 0.3);
  --brand: #002e7c;
  --nav-bg: #313131;
  --nav-text: #fff;
  --nav-hover: #4d4d4d;
  --nav-current-bg: #fff;
  --nav-current-text: #313131;
  --meta: #666;
  --thumb-bg: var(--card-bg);
  --footer-bg: #fffdf7;
  --footer-text: #333;
  --video-bg: #000;
  --audio-bg: #eef4fb;
}

@media (prefers-color-scheme: dark) {
  :root {
    --page-bg: #0a3a6b;
    --grid-minor: rgba(170, 230, 255, 0.28);
    --grid-major: rgba(210, 245, 255, 0.5);
    --text: #e7f4ff;
    --heading: #f5fbff;
    --link: #9ad8ff;
    --link-hover: #c8ecff;
    --card-bg: #0c4780;
    --card-border: var(--grid-major);
    --title-box-bg: rgba(8, 32, 64, 0.72);
    --title-box-border: rgba(210, 245, 255, 0.35);
    --brand: #e8f4ff;
    --nav-bg: #313131;
    --nav-text: #fff;
    --nav-hover: #4d4d4d;
    --nav-current-bg: #fff;
    --nav-current-text: #313131;
    --meta: #9ec0d8;
    --footer-bg: #08325c;
    --footer-text: #d5ecf8;
    --video-bg: #000;
    --audio-bg: #093563;
  }
}

html {
  font-size: 62.5%;
  color-scheme: light dark;
}

body {
  margin: 0;
  min-height: 100vh;
  background-color: var(--page-bg);
  background-image:
    linear-gradient(var(--grid-major) 1px, transparent 1px),
    linear-gradient(90deg, var(--grid-major) 1px, transparent 1px),
    linear-gradient(var(--grid-minor) 1px, transparent 1px),
    linear-gradient(90deg, var(--grid-minor) 1px, transparent 1px);
  background-size:
    var(--grid-major-size) var(--grid-major-size),
    var(--grid-major-size) var(--grid-major-size),
    var(--grid-size) var(--grid-size),
    var(--grid-size) var(--grid-size);
  /* Origin sits on the left edge of the centered content column. */
  background-position: calc(50% - (var(--col-width) / 2)) 0;
  background-repeat: repeat;
  font-size: 2rem;
  font-family: "PT Serif", serif;
  line-height: var(--space-2);
  color: var(--text);
}

a {
  color: var(--link);
  text-decoration: none;
}

a:hover, a:focus {
  color: var(--link-hover);
  text-decoration: underline;
}

h1, h2, h3, h4 {
  font-family: "Lato", sans-serif;
  font-weight: 900;
  color: var(--heading);
  word-break: break-word;
}

/* Shared column: a whole number of 20px squares, centered with the grid. */
.site-main {
  width: var(--col-width);
  margin-left: auto;
  margin-right: auto;
}

.site-header {
  width: 100%;
}

.site-branding {
  position: relative;
  padding: var(--space-3) 0;
  text-align: center;
  overflow: hidden;
}

.header-art,
.header-art img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.header-art img {
  display: block;
  object-fit: cover;
  object-position: center;
  pointer-events: none;
}

.title-box {
  position: relative;
  z-index: 1;
  width: min(620px, var(--col-width));
  margin-left: auto;
  margin-right: auto;
  padding: var(--space-2);
  background: var(--title-box-bg);
  box-shadow: inset 0 0 0 1px var(--title-box-border);
}

.site-title {
  margin: 0;
  padding: 0 0 var(--space);
  font-family: "Lato", sans-serif;
  font-weight: 700;
  font-size: 4rem;
  text-transform: uppercase;
  line-height: var(--space-3);
}

.site-title a {
  color: var(--brand);
  text-decoration: none;
}

.site-title a:hover,
.site-title a:focus {
  color: var(--brand);
}

.site-description {
  margin: 0;
  font-family: "Lato", sans-serif;
  font-weight: 700;
  font-size: 2rem;
  line-height: var(--space-2);
  color: var(--brand);
}

.main-navigation {
  display: block;
  width: 100%;
  clear: both;
  font-family: "Lato", sans-serif;
  text-transform: uppercase;
  background: var(--nav-bg);
}

.main-navigation ul {
  margin: 0;
  padding-left: 0;
  list-style: none;
}

.main-navigation li {
  float: left;
}

.main-navigation a {
  display: block;
  padding: var(--space) var(--space);
  font-size: 1.4rem;
  line-height: var(--space);
  color: var(--nav-text);
  text-decoration: none;
}

.main-navigation a:hover,
.main-navigation a:focus {
  color: var(--nav-text);
  background: var(--nav-hover);
  text-decoration: none;
}

.main-navigation .current-menu-item > a {
  color: var(--nav-current-text);
  background: var(--nav-current-bg);
}

.main-navigation::after {
  content: "";
  display: table;
  clear: both;
}

.site-content {
  padding-bottom: 0;
}

.site-content.single {
  background: transparent;
}

.site-main {
  padding: var(--space-2) 0;
}

.intro-box,
.index-box {
  margin: 0 0 var(--space-2);
  padding: var(--space-2);
  background: var(--card-bg);
  box-shadow: inset 0 0 0 1px var(--card-border);
}

.site-main > article {
  margin: 0 0 var(--space-2);
}

.site-main > article:last-child,
.site-main > .intro-box:last-child,
.site-main > .index-box:last-child {
  margin-bottom: 0;
}

.front-index-thumbnail,
.single-post-thumbnail {
  display: block;
  height: var(--thumb-height);
  margin: 0;
  overflow: hidden;
  background: var(--thumb-bg);
  box-shadow: inset 1px 0 0 var(--card-border), inset -1px 0 0 var(--card-border), inset 0 1px 0 var(--card-border);
}

.front-index-thumbnail img,
.single-post-thumbnail img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  object-position: center;
  background: var(--thumb-bg);
}

.index-box.has-thumbnail {
  margin-top: 0;
  box-shadow: inset 1px 0 0 var(--card-border), inset -1px 0 0 var(--card-border), inset 0 -1px 0 var(--card-border);
}

.page-title,
.entry-title {
  margin: 0 0 var(--space);
  font-weight: 900;
  font-size: 4rem;
  line-height: var(--space-3);
  color: var(--heading);
}

.entry-title a {
  color: var(--heading);
  text-decoration: none;
}

.entry-title a:hover,
.entry-title a:focus {
  color: var(--link);
  text-decoration: none;
}

.entry-meta {
  margin: 0 0 var(--space);
  font-size: 1.6rem;
  line-height: var(--space);
  color: var(--meta);
}

.intro-box p,
.entry-content p {
  margin: 0 0 var(--space-2);
  font-size: 2rem;
  line-height: var(--space-2);
}

.intro-box p:last-child,
.entry-content > p:last-child {
  margin-bottom: 0;
}

.entry-content a {
  color: var(--heading);
  text-decoration: underline;
}

.entry-content a:hover,
.entry-content a:focus {
  color: var(--link);
}

.entry-content h2 {
  margin: 0 0 var(--space);
  font-size: 2.4rem;
  line-height: var(--space-2);
}

.entry-content ul {
  margin: 0 0 var(--space-2);
  padding-left: var(--space-2);
}

.entry-content li {
  margin: 0 0 var(--space);
  font-size: 2rem;
  line-height: var(--space-2);
}

.entry-content li:last-child {
  margin-bottom: 0;
}

.entry-content blockquote {
  margin: 0 0 var(--space-2);
  padding: 0 0 0 var(--space);
  border-left: 3px solid var(--card-border);
}

.entry-content blockquote p {
  margin: 0;
}

.show-links {
  margin: var(--space-2) 0 0;
  padding-top: var(--space-2);
  box-shadow: inset 0 1px 0 var(--card-border);
}

.show-links h2 {
  margin: 0 0 var(--space);
  font-family: "Lato", sans-serif;
  font-weight: 900;
  font-size: 2.4rem;
  line-height: var(--space-2);
  color: var(--heading);
}

.show-links ul {
  margin: 0;
  padding-left: var(--space-2);
}

.show-links li {
  margin: 0 0 var(--space);
  font-size: 2rem;
  line-height: var(--space-2);
}

.show-links li:last-child {
  margin-bottom: 0;
}

.continue-reading {
  margin: 0;
  font-family: "Lato", sans-serif;
  font-weight: 700;
  font-size: 1.6rem;
  line-height: var(--space);
  text-transform: uppercase;
}

.continue-reading a {
  color: var(--heading);
}

.continue-reading a:hover,
.continue-reading a:focus {
  color: var(--link);
}

.video {
  position: relative;
  width: 100%;
  height: calc(20 * var(--grid-size));
  margin: 0 0 var(--space-2);
  background: var(--video-bg);
}

.video iframe {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
}

.audio-player {
  margin: 0 0 var(--space-2);
  padding: var(--space);
  background: var(--audio-bg);
  box-shadow: inset 0 0 0 1px var(--card-border);
  font-family: "Lato", sans-serif;
}

.audio-player audio {
  display: block;
  width: 100%;
  height: var(--space-3);
  accent-color: var(--link);
  color-scheme: light dark;
}

.audio-download {
  margin: var(--space) 0 0;
  font-size: 1.6rem;
  line-height: var(--space);
}

.audio-info {
  color: var(--meta);
}

.notice {
  margin: 0 0 var(--space-2);
  font-family: "Lato", sans-serif;
  font-weight: 700;
  font-size: 2rem;
  line-height: var(--space-2);
}

.post-navigation {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space) var(--space-2);
  margin: var(--space-2) 0 0;
  padding: 0;
  font-family: "Lato", sans-serif;
  font-size: 1.6rem;
  line-height: var(--space);
}

.site-footer {
  clear: both;
  padding: var(--space-2);
  font-family: "Lato", sans-serif;
  font-size: 1.4rem;
  line-height: var(--space);
  text-align: center;
  color: var(--footer-text);
  background: var(--footer-bg);
  box-shadow: inset 0 1px 0 var(--card-border);
}

.site-footer p {
  margin: 0;
}

.site-footer a {
  color: var(--link);
}

@media screen and (max-width: 900px) {
  .site-branding {
    padding: 0;
  }

  .header-art img {
    object-position: left center;
  }

  .title-box {
    width: var(--col-width);
    padding: var(--space-2);
    box-shadow: none;
  }
}

@media screen and (max-width: 399px) {
  .title-box,
  .intro-box,
  .index-box {
    padding: var(--space-2) var(--space);
  }
}
`;
}

function legacyFileToCode(filename) {
  const m =
    String(filename).match(/^(CP)_?0*(\d+)/i) ||
    String(filename).match(/^(Q)_?0*(\d+)/i);
  if (!m) return null;
  const n = Number(m[2]);
  const prefix = m[1].toUpperCase();
  if (prefix === "Q") return `Q${String(n).padStart(4, "0")}`;
  return `CP${String(n).padStart(4, "0")}`;
}

function destForPostId(episodes, postId) {
  const ep = episodes.find((item) => String(item.post_id) === String(postId));
  if (ep) return episodePath(ep.slug);
  if (PAGE_SHORTLINKS[postId]) return PAGE_SHORTLINKS[postId];
  return null;
}

function redirects(episodes) {
  const byCode = new Map(episodes.map((ep) => [ep.code, ep]));
  const lines = [
    "# Generated by build.js. Do not edit by hand.",
    "",
    "# RSS feed: serve the same document at the old WordPress feed paths.",
    "/feed/podcast/  /feed.xml  200",
    "/feed/podcast  /feed.xml  200",
    "/feed/podcast/index.html  /feed.xml  200",
    "/feed/  /feed.xml  200",
    "/feed  /feed.xml  200",
    "/feed/index.html  /feed.xml  200",
    "",
    "# WordPress shortlinks (/?p=<id>) rewrite to the episode or page.",
    "# Query params go between the from-path and the to-path in _redirects.",
    "# force (!) is required because / and /index.html already exist.",
  ];
  for (const ep of episodes) {
    const dest = `/blog/${ep.slug}/index.html`;
    lines.push(`/ p=${ep.post_id}  ${dest}  200!`);
    lines.push(`/index.html p=${ep.post_id}  ${dest}  200!`);
  }
  lines.push(`/ p=281  /about/index.html  200!`);
  lines.push(`/index.html p=281  /about/index.html  200!`);
  lines.push("/ p=461  /index.html  200!");
  lines.push("/index.html p=461  /index.html  200!");
  lines.push(`/ p=611  /about/index.html  200!`);
  lines.push(`/index.html p=611  /about/index.html  200!`);
  lines.push("/ p=761  /index.html  200!");
  lines.push("/index.html p=761  /index.html  200!");

  lines.push("");
  lines.push("# HTTrack hashed index*.html stubs (meta-refresh from ?p=).");
  for (const [file, postId] of Object.entries(HTTRACK_INDEX_FILES)) {
    const dest = destForPostId(episodes, postId);
    if (!dest) throw new Error(`No destination for HTTrack file ${file} (?p=${postId})`);
    lines.push(`/${file}  ${dest}  301`);
  }
  lines.push("/index384b.html  /  301");

  lines.push("");
  lines.push("# Truncated slug folders from the old mirror’s path-length limit.");
  for (const [truncated, full] of Object.entries(TRUNCATED_SLUGS)) {
    lines.push(`/blog/${truncated}  /blog/${full}/  301`);
    lines.push(`/blog/${truncated}/  /blog/${full}/  301`);
    lines.push(`/blog/${truncated}/*  /blog/${full}/  301`);
  }

  lines.push("");
  lines.push("# HTTrack root-style episode filenames (often 404 bodies in the mirror).");
  for (const file of LEGACY_EPISODE_FILES) {
    const code = legacyFileToCode(file);
    const ep = byCode.get(code);
    if (!ep) throw new Error(`No episode for legacy file ${file} (${code})`);
    const dest = episodePath(ep.slug);
    for (const prefix of LEGACY_FILE_PREFIXES) {
      lines.push(`${prefix}${file}  ${dest}  301`);
    }
  }

  lines.push("");
  lines.push("# Share, feed, and other leftovers under each real episode URL.");
  for (const ep of episodes) {
    lines.push(`/blog/${ep.slug}/*  /blog/${ep.slug}/  301`);
  }

  lines.push("");
  lines.push("# Pagination, author, and tag archives. More specific filename rules are above.");
  lines.push("/page  /  301");
  lines.push("/page/  /  301");
  lines.push("/page/*  /  301");
  lines.push("/blog/author  /  301");
  lines.push("/blog/author/  /  301");
  lines.push("/blog/author/*  /  301");
  lines.push("/blog/tag  /  301");
  lines.push("/blog/tag/  /  301");
  lines.push("/blog/tag/*  /  301");

  lines.push("");
  lines.push("# Old WordPress pages that are not rebuilt.");
  lines.push("/contact  /about/  301");
  lines.push("/contact/  /about/  301");
  lines.push("/contact/*  /about/  301");
  lines.push("/appreciate  /  301");
  lines.push("/appreciate/  /  301");
  lines.push("/appreciate/*  /  301");
  lines.push("/privacy  /  301");
  lines.push("/privacy/  /  301");
  lines.push("/privacy/*  /  301");
  lines.push("/comments  /  301");
  lines.push("/comments/  /  301");
  lines.push("/comments/*  /  301");

  lines.push("");
  lines.push("# Share leftovers under About; /about/ itself is a real page.");
  lines.push("/about/*  /about/  301");

  lines.push("");
  lines.push("# Convenience: /blog used to be a directory listing, not an episode.");
  lines.push("/blog  /  301");
  lines.push("/blog/  /  301");

  lines.push("");
  lines.push("# WordPress / player / HTTrack artifacts.");
  lines.push("/c.html  /  301");
  lines.push("/g.html  /  301");
  lines.push("/mediaelement-and-player.html  /  301");
  lines.push("/mediaelement.min.html  /  301");
  lines.push("/xmlrpc.php  /  301");
  lines.push("/xmlrpc0db0.php  /  301");
  lines.push("/ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+  /  301");
  lines.push("/ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/  /  301");
  lines.push("/ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/*  /  301");
  lines.push("");
  return lines.join("\n");
}

function rmDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

function write(file, contents) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, contents);
}

function copyAssets() {
  const dest = path.join(OUT, "images");
  fs.mkdirSync(dest, { recursive: true });
  fs.copyFileSync(path.join(ASSETS, "header.png"), path.join(dest, "header.png"));
  fs.copyFileSync(path.join(ASSETS, "header-dark.png"), path.join(dest, "header-dark.png"));
  fs.copyFileSync(path.join(ASSETS, "cover.jpg"), path.join(dest, "cover.jpg"));
  const epSrc = path.join(ASSETS, "episodes");
  const epDest = path.join(dest, "episodes");
  fs.mkdirSync(epDest, { recursive: true });
  for (const name of fs.readdirSync(epSrc)) {
    fs.copyFileSync(path.join(epSrc, name), path.join(epDest, name));
  }
  const iconDir = path.join(ASSETS, "icons");
  for (const name of [
    "favicon.ico",
    "favicon.svg",
    "favicon-32x32.png",
    "apple-touch-icon.png",
    "icon-192.png",
    "icon-512.png",
  ]) {
    const src = path.join(iconDir, name);
    if (!fs.existsSync(src)) throw new Error(`Missing icon asset: ${src}`);
    fs.copyFileSync(src, path.join(OUT, name));
  }
}

function webManifest(site) {
  return `${JSON.stringify({
    name: site.name,
    short_name: site.name,
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    theme_color: "#002E7C",
    background_color: "#ffffff",
    display: "browser",
    start_url: "/",
  }, null, 2)}
`;
}

function main() {
  const data = JSON.parse(fs.readFileSync(DATA_PATH, "utf8"));
  const { site, episodes } = data;
  if (!Array.isArray(episodes) || episodes.length === 0) {
    throw new Error("episodes.json must contain a non-empty episodes array");
  }
  if (!site || !site.name || !site.url || !site.description) {
    throw new Error("episodes.json site must include name, url, and description");
  }
  const ids = new Set();
  const slugs = new Set();
  const postIds = new Set();
  const guids = new Set();
  for (const ep of episodes) {
    for (const key of ["code", "title", "slug", "post_id", "guid", "pubDate"]) {
      if (!ep[key]) throw new Error(`Episode missing ${key}: ${JSON.stringify(ep)}`);
    }
    if (Number.isNaN(Date.parse(ep.pubDate))) {
      throw new Error(`Episode ${ep.code} has an invalid pubDate: ${ep.pubDate}`);
    }
    if (typeof ep.listed !== "boolean") {
      throw new Error(`Episode ${ep.code} is missing a boolean listed flag`);
    }
    if (ep.image) {
      const imageFile = path.join(ASSETS, "episodes", path.basename(ep.image));
      if (!fs.existsSync(imageFile)) {
        throw new Error(`Episode ${ep.code} image is missing: ${imageFile}`);
      }
    }
    if (ep.youtube_id) {
      if (ids.has(ep.youtube_id)) throw new Error(`Duplicate youtube_id ${ep.youtube_id}`);
      ids.add(ep.youtube_id);
    } else if (!ep.description) {
      throw new Error(`Episode ${ep.code} has no youtube_id and no description`);
    }
    for (const url of collectLinkUrls(ep)) {
      if (!url.startsWith("https://")) {
        throw new Error(`Episode ${ep.code} show-note URL must be https: ${url}`);
      }
    }
    if (ep.audio_url) {
      if (!ep.audio_url.startsWith(`${site.audio_host}/episodes/${ep.code}.mp3`)) {
        throw new Error(`Episode ${ep.code} audio_url does not match ${site.audio_host}/episodes/${ep.code}.mp3`);
      }
      if (!Number.isInteger(ep.audio_bytes) || ep.audio_bytes <= 0) {
        throw new Error(`Episode ${ep.code} needs a positive integer audio_bytes`);
      }
      if (!Number.isInteger(ep.duration_seconds) || ep.duration_seconds <= 0) {
        throw new Error(`Episode ${ep.code} needs a positive integer duration_seconds`);
      }
    }
    if (isListed(ep) && !ep.description) {
      throw new Error(`Listed episode ${ep.code} is missing a description for the RSS feed`);
    }
    if (slugs.has(ep.slug)) throw new Error(`Duplicate slug ${ep.slug}`);
    if (postIds.has(ep.post_id)) throw new Error(`Duplicate post_id ${ep.post_id}`);
    if (guids.has(ep.guid)) throw new Error(`Duplicate guid ${ep.guid}`);
    slugs.add(ep.slug);
    postIds.add(ep.post_id);
    guids.add(ep.guid);
  }

  const listed = episodes.filter(isListed);

  rmDir(OUT);
  write(path.join(OUT, "styles.css"), styles());
  write(path.join(OUT, "index.html"), homePage(site, episodes));
  write(path.join(OUT, "about", "index.html"), aboutPage(site));
  write(path.join(OUT, "404.html"), notFoundPage(site));
  write(path.join(OUT, "feed.xml"), rssFeed(site, episodes));
  write(path.join(OUT, "_redirects"), redirects(episodes));
  write(path.join(OUT, "site.webmanifest"), webManifest(site));
  copyAssets();

  episodes.forEach((ep) => {
    let prev;
    let next;
    if (isListed(ep)) {
      const i = listed.indexOf(ep);
      prev = listed[i - 1];
      next = listed[i + 1];
    }
    const html = episodePage(site, ep, prev, next);
    write(path.join(OUT, "blog", ep.slug, "index.html"), html);
  });

  console.log(
    `Wrote ${episodes.length} episode pages (${listed.length} listed), about, and feed.xml to ${OUT}`
  );
}

main();
