#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const DATA_PATH = path.join(ROOT, "episodes.json");
const ASSETS = path.join(ROOT, "assets");
const OUT = path.join(ROOT, "public");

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
  return ep.listed === true && Boolean(ep.youtube_id);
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
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css?family=Lato:100,300,400,400italic,700,900,900italic%7CPT+Serif:400,700,400italic,700italic">
  <link rel="stylesheet" href="/styles.css">
${extraHead}</head>
<body>
  <header id="masthead" class="site-header" role="banner">
    <div class="site-branding header-background-image">
      <div class="title-box">
        <p class="site-title"><a href="/" rel="home">${esc("Compassion Plans")}</a></p>
        <p class="site-description">${esc("inspiration and tactics to save the world")}</p>
      </div>
    </div>
    <nav id="site-navigation" class="main-navigation" role="navigation">
      <ul class="menu">
        <li${episodesClass}><a href="/">Episodes</a></li>
      </ul>
    </nav>
  </header>
${body}
  <footer class="site-footer">
    <p><a href="/">Compassion Plans</a></p>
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
      return `    <article class="index-box">
      <header class="entry-header">
        <h2 class="entry-title"><a href="${esc(episodePath(ep.slug))}">${esc(ep.title)}</a></h2>
        ${date ? `<p class="entry-meta"><time datetime="${esc(ep.pubDate)}">${esc(date)}</time></p>` : ""}
      </header>
${excerpt}      <p class="continue-reading"><a href="${esc(episodePath(ep.slug))}">Continue reading</a></p>
    </article>`;
    })
    .join("\n");
  const feedHref = site.feed_path || "/feed/podcast/";
  const extraHead = `  <link rel="alternate" type="application/rss+xml" title="${esc(site.name)}" href="${esc(feedHref)}">\n`;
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

function unavailableBlock() {
  return `        <p class="notice">Not available</p>`;
}

