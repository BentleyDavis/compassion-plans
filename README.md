# Compassion Plans

A small static site for [compassionplans.com](https://compassionplans.com). Each old episode URL shows the matching YouTube video.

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
     "post_id": "1234"
   }
   ```

   - `slug` is the path after `/blog/`. For an existing episode, use the original WordPress slug so the old URL keeps working.
   - `post_id` is the old WordPress post ID, used for `/?p=1234` shortlinks. `build.js` requires it; use a unique placeholder only if the episode never had a WordPress page.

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
  "description": "Plain-text description from the old feed or site."
}
```

The generated page shows the title, a “Not available” notice, the description, and a link home.

### Switch an unlisted episode on later

When a YouTube video exists for an unlisted episode:

1. Set `youtube_id` to the video ID.
2. Set `listed` to `true`.
3. You can leave or remove `description`; it is not shown on pages that have a video.
4. Run `node build.js`.

The episode will then appear on the home page, in previous/next navigation, and with the embedded video at the same old URL.

## Local preview

```bash
node build.js
npx --yes serve public
```

`npx serve` will show `/blog/<slug>/` and `/blog/<slug>.html`. WordPress shortlinks (`/?p=<id>`) are declared in `public/_redirects` and only take effect on Netlify.

## Deploy

Connect this repo to Netlify. The build command and publish directory are set in `netlify.toml`. After the first deploy, point the compassionplans.com DNS at Netlify.
