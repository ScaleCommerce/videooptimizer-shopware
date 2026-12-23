[← README](../README.md)

# Working with videos

## The VideoOptimizer module

Open **Content → VideoOptimizer**. The page is organized in tabs for the selected library: **Videos**,
**Library** (name, description, encoding ladder), **Subtitles**, **Webhook and index** and **Savings**; while
you create a library only its form is shown. A missing or rejected token shows one banner with a link to the
plugin configuration instead of the tabs.

- Create a library, edit its name/description and encoding ladder, and trigger **reprocess** to requeue all
  of its videos for re-encoding with the current ladder.
- Add a video via **file upload** (drag and drop or choose a file; presigned, direct to storage) or **URL import**; rename or delete a video
  from its tile's context menu.
- Open a video's detail overlay to pick a poster (10 auto-generated frames), upload a custom one, or choose
  one from the Shopware media library, or take the exact frame from the player ("Use current frame as preview image").

## Libraries, codecs and resolutions

A library bundles videos with the same encoding settings (tab **Library**).

![Encoding ladder of a library with codecs, resolutions and quality mode](screenshots/encoding-ladder.jpg)

- **Adding** a codec or resolution applies to new uploads. Existing videos get it with **Reprocess videos**.
- **Removing** one deletes its files from all videos of the library as soon as you save. The administration names what
  is deleted and asks first.
- **Quality mode** `performance` keeps files small, `quality` is visibly sharper at about 2.5 to 3 times the traffic.
  Existing videos follow after **Reprocess videos** with "Re-encode all qualities".
- Options that your plan does not include are shown but cannot be selected.

## Shopping Experiences

| Element | What it is for |
|---|---|
| Video | A single video, optionally with the floating mini player |
| Media split | Video next to text and a button |
| Background hero | Muted background video behind headline, text and button |
| Spotlight | Large teaser that opens the video |
| Video grid | Several chosen videos as tiles |
| Video list | All ready videos of a library or tag, with paging |
| Video detail | The page behind a video list, one URL per video |
| Video with chapters | Player with 3 to 10 clickable scenes |

Add one of the eight VideoOptimizer blocks from the **Video** category, pick a video from the gallery, then configure:

- **Presentation mode** — poster/facade, lightbox, or embedded directly (background hero is always a
  decorative background video: it starts when visible, has a pause button and stays on its poster for
  visitors with `prefers-reduced-motion` or the browser's data saver; "priority" starts buffering right away).
- **Player mode** — native adaptive HLS player (hls.js) or the hosted VideoOptimizer embed (iframe), each
  with its own controls/autoplay/muted/loop options.
- **Player theme and subtitles** — the native player applies the video's player theme from VideoOptimizer
  (controls, autoplay with muted start, loop, preload, non-interactive, no fullscreen/playback-rate/Picture-in-Picture,
  play button shape and size, accent colour as `--vo-accent`) and shows its subtitle tracks. The theme's `preload: auto` is capped to `metadata` for native players: video is only downloaded on play. Control bar colour,
  volume, time display and quality menu cannot be changed on the browser's native controls and are ignored;
  the hosted embed applies the whole theme itself.

### Video list and video detail

The list shows cards (poster, title, duration) of the ready videos of a
library, optionally only those with all chosen tags, `3-48` per page with "More videos" links (the API
cursor; other query parameters stay, except those the page cache ignores, e.g. `utm_*` or `gclid`: `shopware.http_cache.ignored_url_parameters`). A card links to a page with a `Video detail` element (choose it as
"Detail page"; the video's UUID is added as `?vo_video=<uuid>`) or, without a detail page, opens the hosted
player in a lightbox. The cards come from one cached list request (5 minutes) and need no request per video;
the responsive poster sizes are used for videos whose embed is cached anyway. The detail element shows the
video from the URL (only videos of its library, anything else shows a neutral "not found" and the page is set to
`noindex`), otherwise its default video; the page title becomes the video title. While the API cannot answer
(outage, rate limit, exhausted lookup budget) the page says "temporarily unavailable" and is answered with
`503` and `Retry-After: 60` (no `noindex`, no video title; a follow-up list page likewise). Videos from the URL
that are not cached yet need one API lookup each: 30 per minute for the whole shop, of which one visitor (IP,
IPv6 per /64) can use 10 (behind a reverse proxy or CDN set Shopware's `TRUSTED_PROXIES`, otherwise all visitors count as one client); verified videos are remembered for 24 hours (changes in the admin or via webhook drop them).

### Video with chapters

The player (shown directly) with 3-10 scene previews below it: the video's ten
automatic thumbnails, spread evenly, labelled with their start time and optional titles (one per line). A click
jumps to the scene and plays; the playing scene is marked. Needs a known video duration. A Content-Security-Policy
`img-src` has to allow the API host and `*.cdn.videooptimizer.eu`.

### Format and focal point

Single video, media split and chapters can be shown as original, 16:9, 9:16, 1:1, 4:5 or 21:9 (the
video covers the area; portrait formats are limited to 420 px); a focal point (X/Y %) chooses what stays visible
(not supported by the hosted embed).

### Floating mini player

Single video and chapters: once a visitor has started the video and it scrolls out of
view, it is pinned bottom right (screens from 600 px) with a close button; Escape unpins, scrolling back too.

## Product video

On the product detail page in the administration, the card "VideoOptimizer video" chooses a
video (variants inherit the main product's and can replace it). It appears as a slide of the product image gallery
(poster in the thumbnail strip): last by default, or first or after a certain image with "Position in the image
gallery". A click plays it in place with sound, also in the zoom modal, and it stops when the visitor switches
slides or closes the modal. A native player also pauses when it is scrolled out of view and continues at its position
when the gallery is rebuilt for another screen size (rotated phone); a hosted player is back at its poster then. The player (native or hosted embed) is the plugin setting "Product video player". The
choice is stored in the product's custom fields `scalecommerce_vo_product_video`,
`scalecommerce_vo_product_video_library` and `scalecommerce_vo_product_video_position` (slide counted from 1; 0:
last; empty: inherited from the main product or default language, else last, also for a variant or language with its
own video). Listings, search and cart keep showing the product's cover image.
In another content language the card shows the default language's video (marked as inherited) and offers
"Off for this language", stored as an empty value that wins over the default language.

## Search engines

Every video on a page is described once as schema.org `VideoObject` (JSON-LD) with title, preview image, upload date,
duration and source, the data search engines need to recognise a video. Two things improve the result:

- **Give videos a real title.** Name and description come from the video title; a file name like `clip_final_2.mp4` ends
  up in the markup as it is.
- **Use video list and video detail** for videos that should be found on their own. Google shows video results only for
  pages whose main content is the video, which a product page is not.

If your theme or SEO plugin already outputs `VideoObject`, switch the plugin setting `jsonLd` off.
