# Upgrade notes

What existing installations have to do or check, newest version first. When you skip versions, follow every section above
your current version, starting with the oldest. Versions without a section need no action beyond the normal update. All
changes: [CHANGELOG](CHANGELOG.md).

## 2.4.12

- The administration bundle changed: run `bin/console assets:install` and hard-reload the administration ([#130](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/130))

## 2.4.11

- The administration bundle changed: run `bin/console assets:install` and hard-reload the administration ([#128](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/128))

## 2.4.10

- Shopware 6.6: check the player options (autoplay, muted, loop, controls, mini player) of existing elements, changes made to them were not saved until now ([#126](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/126))
- The storefront and administration bundles changed: run `bin/console assets:install` and `bin/console theme:compile`, then hard-reload the administration ([#122](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/122))
- Themes that override `storefront/utilities/video.html.twig` need to take over the new zoom modal branch to play the video there ([#122](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/122))

## 2.4.9

- Requires Shopware 6.6.1.0 or later: shops on 6.6.0.x update Shopware first (Composer stays on 2.4.8, a manually uploaded 2.4.9 fails the requirements check on update) ([#121](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/121))

## 2.4.7

- The administration bundle changed: run `bin/console assets:install` and hard-reload the administration ([#116](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/116))

## 2.4.6

- The administration bundle changed: run `bin/console assets:install` and hard-reload the administration ([#113](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/113), [#114](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/114), [#115](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/115))

## 2.4.5

- The administration bundle changed: run `bin/console assets:install` and hard-reload the administration ([#85](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/85))

## 2.4.3

- The storefront bundle and the player templates changed: run `bin/console theme:compile` and clear the cache; themes overriding the background hero, single video or surface templates should adopt the `data-vo-no-toggle` marker ([#83](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/83)).

## 2.4.2

- The administration bundle changed: run `bin/console assets:install` and hard-reload the administration ([#82](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/82)).

## 2.4.1

- The administration bundle changed: run `bin/console assets:install` and hard-reload the administration ([#79](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/79), [#80](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/80)).
- The button link of the media split and hero elements is the core link field; stored URLs keep working unchanged, overrides of the two element configuration templates need a review ([#79](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/79)).

## 2.4.0

- The administration was restructured; run `bin/console assets:install` (block preview images moved to `bundles/scalevideooptimizer/img/cms/`) and hard-reload the administration ([#77](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/77)).
- Administration templates changed: the library page renders its cards per tab (blocks `scalecommerce_vo_list_*` keep their names but sit inside `sw-tabs` content), the CMS element configurations are wrapped in Content/Settings tabs, the product video card embeds the gallery in a modal and `scalecommerce-vo-tag-picker` is one `sw-multi-tag-select` field; overrides of these templates need a review ([#77](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/77)).
- The file inputs of the upload, poster and subtitle forms are core `sw-file-input` components (drag and drop); plugins extending `onFileSelected(event)` now receive the file ([#77](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/77)).
- The storefront bundle changed (mini player): run `bin/console theme:compile` and clear the cache ([#77](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/77)).
- New administration snippets (`list.tab*`, `gallery.networkError|selected|notAVideo`, `tags.newPlaceholder|existing`, `productVideo.none|choose|change|pickerTitle|close`); overridden snippet files keep working ([#77](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/77)).
- The product video card stores the library only together with a video; a library-only value left by 2.2.x is harmless and removed with the next change of the video ([#69](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/69)).
- `SCALECOMMERCE_VO_E2E_API` exists for the end-to-end tests and is honoured only with `APP_ENV=e2e` or `test`; nothing to do, the base-URL hardening is unchanged elsewhere ([#78](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/78)).

## 2.3.1

- With `framework.cache.app` set to an in-memory array adapter (`APP_ENV=dev`) the ownership index now lives in a plugin pool in `var/cache/<env>_h<hash>/scalecommerce_vo` (dropped by a cache clear and by plugin changes; expired entries are pruned on every build); shops with a persistent `cache.object` (filesystem, Redis) are unchanged ([#72](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/72)).
- The administration snippets of the ownership index moved from `apiNotice.index*` to `webhook.index*`; overrides of the old keys no longer apply ([#71](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/71)).
- German texts address the user with "Du" throughout and use "Videodetail-Index", "Videoraster" and "Medien-Split"; overridden German snippets keep their old wording ([#75](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/75)).
- The video list renders its element id as `id="scalecommerce-vo-video-list-<element id>"` and its paging links end with that anchor; the video detail element has an optional "Video list page" setting (`listCategoryId`) for a link back from "not found" (new snippet `scalecommerce-vo.storefront.videoBackToList`); rebuild the theme (`theme:compile`) and clear the cache ([#74](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/74)).
- The product video's VideoObject JSON-LD is output once by the new template `storefront/page/content/product-detail.html.twig` (page extension `scalecommerceVoProductVideo`), no longer inside the gallery slide; themes overriding that template or `utilities/video.html.twig` need to keep it. The cloned gallery slides keep their (clickable) facades on purpose ([#76](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/76)).
- An idle native player with an MP4 rendition now carries the MP4 as its idle source with `preload="none"` and attaches hls.js (position kept) on the first play; before that no media source and no segments are loaded, so no loading spinner shows over the poster. A video without an MP4 attaches hls.js at once as before; code that expects data before the first play must not rely on it ([#73](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/73)).

## 2.3.0

- A new scheduled task `scalecommerce_vo.refresh_ownership_index` builds the ownership index; register it with `bin/console plugin:update ScaleVideoOptimizer` (or `scheduled-task:register`) and make sure the scheduled tasks run (cron / `messenger:consume`); until the first build (or `bin/console scalecommerce:vo:index`) video details use the per-uuid lookup as before ([#70](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/70)).
- New plugin settings `ownershipIndexInterval` (default 15 minutes), `lookupBudgetSite` (30) and `lookupBudgetClient` (10) with the previous limits as defaults; the index is stored in the object cache (`cache.object`, scoped by token), so a cache clear drops it until the next refresh ([#70](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/70)).
- The API token needs `library:view` for the index (without it the refresh logs one warning a day and video details keep using the per-uuid lookup); run `bin/console scalecommerce:vo:index` in deploy scripts, since a cache clear or plugin update drops the index ([#70](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/70)).
- A video detail with a fresh complete index answers "not found" for a uuid that is not in it without asking the API (HTTP cache lifetime capped at 5 minutes; on 6.6 not kept in the Store API route cache); a video uploaded since the last refresh needs the `video.ready` webhook or the next refresh ([#70](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/70)).
- Multiple web servers need a shared `cache.object` and `LOCK_DSN` for the index (otherwise video details use the per-uuid lookup) ([#70](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/70)).
- `VideoOptimizerClient` takes the `OwnershipIndex` as an optional last constructor argument ([#70](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/70)).

## 2.2.1

- `composer.json` requires `shopware/storefront` (same range as `shopware/core`); a shop without the storefront bundle can no longer install or update the plugin ([#66](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/66)).
- A video detail (`?vo_video=`) or a list follow-up page that is temporarily unavailable (API outage, rate limit, refusal, exhausted lookup budget) now answers `503` with `Retry-After: 60` instead of `200` with `noindex`; only a verified "not found" keeps `noindex`. Monitoring that treats 5xx as an alarm will see these during API outages ([#56](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/56)).
- Uncached lookups of videos from the URL are limited to 10 per minute and client (IP, IPv6 per /64) within the existing 30 per minute for the shop; behind a reverse proxy or CDN configure `TRUSTED_PROXIES`, otherwise all visitors share one client's 10 per minute; verified videos are remembered for 24 h instead of 1 h ([#55](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/55)).
- `VideoOptimizerClient` takes the `request_stack` as an optional last constructor argument, `VideoListElementResolver` the ignored URL parameters, and `VideoDetailMetaSubscriber` the SEO URL placeholder handler; subclasses or manual instantiation keep working with the defaults ([#55](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/55), [#57](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/57), [#58](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/58)).
- New storefront markup, snippets and styles (`scalecommerce-vo.storefront.pause`, `playTitle`, changed `sceneAria`; `scalecommerce-vo-video__toggle`, `scalecommerce-vo-video__notice`): native `<video>` elements carry an `aria-label`, autoplaying players without controls get a pause/play button, the "cannot be played" notice is a `role="status"` element instead of CSS generated content; themes overriding the player templates should adopt them; compile the theme (`theme:compile`) after the update ([#59](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/59), [#60](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/60), [#67](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/67)).
- The video list's paging links no longer carry the parameters of `shopware.http_cache.ignored_url_parameters` (e.g. `utm_*`, `gclid`) ([#58](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/58)).
- The product video card needs the permission `scalecommerce_vo.viewer` (editors without it no longer see it), and without `product.editor` it is read-only; the "Off for this language" choice is stored as an empty string in `scalecommerce_vo_product_video` ([#61](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/61), [#62](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/62)).

## 2.2.0

- The plugin extends the core template `storefront/utilities/video.html.twig` (the video of a product is rendered through it; every other video falls through to the core template): themes that also override it have to extend or merge it, and a product with a video shows one more slide/thumbnail in its image gallery. The new setting `productVideoPlayerMode` (native or hosted embed, default native) chooses the player ([#48](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/48)).
- The video of a product is stored in the product's custom fields `scalecommerce_vo_product_video` and `scalecommerce_vo_product_video_library` (no entity, no migration, no custom field set); uninstalling leaves these keys in the products' custom fields, they are harmless ([#48](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/48)).
- The native player no longer starts "Autoplay" (play while visible) for visitors with `prefers-reduced-motion` or the browser's data saver: the poster and the controls stay ([#45](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/45)).
- New storefront snippets (`scalecommerce-vo.storefront.*`: scenes, video list, not found) and styles for the new elements; compile the theme (`theme:compile`) after the update ([#45](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/45)).
- A hosted embed (`playerMode` embed) of the single video element is sized to the video's own ratio instead of always 16:9 (portrait videos no longer sit in a landscape box); set the new format option to 16:9 to keep the old look ([#47](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/47)).
- Scene previews load `<api base URL>/videos/{uuid}/thumbnails/{0-9}` (public, redirects to the VideoOptimizer CDN); a Content-Security-Policy `img-src` has to allow the API host and `*.cdn.videooptimizer.eu`. The player plugin sets `__scvoReady` on its element ([#46](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/46)).
- New storefront plugin `ScalecommerceVoMini` (`[data-scalecommerce-vo-mini]`) and the option `miniPlayer` (default off, stored in the slot config); the mini player does not combine with "Autoplay", which pauses a video that leaves the view ([#49](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/49)).
- New element options `format`, `focalX` and `focalY` (single video, media split) are stored in the slot config; existing elements keep the original ratio. Themes can style the new `scalecommerce-vo-surface--portrait` / `scalecommerce-vo-video--portrait` classes (max width 420 px) ([#47](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/47)).

## 2.1.1

- `POST /api/_action/scalecommerce-vo/libraries/{id}/reprocess` answers 400 instead of 204 when `force` is present but not a boolean (e.g. `"true"` or `1`; `null` still counts as absent); API clients must send `true`/`false` ([#51](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/51)).

## 2.1.0

- The lightbox element is a `<dialog class="scalecommerce-vo-lightbox">` instead of a `<div role="dialog">` (no manual `inert` on the page or `aria-modal`; the class names and the close button are unchanged); themes styling or querying it by tag or `role` need to adapt ([#32](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/32)).
- Pages with videos now contain a `<script type="application/ld+json">` VideoObject (only with a thumbnail and the upload date, which the API has to provide); switch off the plugin setting `jsonLd` if your theme or SEO plugin already outputs one ([#44](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/44)).
- The background hero renders its poster as `<img class="scalecommerce-vo-hero__poster">` behind the video (non-priority heroes: the `<video>` carries no `poster` attribute then); templates overriding the hero should adopt it or keep the single `poster` ([#43](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/43)).
- A native `<video>` with subtitle tracks is loaded with `crossorigin="anonymous"` (the CDN allows any origin); a self-hosted VideoOptimizer must send `Access-Control-Allow-Origin` for the video and subtitle files ([#42](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/42)).
- The native player honours the autoplay, muted start, loop and controls settings of the video's player theme in addition to the element's; set them in VideoOptimizer or override the template ([#41](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/41)).
- Theme `bigPlayButton: false` hides the facade play icon, theme `preload: none` keeps a native player from loading anything before play; theme `controls: false` hides the controls only for autoplaying videos ([#41](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/41)).
- The `data-vo-native-options` and player options JSON carry a new `theme` key and the facade play button gets shape/size modifier classes (`scalecommerce-vo-surface__play--round|rectangle|small|medium|large|hidden`); themes overriding these templates keep working without them ([#41](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/41)).

## 2.0.0

- To use webhooks, create a webhook in VideoOptimizer under Integrations, Webhooks with the URL shown in the VideoOptimizer module (`/api/scalecommerce-vo/webhook` on the shop's admin/API host) and set its signing secret in the plugin setting `webhookSecret`; until then the route answers 503 ([#39](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/39)).
- `VideoOptimizerClient::listVideos()`, `listVideosPage()` and `listAllVideos()` take optional `$tags` and `$metadata` arguments; subclasses overriding them must accept and pass them on ([#37](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/37)).

## 1.2.2

- Leaving the module or switching the CMS element cancels a running upload in the video gallery; before, it ran on in the background and created the video ([#27](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/27)).
- `EmbedPageCacheSubscriber` takes the `VideoOptimizerClient` as optional fourth constructor argument; subclasses overriding the constructor must pass it on ([#25](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/25)).
- API calls no longer follow redirects (answered as 502), and the plugin's HTTP client refuses connections to private addresses (also behind host names and redirects). Not applied behind an outbound proxy (`HTTPS_PROXY`/`ALL_PROXY` or a configured `proxy`, except hosts in `NO_PROXY`; the proxy has to filter). A self-hosted VideoOptimizer on a private network needs the new plugin setting `blockPrivateNetworks` switched off; a failing DNS lookup on the shop server now also blocks the request ([#33](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/33)).

## 1.2.1

- Admin proxy forwards `encoding_quality` on library create/update and rejects invalid values with 400 ([#22](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/22)).
- Admin reprocess route reads the JSON body (malformed → 400) and passes `force` ([#22](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/22)).
- Subclasses overriding `VideoOptimizerClient::reprocessLibrary()` must add `bool $force = false` ([#22](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/22)).
