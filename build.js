#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const DATA_PATH = path.join(ROOT, "episodes.json");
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

function layout({ title, body, extraHead = "" }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <link rel="stylesheet" href="/styles.css">
${extraHead}</head>
<body>
${body}
</body>
</html>
`;
}

function homePage(site, episodes) {
  const items = episodes
    .filter(isListed)
    .map(
      (ep) =>
        `      <li><a href="${esc(episodePath(ep.slug))}">${esc(ep.title)}</a></li>`
    )
    .join("\n");
  const feedHref = site.feed_path || "/feed/podcast/";
  const extraHead = `  <link rel="alternate" type="application/rss+xml" title="${esc(site.name)}" href="${esc(feedHref)}">\n`;
  return layout({
    title: site.name,
    extraHead,
    body: `  <main>
    <h1>${esc(site.name)}</h1>
    <ul>
${items}
    </ul>
  </main>`,
  });
}

function videoBlock(ep) {
  const embedId = encodeURIComponent(ep.youtube_id);
  return `    <div class="video">
      <iframe
        src="https://www.youtube-nocookie.com/embed/${embedId}"
        title="${esc(ep.title)}"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowfullscreen
        referrerpolicy="strict-origin-when-cross-origin"
      ></iframe>
    </div>`;
}

function unavailableBlock(ep) {
  const desc = ep.description
    ? `    <p class="description">${esc(ep.description)}</p>\n`
    : "";
  return `    <p class="notice">Not available</p>
${desc}`.trimEnd();
}

function episodePage(site, ep, prev, next) {
  const media = ep.youtube_id ? videoBlock(ep) : unavailableBlock(ep);
  const nav = [];
  if (prev) {
    nav.push(
      `<a href="${esc(episodePath(prev.slug))}">Previous: ${esc(prev.title)}</a>`
    );
  }
  nav.push(`<a href="/">All episodes</a>`);
  if (next) {
    nav.push(
      `<a href="${esc(episodePath(next.slug))}">Next: ${esc(next.title)}</a>`
    );
  }
  return layout({
    title: `${ep.title} — ${site.name}`,
    body: `  <main>
    <p><a href="/">All episodes</a></p>
    <h1>${esc(ep.title)}</h1>
${media}
    <nav>
      ${nav.join("\n      ")}
    </nav>
  </main>`,
  });
}

function notFoundPage(site) {
  return layout({
    title: `Page not found — ${site.name}`,
    body: `  <main>
    <h1>Page not found</h1>
    <p>That address isn’t on this site.</p>
    <p><a href="/">All episodes</a></p>
  </main>`,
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
  return `* { box-sizing: border-box; }

body {
  margin: 0 auto;
  padding: 1.25rem;
  max-width: 48rem;
  font-family: system-ui, sans-serif;
  line-height: 1.5;
}

h1 { font-size: 1.5rem; font-weight: 600; }

.video {
  position: relative;
  width: 100%;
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
  margin: 1rem 0;
  font-weight: 600;
}

.description {
  margin: 1rem 0;
}

nav {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem 1.25rem;
  margin-top: 1.25rem;
}

ul { padding-left: 1.25rem; }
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
    "# force (!) is required because / and /index.html already exist.",
  ];
  for (const ep of episodes) {
    const dest = episodePath(ep.slug);
    lines.push(`/  ${dest}  200!  p=${ep.post_id}`);
    lines.push(`/index.html  ${dest}  200!  p=${ep.post_id}`);
  }
  lines.push("");
  lines.push("# Serve /blog/<slug> as 200 (same page as the trailing-slash URL).");
  for (const ep of episodes) {
    lines.push(`/blog/${ep.slug}  /blog/${ep.slug}/index.html  200`);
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
    // Also write /blog/<slug>.html so a static server can 200 the no-slash path.
    write(path.join(OUT, "blog", `${ep.slug}.html`), html);
  });

  console.log(
    `Wrote ${episodes.length} episode pages (${listed.length} listed) and feed.xml to ${OUT}`
  );
}

main();
