#!/usr/bin/env python3
"""Check public/feed.xml: well-formed XML plus Apple Podcasts requirements."""
import json, re, sys
from lxml import etree

NS = {"itunes": "http://www.itunes.com/dtds/podcast-1.0.dtd", "atom": "http://www.w3.org/2005/Atom"}
path = sys.argv[1] if len(sys.argv) > 1 else "public/feed.xml"
tree = etree.parse(path)  # raises on malformed XML
ch = tree.getroot().find("channel")
errs = []

def need(cond, msg):
    if not cond:
        errs.append(msg)

def txt(el, tag):
    e = el.find(tag, NS)
    return (e.text or "").strip() if e is not None else ""

for t in ("title", "description", "link", "language"):
    need(txt(ch, t), f"channel missing {t}")
need(txt(ch, "itunes:author"), "channel missing itunes:author")
need(txt(ch, "itunes:explicit") in ("false", "true", "no", "yes"), "channel itunes:explicit")
img = ch.find("itunes:image", NS)
need(img is not None and img.get("href", "").startswith("https://"), "itunes:image href must be https")
need(ch.find("itunes:category", NS) is not None, "itunes:category missing")
need(re.match(r".+@.+\..+", txt(ch.find("itunes:owner", NS), "itunes:email") if ch.find("itunes:owner", NS) is not None else ""), "itunes:owner email")
atom = ch.find("atom:link[@rel='self']", NS)
need(atom is not None, "atom:link rel=self missing")
items = ch.findall("item")
need(items, "no items")
guids = set()
for it in items:
    t = txt(it, "title")
    need(t, "item missing title")
    g = txt(it, "guid")
    need(g and g not in guids, f"{t}: guid missing or duplicate")
    guids.add(g)
    need(it.find("guid").get("isPermaLink") == "false", f"{t}: guid isPermaLink")
    need(txt(it, "pubDate"), f"{t}: pubDate")
    enc = it.find("enclosure")
    need(enc is not None and enc.get("url", "").startswith("https://") and enc.get("type") == "audio/mpeg" and enc.get("length", "").isdigit(), f"{t}: enclosure")
    need(re.match(r"^(\d+:)?\d{1,2}:\d{2}$", txt(it, "itunes:duration")), f"{t}: itunes:duration")
    need(txt(it, "description"), f"{t}: description")
print(f"{path}: well-formed XML, {len(items)} items, {len(errs)} problems")
for e in errs:
    print(" -", e)
sys.exit(1 if errs else 0)
