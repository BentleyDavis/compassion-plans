# Compassion Plans

A small static site for [compassionplans.com](https://compassionplans.com). Each old episode URL shows an audio player (MP3 hosted on Cloudflare R2 at `https://audio.compassionplans.com/episodes/<CODE>.mp3`) and, where one exists, the matching YouTube video. Listed episodes appear in a podcast RSS feed (iTunes namespace) at `/feed/podcast/`, also served at `/feed/`, `/feed` and `/feed.xml`. CP0015 has no audio or video, so it stays unlisted with a short "audio has been lost" note.

Episodes with audio carry `audio_url`, `audio_bytes`, `duration_seconds` (and `episode_number` or `episode_type: "bonus"`) in `episodes.json`. Run `python3 scripts/validate-feed.py` after building to check the feed.

There is no framework. Episode data lives in `episodes.json`, and `build.js` writes HTML into `public/`.

## Add or list an episode

Keep the `episodes` array in episode order (oldest first). Then run `node build.js`.

### Episode with a YouTube video

1. Upload the video to [the Compassion Plans YouTube channel](https://www.youtube.com/@Compassionplans) and copy the video ID (the `v=` value in the watch URL).
2. Add an object to `episodes.json`:

   ```json
   {
     "code": "CP0020",
     "title": "Episode title",
     "slug": "short-url-slug",
     "youtube_id": "xxxxxxxxxxx",
     "listed": true,
     "post_id": "1234",
     "guid": "http://compassionplans.com/?p=1234",
     "pubDate": "Thu, 01 Jan 2015 06:00:00 +0000",
     "description": "Plain-text description for the RSS feed.",
     "image": "/images/episodes/example-500x250.jpg"
   }
   ```

   - `slug` is the path after `/blog/`. For an existing episode, use the original WordPress slug so the old URL keeps working.
   - `image` is optional. Put the file in `assets/episodes/` and point this field at `/images/episodes/<filename>`. It is shown on the home-page list and at the top of the episode page. If `image` is omitted or null, a listed episode falls back to the YouTube thumbnail (`https://i.ytimg.com/vi/<id>/hqdefault.jpg`); otherwise no image is shown.
   - `post_id` is the old WordPress post ID, used for `/?p=1234` shortlinks. `build.js` requires it; use a unique placeholder only if the episode never had a WordPress page.
   - `guid` and `pubDate` should match the original feed when the episode already existed, so subscribers do not see a duplicate. For a new episode, use a stable unique guid and the real publication date.
   - `description` is used in the RSS item, not on the episode page.

3. Check the new page at `/blog/<slug>/` and the shortlink rule for `/?p=<post_id>` in `public/_redirects`.

Listed episodes appear on the home page and in previous/next navigation.

### Episode without a YouTube video (unlisted)

If there is no video yet, still add a page at the old URL, but keep it off the home page and out of previous/next navigation:

```json
{
  "code": "CP0015",
  "title": "Episode title",
  "slug": "short-url-slug",
  "youtube_id": null,
  "listed": false,
  "post_id": "1234",
  "guid": "http://compassionplans.com/?p=1234",
  "pubDate": "Thu, 02 Oct 2014 06:00:09 +0000",
  "description": "Plain-text description from the old feed or site."
}
```

The generated page shows the title, a “Not available” notice, the description, and a link home. Unlisted episodes are left out of the RSS feed.

### Switch an unlisted episode on later

When a YouTube video exists for an unlisted episode:

1. Set `youtube_id` to the video ID.
2. Set `listed` to `true`.
3. Keep `description`, `guid`, and `pubDate`. The description is used in the RSS feed, not on the episode page.
4. Run `node build.js`.

The episode will then appear on the home page, in previous/next navigation, and with the embedded video at the same old URL.

It will also be added to the RSS feed at `/feed/podcast/` (and `/feed/`), with the item link pointing at the YouTube watch URL and the original WordPress guid preserved so existing subscribers do not see a duplicate.

## Local preview

```bash
node build.js
npx --yes serve public
```

`npx serve` will show `/blog/<slug>/`, `/about/`, and the RSS file at `/feed.xml`. The old feed paths (`/feed/podcast/`, `/feed/`, and the no-slash variants), WordPress shortlinks (`/?p=<id>`), truncated slugs, HTTrack `index*.html` stubs, and other leftover WordPress paths are declared in `public/_redirects` and only take effect on Netlify, where those feed URLs are also served as `application/rss+xml; charset=utf-8`.

The About page uses the old About text (without the email signup form) and is linked from the header and footer. Contact, Appreciate, and Privacy URLs redirect to About or home rather than being rebuilt.

On Netlify, the canonical episode URL is `/blog/<slug>/` (HTTP 200). A request without the trailing slash is 301-redirected to the slash URL by Netlify Pretty URLs, which is the same behavior the old WordPress site used. Netlify normalizes trailing slashes before redirect rules run, so both forms cannot be served as 200.

## Deploy

Connect this repo to Netlify. The build command and publish directory are set in `netlify.toml`. After the first deploy, point the compassionplans.com DNS at Netlify.