function episodePage(site, ep, prev, next) {
  const media = ep.youtube_id ? videoBlock(ep) : unavailableBlock();
  const date = formatDate(ep.pubDate);
  const desc = ep.description
    ? `      <div class="entry-content">\n${paragraphs(ep.description)}\n      </div>`
    : "";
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
  return layout({
    title: `${ep.title} — ${site.name}`,
    body: `  <div class="site-content single">
    <main class="site-main" role="main">
      <article class="index-box">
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

function itemDescription(site, ep) {
  const pageUrl = episodeUrl(site, ep.slug);
  const text = (ep.description || "").trim();
  const line = `Episode page: ${pageUrl}`;
  return text ? `${text}\n\n${line}` : line;
}

function rssFeed(site, episodes) {
  const listed = episodes
    .filter(isListed)
    .slice()
    .sort((a, b) => Date.parse(b.pubDate) - Date.parse(a.pubDate));
  const selfUrl = `${site.url.replace(/\/$/, "")}${site.feed_path || "/feed/podcast/"}`;
  const items = listed
    .map((ep) => {
      const watch = youtubeWatchUrl(ep.youtube_id);
      return `    <item>
      <title>${esc(ep.title)}</title>
      <link>${esc(watch)}</link>
      <guid isPermaLink="false">${esc(ep.guid)}</guid>
      <pubDate>${esc(ep.pubDate)}</pubDate>
      <description>${esc(itemDescription(site, ep))}</description>
    </item>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${esc(site.name)}</title>
    <link>${esc(site.url)}</link>
    <description>${esc(site.description)}</description>
    <atom:link href="${esc(selfUrl)}" rel="self" type="application/rss+xml"/>
${items}
  </channel>
</rss>
`;
}

function styles() {
  return `/* Modeled on the old Simone theme, without social widgets or signup forms. */

* { box-sizing: border-box; }

html {
  font-size: 62.5%;
}

body {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  margin: 0;
  background: #b2b2b2 url("/images/pattern.svg") repeat top left;
  font-size: 1.8rem;
  font-family: "PT Serif", serif;
  line-height: 1.5;
  color: #404040;
}

a {
  color: #002e7c;
  text-decoration: none;
}

a:hover, a:focus {
  text-decoration: underline;
}

h1, h2, h3, h4 {
  font-family: "Lato", sans-serif;
  font-weight: 900;
  color: #000;
  word-break: break-word;
}

.site-header {
  width: 100%;
}

.site-branding {
  padding: 6rem 0;
  text-align: center;
  background-color: #fff;
}

.header-background-image {
  background-image: url("/images/header.png");
  background-repeat: no-repeat;
  background-position: center;
  background-size: cover;
}

.title-box {
  width: 600px;
  max-width: 75%;
  padding: 4rem;
  margin: 0 auto;
  border: solid 1px hsla(0, 0%, 100%, 0.3);
  background: hsla(0, 0%, 100%, 0.7);
}

.site-title {
  margin: 0;
  padding-bottom: 1rem;
  font-family: "Lato", sans-serif;
  font-weight: 700;
  font-size: 4.5rem;
  text-transform: uppercase;
  line-height: normal;
}

.site-title a {
  color: #002e7c;
  text-decoration: none;
}

.site-description {
  margin: 0;
  font-family: "Lato", sans-serif;
  font-weight: 700;
  font-size: 2rem;
  color: #002e7c;
}

.main-navigation {
  display: block;
  width: 100%;
  clear: both;
  font-family: "Lato", sans-serif;
  text-transform: uppercase;
  background: #313131;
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
  padding: 1.3em 1em;
  font-size: 1.4rem;
  line-height: 1.3em;
  color: #fff;
  text-decoration: none;
}

.main-navigation a:hover,
.main-navigation a:focus {
  background: #4d4d4d;
  text-decoration: none;
}

.main-navigation .current-menu-item > a {
  color: #313131;
  background: #fff;
}

.main-navigation::after {
  content: "";
  display: table;
  clear: both;
}

.site-content {
  flex: 1 0 auto;
  padding-bottom: 4em;
}

.site-content.single {
  background: #fff;
}

.site-main {
  max-width: 78rem;
  margin: 0 auto;
  padding: 1em 0 2em;
}

.intro-box,
.index-box {
  max-width: 78rem;
  margin: 0 auto 2em;
  padding: 2em 4rem;
  background: #fff;
}

.page-title,
.entry-title {
  margin: 0 0 2rem;
  font-weight: 900;
  font-size: 4rem;
  line-height: 1.3em;
  color: #000;
}

.entry-title a {
  color: #000;
  text-decoration: none;
}

.entry-title a:hover,
.entry-title a:focus {
  color: #002e7c;
  text-decoration: none;
}

.entry-meta {
  margin: 0 0 1.5em;
  font-size: 1.6rem;
  color: #666;
}

.entry-content p {
  margin: 0 0 1.5em;
  font-size: 2rem;
  line-height: 1.6em;
}

.entry-content a {
  color: #000;
  text-decoration: underline;
}

.continue-reading {
  margin: 0;
  font-family: "Lato", sans-serif;
  font-weight: 700;
  font-size: 1.6rem;
  text-transform: uppercase;
}

.continue-reading a {
  color: #000;
}

.video {
  position: relative;
  width: 100%;
  margin: 0 0 2em;
  aspect-ratio: 16 / 9;
  background: #000;
}

.video iframe {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
}

.notice {
  margin: 0 0 1.5em;
  font-family: "Lato", sans-serif;
  font-weight: 700;
  font-size: 2rem;
}

.post-navigation {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem 1.5rem;
  max-width: 78rem;
  margin: 0 auto;
  padding: 0 4rem 2em;
  font-family: "Lato", sans-serif;
  font-size: 1.6rem;
}

.site-footer {
  clear: both;
  padding: 2em 4rem;
  font-family: "Lato", sans-serif;
  font-size: 1.4rem;
  text-align: center;
  color: #333;
  background: #d9d9d9;
}

.site-footer a {
  color: #002e7c;
}

@media screen and (max-width: 900px) {
  .site-branding {
    padding: 0;
  }

  .header-background-image {
    background-position: left center;
  }

  .title-box {
    max-width: 100%;
    padding: 4rem;
    border: none;
  }
}

@media screen and (max-width: 680px) {
  .page-title,
  .entry-title {
    font-size: 3.2rem;
  }
}

@media screen and (max-width: 399px) {
  .title-box,
  .intro-box,
  .index-box,
  .post-navigation {
    padding-left: 2rem;
    padding-right: 2rem;
  }

  .site-title {
    font-size: 3.2rem;
  }

  .site-description {
    font-size: 1.6rem;
  }
}
`;
}

function redirects(episodes) {
  const lines = [
    "# Generated by build.js. Do not edit by hand.",
    "",
    "# RSS feed: serve the same document at the old WordPress feed paths.",
    "/feed/podcast/  /feed.xml  200",
    "/feed/podcast  /feed.xml  200",
    "/feed/  /feed.xml  200",
    "/feed  /feed.xml  200",
    "",
    "# WordPress shortlinks (/?p=<id>) rewrite to the episode page.",
    "# Query params go between the from-path and the to-path in _redirects.",
    "# force (!) is required because / and /index.html already exist.",
  ];
  for (const ep of episodes) {
    const dest = `/blog/${ep.slug}/index.html`;
    lines.push(`/ p=${ep.post_id}  ${dest}  200!`);
    lines.push(`/index.html p=${ep.post_id}  ${dest}  200!`);
  }
  lines.push("");
  lines.push("# Convenience: /blog used to be a directory listing, not an episode.");
  lines.push("/blog  /  301");
  lines.push("/blog/  /  301");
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
  fs.copyFileSync(path.join(ASSETS, "pattern.svg"), path.join(dest, "pattern.svg"));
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
    if (ep.youtube_id) {
      if (ids.has(ep.youtube_id)) throw new Error(`Duplicate youtube_id ${ep.youtube_id}`);
      ids.add(ep.youtube_id);
    } else if (!ep.description) {
      throw new Error(`Episode ${ep.code} has no youtube_id and no description`);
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
  write(path.join(OUT, "404.html"), notFoundPage(site));
  write(path.join(OUT, "feed.xml"), rssFeed(site, episodes));
  write(path.join(OUT, "_redirects"), redirects(episodes));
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
    `Wrote ${episodes.length} episode pages (${listed.length} listed) and feed.xml to ${OUT}`
  );
}

main();
