[← README](../README.md)

# Operations

## Webhooks

VideoOptimizer can report finished and failed videos, so cached embeds and pages refresh at once. In VideoOptimizer
create a webhook (Integrations, Webhooks) with the URL shown in the module's *Webhook* card
(`https://<your admin host>/api/scalecommerce-vo/webhook`) and enter its signing secret in the plugin setting
*Webhook secret*. The route needs no login; every delivery is checked by its HMAC-SHA256 signature, deliveries older
than five minutes and repeated deliveries are ignored.

## Video detail at scale

A video detail page (`?vo_video=<uuid>`) must only show videos of your organization. The plugin keeps an **ownership
index**, a compact snapshot of all your videos (uuid, library, ready), built from `GET /videos` (100 per page, all
libraries; the API token needs the `library:view` permission; 1,000 videos cost 10 calls) and stored in Shopware's
object cache (`cache.object`), scoped by token. With a fresh index a detail page is verified **without an API call per
video**: an own, ready video is shown and an unknown uuid is "not found" (noindex). A video that is not ready yet is
checked with the per-uuid lookup (cached, budgeted), so it appears within about a minute of being ready.

- **Refresh:** the scheduled task `scalecommerce_vo.refresh_ownership_index` runs every five minutes and rebuilds when
  the index is older than `ownershipIndexInterval` (default 15 minutes). It never runs in a visitor's request. It needs
  the Shopware scheduled tasks to run: a cron job for `bin/console scheduled-task:run` / `messenger:consume`. If only
  the admin worker is used, the index refreshes only while an administration user is logged in. Run
  `bin/console scalecommerce:vo:index` (state: `--status`) by hand, and in your deploy scripts: the index lives in
  `cache.object`, which a cache clear or a plugin update drops (until then video details use the per-uuid lookup). The
  state and a "Rebuild index now" button are also in the VideoOptimizer module (Webhook card).
- **Updates in between:** admin changes (upload, URL import, delete, library delete) and the webhook events
  `video.ready` and `video.failed` (what VideoOptimizer sends; `video.deleted` and `video.updated` are handled if they
  ever arrive) update the index at once. Without webhooks a video that is new since the last refresh is "not found"
  for up to the refresh interval; such a "not found" page is cached for at most five minutes and tagged with the video,
  so a refresh or webhook shows it (on Shopware 6.6 the page is also dropped from the Store API route cache right after the response, like a degraded page).
- **Several servers:** the index lives in `cache.object` and the build lock (Symfony lock, `LOCK_DSN`, default `flock` =
  per host). With more than one web node use a shared `cache.object` (e.g. Redis) and a shared `LOCK_DSN`; otherwise a
  node does not see the index that the worker built (it then fails safe to the per-uuid lookup) and builds can overlap.
- **Fallback:** an index older than twice the interval counts as missing; an index that was cut off by the time (20 s)
  or page (200 pages = 20,000 videos) budget can confirm videos but not rule them out. In both cases, and for videos
  that are not ready, the per-uuid lookup with its budget stays in place. The budget settings (`lookupBudgetSite`,
  `lookupBudgetClient`) also apply to the follow-up pages of the video list (their cursors come from the URL).

## Caching

Embed data is cached per video: 1 hour for playable videos, 60 seconds for failed lookups and
for videos that are still processing (so they appear shortly after they are ready). The videos of a page
are looked up concurrently. After a transport error, timeout, rate limit or 502/503/504, lookups of
uncached videos fail fast for 60 seconds instead of waiting for a timeout each. Storefront pages are tagged
`scalecommerce-vo-video-<uuid>` and, where the element has a library, `scalecommerce-vo-library-<id>` (HTTP
cache, and on Shopware 6.6 the Store API route cache); changing, re-postering or deleting a video, or
deleting, updating or reprocessing its library, in the administration invalidates exactly these pages. A page rendered while a lookup failed is cached for at most 60 seconds. Changes made
directly in the VideoOptimizer dashboard show up after the cache lifetime.

## Outgoing requests

The plugin's HTTP client refuses connections to private, loopback and link-local
addresses, also behind host names and redirects, so the configurable base URLs cannot be pointed at internal
services. API calls do not follow redirects; thumbnails may be redirected to the CDN, but only to public
addresses. The guard is not applied when the shop uses an outbound proxy (`HTTPS_PROXY`, `https_proxy`,
`ALL_PROXY` or a `proxy` in the framework's `http_client` default options; hosts in `NO_PROXY` are still
guarded, and so is every redirect hop that the proxy rules do not cover, checked per hop): the connection then goes to the proxy, which has to filter. A self-hosted VideoOptimizer on a private
network needs **Block private networks** switched off in the plugin configuration. The protection relies on a
current `symfony/http-client` (6.4.14 or 7.1.7 and later; the plugin does not enforce this through Composer).
