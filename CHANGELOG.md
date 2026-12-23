# Changelog

All notable changes to this package. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versioning: [SemVer](https://semver.org/).

## [Unreleased]

## [2.4.12] - 2026-12-23

### Upgrade
- The administration bundle changed: run `bin/console assets:install` and hard-reload the administration ([#130](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/130))

### Added
- `UPGRADE.md`: what existing installations have to do, per version ([#129](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/129))

### Changed
- Library form: a library that uses all resolutions can be narrowed while resolutions outside the plan stay selected, the API accepts them now ([#130](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/130))

## [2.4.11] - 2026-12-23

### Upgrade
- The administration bundle changed: run `bin/console assets:install` and hard-reload the administration ([#128](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/128))

### Fixed
- Library form: the library is read again when the deletion of codecs or resolutions is confirmed, so options added elsewhere meanwhile are not deleted ([#128](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/128))
- Library form: a library that uses all resolutions names the ones outside the plan that have to be deselected too, instead of failing with an API error ([#128](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/128))

## [2.4.10] - 2026-12-23

### Upgrade
- Shopware 6.6: check the player options (autoplay, muted, loop, controls, mini player) of existing elements, changes made to them were not saved until now ([#126](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/126))
- The storefront and administration bundles changed: run `bin/console assets:install` and `bin/console theme:compile`, then hard-reload the administration ([#122](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/122))
- Themes that override `storefront/utilities/video.html.twig` need to take over the new zoom modal branch to play the video there ([#122](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/122))

### Added
- Product video card: "Position in the image gallery" (first, after image n, last), stored in the custom field `scalecommerce_vo_product_video_position`; without a value the video stays the last slide ([#122](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/122))
- Product video plays in the zoom modal of the image gallery instead of showing its poster only ([#122](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/122))

### Changed
- README rewritten, reference documentation moved to [docs/](https://github.com/ScaleCommerce/videooptimizer-shopware/tree/main/docs), new screenshots and plugin description ([#127](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/127))
- A product video that is the first slide loads its poster eagerly ([#122](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/122))

### Fixed
- Product video: after a resize across a breakpoint the play button in the image gallery did nothing ([#122](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/122))
- Product video: a slide left before the video had loaded started playing out of view, and a hosted player was stopped only the first time its slide was left ([#122](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/122))
- Shopware 6.6: switches and checkboxes had no effect (autoplay, muted, loop, controls, mini player and priority of the elements, codecs and resolutions, forced re-encode, default subtitle) ([#126](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/126))
- Library form: an option added elsewhere since the page was opened is no longer removed when the codecs or resolutions are changed ([#123](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/123))
- Library form: codecs and resolutions are only sent when changed, removing one asks first (the API deletes its renditions of all videos at once), and the hint says so ([#123](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/123))
- Library form: a library that uses all resolutions showed none as selected ([#123](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/123))
- Element settings: switching to the "Settings" tab cancelled a running upload ([#124](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/124))
- Video dialog: "Done" saves pending tags and metadata, closing the dialog another way asks first ([#124](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/124))
- Video dialog: a preview image still being processed when the dialog was closed did not show up on the tile ([#124](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/124))
- Library page: switching the library asks before unsaved changes are dropped ([#124](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/124))
- Gallery: a finished upload or import no longer resets the list to the first page ([#124](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/124))
- Library page: number of videos and storage are updated after an upload or a deletion ([#124](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/124))
- Product video keeps playing at its position, and in fullscreen, when the window crosses a breakpoint (rotated phone) ([#125](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/125))
- Product video: a portrait video no longer stretches the image gallery ([#125](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/125))
- Product video: scrolling the page no longer restarts a hosted player ([#125](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/125))
- Lightbox: the player fits into low windows and no longer covers the close button ([#125](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/125))

## [2.4.9] - 2026-12-16

### Upgrade
- Requires Shopware 6.6.1.0 or later: shops on 6.6.0.x update Shopware first (Composer stays on 2.4.8, a manually uploaded 2.4.9 fails the requirements check on update) ([#121](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/121))

### Changed
- Minimum Shopware version raised from 6.6.0.0 to 6.6.1.0, the first release whose product image gallery renders videos (the product video slide never showed on 6.6.0.x) ([#121](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/121))

## [2.4.8] - 2026-12-16

### Fixed
- Product image gallery: the video's thumbnail and its poster in the zoom modal had an empty `alt`; they now read "Video: {title}", falling back to the product name ([#119](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/119))

## [2.4.7] - 2026-12-11

### Upgrade
- The administration bundle changed: run `bin/console assets:install` and hard-reload the administration ([#116](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/116))

### Fixed
- Detail overlay: "Use current frame as preview image" stayed at the low rendition on a paused player and uploaded a blurry frame with the "lower quality" notice; it now seeks again once the top rendition is buffered ([#116](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/116))

## [2.4.6] - 2026-12-11

### Upgrade
- The administration bundle changed: run `bin/console assets:install` and hard-reload the administration ([#113](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/113), [#114](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/114), [#115](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/115))

### Added
- Library module: "Change preview image" in the tile menu of a ready video, for editors; it opens the detail overlay with the poster selection ([#114](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/114))
- Detail overlay: "Use current frame as preview image" takes the frame the player shows (top rendition) as the poster ([#115](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/115))

### Changed
- URL import: a YouTube link gets an info hint that explains why it cannot be imported and what to do instead, no longer a warning; the API's refusal of such a link is shown as info, too ([#113](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/113))
- Detail overlay: poster frames show a loading state until their image has arrived and a "could not be loaded" state when it fails ([#114](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/114))

## [2.4.5] - 2026-12-01

### Upgrade
- The administration bundle changed: run `bin/console assets:install` and hard-reload the administration ([#85](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/85))

### Fixed
- Video gallery (library module, the video pickers of the CMS elements and the product video card): the status badge sat on the right edge of the poster, clipped, instead of the top left corner; Shopware's own `sw-label` CSS overrode its position ([#85](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/85))

## [2.4.4] - 2026-12-01

### Fixed
- `jsonLd` and `playbackToggle` set to `false` from the console without `--json` (stored as the string "false") stayed on; they now parse the stored value ([#84](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/84))
- `blockPrivateNetworks` set to an empty string from the console (`system:config:set … ""`) switched the private network protection off; an empty or blank value now keeps it on, like an unset one ([#84](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/84))

## [2.4.3] - 2026-12-01

### Upgrade
- The storefront bundle and the player templates changed: run `bin/console theme:compile` and clear the cache; themes overriding the background hero, single video or surface templates should adopt the `data-vo-no-toggle` marker ([#83](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/83)).

### Added
- Pause/play button opt-out: plugin setting `playbackToggle` (default on) and the HTML attribute `data-vo-no-toggle` on a video, its surface or any ancestor element; players built on click keep their native controls without the button ([#83](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/83)).
- `data-vo-user-paused` on a `<video>` (set by a theme control or by the plugin on a pause it did not cause) keeps the plugin from starting it by itself ([#83](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/83)).

### Fixed
- An autoplaying video that was paused is no longer restarted when its source falls back to MP4 ([#83](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/83)).

## [2.4.2] - 2026-11-29

### Upgrade
- The administration bundle changed: run `bin/console assets:install` and hard-reload the administration ([#82](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/82)).

### Added
- CI runs the E2E suite on Shopware 6.6 as well as on 6.7 ([#81](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/81)).

### Fixed
- Shopware 6.6: "Rename" and "Delete" in the menu of a video tile also opened the video detail ([#82](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/82)).

## [2.4.1] - 2026-11-29

### Upgrade
- The administration bundle changed: run `bin/console assets:install` and hard-reload the administration ([#79](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/79), [#80](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/80)).
- The button link of the media split and hero elements is the core link field; stored URLs keep working unchanged, overrides of the two element configuration templates need a review ([#79](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/79)).

### Added
- Media split and hero: the button link uses the core link field (URL, product, category, file, email, phone); product, category and file links become the URL of the current sales channel and language ([#79](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/79)).

### Fixed
- Shopware 6.6: the VideoOptimizer blocks stayed empty in the layout editor, their elements could not be configured ([#80](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/80)).

## [2.4.0] - 2026-11-29

### Upgrade
- The administration was restructured; run `bin/console assets:install` (block preview images moved to `bundles/scalevideooptimizer/img/cms/`) and hard-reload the administration ([#77](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/77)).
- Administration templates changed: the library page renders its cards per tab (blocks `scalecommerce_vo_list_*` keep their names but sit inside `sw-tabs` content), the CMS element configurations are wrapped in Content/Settings tabs, the product video card embeds the gallery in a modal and `scalecommerce-vo-tag-picker` is one `sw-multi-tag-select` field; overrides of these templates need a review ([#77](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/77)).
- The file inputs of the upload, poster and subtitle forms are core `sw-file-input` components (drag and drop); plugins extending `onFileSelected(event)` now receive the file ([#77](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/77)).
- The storefront bundle changed (mini player): run `bin/console theme:compile` and clear the cache ([#77](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/77)).
- New administration snippets (`list.tab*`, `gallery.networkError|selected|notAVideo`, `tags.newPlaceholder|existing`, `productVideo.none|choose|change|pickerTitle|close`); overridden snippet files keep working ([#77](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/77)).
- The product video card stores the library only together with a video; a library-only value left by 2.2.x is harmless and removed with the next change of the video ([#69](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/69)).
- `SCALECOMMERCE_VO_E2E_API` exists for the end-to-end tests and is honoured only with `APP_ENV=e2e` or `test`; nothing to do, the base-URL hardening is unchanged elsewhere ([#78](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/78)).

### Added
- Playwright end-to-end tests (admin smoke in en/de, admin flows, editor, storefront, axe scans) against a local fake VideoOptimizer API, `just e2e` in the dev environment and a CI job; optional live smoke against a temporary library when `VO_E2E_TOKEN` is set ([#78](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/78)).
- Test mode `SCALECOMMERCE_VO_E2E_API` (`E2eApi`) for the fake API, only in the `e2e`/`test` environment ([#78](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/78)).

### Changed
- Administration: library page in tabs (Videos, Library, Subtitles, Webhook and index, Savings), create mode shows only the library form, one error banner for a missing/rejected token without actions; core file inputs with drag and drop; one tag field with suggestions; stable status badge and checkmark on gallery tiles; add-video card with headings and the same field order for upload and import; core empty state in select mode ([#77](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/77)).
- CMS element configurations with Content/Settings tabs; the focal point shows only for a fixed format with the native player, the autoplay hint only with autoplay; block previews are images; the media split kicker is shown as in the storefront ([#77](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/77)).
- Product video card is compact (chosen video, "Change" opens the picker in a modal) ([#77](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/77)).
- Mini player stands above the theme's scroll-to-top button and unpins when the video has ended ([#77](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/77)).

### Fixed
- Tags of the video detail could not be edited on Shopware 6.6 (`v-model` on the tag picker maps to `value` there) ([#77](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/77)).
- Product video card follows the parent language chain (de-CH, de-DE, system language) for the inherited video ([#69](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/69)).
- Changing the library in a language no longer stores a library without a video ([#69](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/69)).
- Network errors during an upload show a translated message instead of the browser's text ([#69](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/69)).
- The product gallery facade of an untitled video reads "Play video", not "Play: Video" ([#69](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/69)).

## [2.3.1] - 2026-11-29

### Upgrade
- With `framework.cache.app` set to an in-memory array adapter (`APP_ENV=dev`) the ownership index now lives in a plugin pool in `var/cache/<env>_h<hash>/scalecommerce_vo` (dropped by a cache clear and by plugin changes; expired entries are pruned on every build); shops with a persistent `cache.object` (filesystem, Redis) are unchanged ([#72](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/72)).
- The administration snippets of the ownership index moved from `apiNotice.index*` to `webhook.index*`; overrides of the old keys no longer apply ([#71](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/71)).
- German texts address the user with "Du" throughout and use "Videodetail-Index", "Videoraster" and "Medien-Split"; overridden German snippets keep their old wording ([#75](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/75)).
- The video list renders its element id as `id="scalecommerce-vo-video-list-<element id>"` and its paging links end with that anchor; the video detail element has an optional "Video list page" setting (`listCategoryId`) for a link back from "not found" (new snippet `scalecommerce-vo.storefront.videoBackToList`); rebuild the theme (`theme:compile`) and clear the cache ([#74](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/74)).
- The product video's VideoObject JSON-LD is output once by the new template `storefront/page/content/product-detail.html.twig` (page extension `scalecommerceVoProductVideo`), no longer inside the gallery slide; themes overriding that template or `utilities/video.html.twig` need to keep it. The cloned gallery slides keep their (clickable) facades on purpose ([#76](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/76)).
- An idle native player with an MP4 rendition now carries the MP4 as its idle source with `preload="none"` and attaches hls.js (position kept) on the first play; before that no media source and no segments are loaded, so no loading spinner shows over the poster. A video without an MP4 attaches hls.js at once as before; code that expects data before the first play must not rely on it ([#73](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/73)).

### Changed
- The ownership index uses a persistent filesystem pool when `cache.object` is an array adapter and prunes it on every build ([#72](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/72)).
- Native players start hls.js on the first play instead of at page load ([#73](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/73)).
- Video list titles wrap, paging links keep the list in view, "not found" can link back to the list page ([#74](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/74)).
- Administration: read-only library form without the permission, tab title, loaders for create/delete, current poster frame marked (also after reopening) and confirmed, translated status, refreshed poster and tag filter, focused rename field, empty state without a library, consistent German wording, violet VO extension icon ([#75](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/75)).
- The product video's JSON-LD is rendered once per product page ([#76](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/76)).

### Fixed
- Ownership index card showed raw snippet keys; the snippet-key test now also covers runtime-built keys ([#71](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/71)).

## [2.3.0] - 2026-11-29

### Upgrade
- A new scheduled task `scalecommerce_vo.refresh_ownership_index` builds the ownership index; register it with `bin/console plugin:update ScaleVideoOptimizer` (or `scheduled-task:register`) and make sure the scheduled tasks run (cron / `messenger:consume`); until the first build (or `bin/console scalecommerce:vo:index`) video details use the per-uuid lookup as before ([#70](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/70)).
- New plugin settings `ownershipIndexInterval` (default 15 minutes), `lookupBudgetSite` (30) and `lookupBudgetClient` (10) with the previous limits as defaults; the index is stored in the object cache (`cache.object`, scoped by token), so a cache clear drops it until the next refresh ([#70](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/70)).
- The API token needs `library:view` for the index (without it the refresh logs one warning a day and video details keep using the per-uuid lookup); run `bin/console scalecommerce:vo:index` in deploy scripts, since a cache clear or plugin update drops the index ([#70](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/70)).
- A video detail with a fresh complete index answers "not found" for a uuid that is not in it without asking the API (HTTP cache lifetime capped at 5 minutes; on 6.6 not kept in the Store API route cache); a video uploaded since the last refresh needs the `video.ready` webhook or the next refresh ([#70](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/70)).
- Multiple web servers need a shared `cache.object` and `LOCK_DSN` for the index (otherwise video details use the per-uuid lookup) ([#70](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/70)).
- `VideoOptimizerClient` takes the `OwnershipIndex` as an optional last constructor argument ([#70](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/70)).

### Added
- Ownership index of all videos of the organization (scheduled refresh, CLI `scalecommerce:vo:index` with `--status`, webhook and admin updates); video detail pages are verified from it without an API call per video ([#70](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/70)).
- Index state and a "Rebuild index now" action (permission editor) in the Webhook card of the VideoOptimizer module ([#70](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/70)).
- Settings for the lookup budgets (site-wide and per client, 1 to 1000) and the index refresh interval (5 to 1440 minutes) ([#70](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/70)).

## [2.2.1] - 2026-11-29

### Upgrade
- `composer.json` requires `shopware/storefront` (same range as `shopware/core`); a shop without the storefront bundle can no longer install or update the plugin ([#66](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/66)).
- A video detail (`?vo_video=`) or a list follow-up page that is temporarily unavailable (API outage, rate limit, refusal, exhausted lookup budget) now answers `503` with `Retry-After: 60` instead of `200` with `noindex`; only a verified "not found" keeps `noindex`. Monitoring that treats 5xx as an alarm will see these during API outages ([#56](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/56)).
- Uncached lookups of videos from the URL are limited to 10 per minute and client (IP, IPv6 per /64) within the existing 30 per minute for the shop; behind a reverse proxy or CDN configure `TRUSTED_PROXIES`, otherwise all visitors share one client's 10 per minute; verified videos are remembered for 24 h instead of 1 h ([#55](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/55)).
- `VideoOptimizerClient` takes the `request_stack` as an optional last constructor argument, `VideoListElementResolver` the ignored URL parameters, and `VideoDetailMetaSubscriber` the SEO URL placeholder handler; subclasses or manual instantiation keep working with the defaults ([#55](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/55), [#57](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/57), [#58](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/58)).
- New storefront markup, snippets and styles (`scalecommerce-vo.storefront.pause`, `playTitle`, changed `sceneAria`; `scalecommerce-vo-video__toggle`, `scalecommerce-vo-video__notice`): native `<video>` elements carry an `aria-label`, autoplaying players without controls get a pause/play button, the "cannot be played" notice is a `role="status"` element instead of CSS generated content; themes overriding the player templates should adopt them; compile the theme (`theme:compile`) after the update ([#59](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/59), [#60](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/60), [#67](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/67)).
- The video list's paging links no longer carry the parameters of `shopware.http_cache.ignored_url_parameters` (e.g. `utm_*`, `gclid`) ([#58](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/58)).
- The product video card needs the permission `scalecommerce_vo.viewer` (editors without it no longer see it), and without `product.editor` it is read-only; the "Off for this language" choice is stored as an empty string in `scalecommerce_vo_product_video` ([#61](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/61), [#62](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/62)).

### Added
- Pause/play button for a native player that autoplays while its native controls are off (option, play while visible or player theme), also for players built after a facade or lightbox click and when the theme makes the player non-interactive ([#59](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/59)).
- The product video card shows the video inherited from the default language (marked) and offers "Off for this language" ([#61](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/61)).

### Changed
- Uncached video lookups are limited per client (10 of the 30 per minute for the shop); verified owners, also those seeded from list pages, are cached for 24 h ([#55](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/55)).
- The product video card is shown only with `scalecommerce_vo.viewer` and is read-only without `product.editor` ([#62](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/62)).
- `shopware/storefront` is a requirement; the PHPStan ignore patterns for its classes are gone ([#66](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/66)).
- CI runs the GitHub Actions and the JavaScript toolchain on Node.js 24 ([#53](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/53)).

### Fixed
- A temporarily unavailable video detail or list follow-up page answers 503 with `Retry-After: 60` and no `noindex`, so search engines keep the page ([#56](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/56)).
- A video deleted without a webhook shows "not found" instead of a day of 503, and an upstream 400 for a list cursor falls back to the first page ([#56](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/56)).
- The canonical of a video detail on a landing page is built from the landing page's SEO URL instead of `/landingPage/<id>` ([#57](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/57)).
- The video list's paging links no longer take over the first visitor's campaign parameters through the page cache ([#58](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/58)).
- Native `<video>` elements have an accessible name and the "cannot be played" notice is announced ([#60](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/60)).
- Keyboard focus alone (Tab) on a hosted player no longer pins an idle mini player; clicks and taps still count as started ([#64](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/64)).
- The accessible name of the scene buttons contains their visible text in the visible order (WCAG 2.5.3) ([#67](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/67)).
- The product video card shows and edits the video per content language ([#61](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/61)).
- The gallery's management mode shows the full title as a tooltip ([#63](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/63)).
- Upload parts are not retried after a 4xx answer of the storage host (except 408 and 429), and the editor sees the reason of a failed upload ([#65](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/65)).
- `just validate` reports 0 errors again: the PHPStan findings in `VideoOptimizerClient` are fixed ([#66](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/66)).
- Tests no longer fail on macOS, with `symfony/http-client` 7.4 or under Xdebug's develop mode ([#68](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/68)).
- PHPStan no longer fails on ignore patterns that match nothing ([#54](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/54)).

## [2.2.0] - 2026-11-28

### Upgrade
- The plugin extends the core template `storefront/utilities/video.html.twig` (the video of a product is rendered through it; every other video falls through to the core template): themes that also override it have to extend or merge it, and a product with a video shows one more slide/thumbnail in its image gallery. The new setting `productVideoPlayerMode` (native or hosted embed, default native) chooses the player ([#48](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/48)).
- The video of a product is stored in the product's custom fields `scalecommerce_vo_product_video` and `scalecommerce_vo_product_video_library` (no entity, no migration, no custom field set); uninstalling leaves these keys in the products' custom fields, they are harmless ([#48](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/48)).
- The native player no longer starts "Autoplay" (play while visible) for visitors with `prefers-reduced-motion` or the browser's data saver: the poster and the controls stay ([#45](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/45)).
- New storefront snippets (`scalecommerce-vo.storefront.*`: scenes, video list, not found) and styles for the new elements; compile the theme (`theme:compile`) after the update ([#45](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/45)).
- A hosted embed (`playerMode` embed) of the single video element is sized to the video's own ratio instead of always 16:9 (portrait videos no longer sit in a landscape box); set the new format option to 16:9 to keep the old look ([#47](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/47)).
- Scene previews load `<api base URL>/videos/{uuid}/thumbnails/{0-9}` (public, redirects to the VideoOptimizer CDN); a Content-Security-Policy `img-src` has to allow the API host and `*.cdn.videooptimizer.eu`. The player plugin sets `__scvoReady` on its element ([#46](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/46)).
- New storefront plugin `ScalecommerceVoMini` (`[data-scalecommerce-vo-mini]`) and the option `miniPlayer` (default off, stored in the slot config); the mini player does not combine with "Autoplay", which pauses a video that leaves the view ([#49](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/49)).
- New element options `format`, `focalX` and `focalY` (single video, media split) are stored in the slot config; existing elements keep the original ratio. Themes can style the new `scalecommerce-vo-surface--portrait` / `scalecommerce-vo-video--portrait` classes (max width 420 px) ([#47](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/47)).

### Added
- Product video next to the product images (only galleries fed by the product's media get the slide): a card on the product detail page selects a video (library and gallery picker as in the CMS elements); the storefront (6.6 and 6.7) shows it as the last slide of the product image gallery with its poster in the thumbnail strip, a click plays it in place with sound (native or hosted player, setting `productVideoPlayerMode`), it stops when the visitor moves to another slide; variants inherit the main product's video and can set their own ([#48](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/48)).
- New CMS elements and blocks "Video list" (cards of a library's ready videos, optional tag filter, 3-48 per page with cursor links, filled up from up to three API pages so a page is not empty while older ready videos exist, linking to a detail page or opening the hosted player in a lightbox; one cached list request, no embed lookup per card, the page is tagged with the library and every listed video) and "Video detail" (video from `?vo_video=<uuid>`, accepted only after an authenticated lookup proved it belongs to the token's organization and, if chosen, the element's library - the public embed proves nothing; cached 1 h (seeded by the video list, so a card's detail page costs no lookup), only a 404 is a miss (cached 5 min), 400/403/5xx and the limit of 30 uncached lookups per minute (crafted list cursors count too) are temporary; the URL video's embed is requested only after the check; not-found pages are tagged with the video; default video as fallback; neutral "not found" with `noindex` and no title anywhere; "temporarily unavailable" during an API outage; page title, description and a per-video canonical from the verified video) ([#45](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/45)).
- Floating mini player (option on the single video and chapters elements): while a playing video scrolls out of view (< 1 % visible) its box is pinned bottom right (320 px, 180 px for portrait formats, safe-area insets, below modals, from 600 px viewport width), the original place keeps its height, the video/iframe is never moved; close button (unpins and pauses; a hosted player is reloaded without autoplay) and Escape (unpins); scrolling back unpins; playback only counts as started by the visitor (a click or key on the player or a scene; autoplay and play-while-scrolling never pin), a hosted player once it is clicked or a scene was clicked, opening a lightbox unpins and pauses it, the focus moves to the player after closing ([#49](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/49)).
- New CMS element and block "Video with chapters": the player (native or hosted, shown directly) plus a row of 3-10 scene previews, the video's automatic thumbnails spread evenly with their start time (`duration / 11 * (i + 1)`); a click jumps to the scene and plays (hosted: reloads the embed with `t`), the playing scene is marked `aria-current`; optional scene titles, one per line ([#46](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/46)).
- Format option for the single video and media split elements: original, 16:9, 9:16, 1:1, 4:5 or 21:9; the video and poster cover the surface (`object-fit: cover`, the hosted embed gets `fit=cover`), portrait formats are capped at 420 px width; an optional focal point (X/Y in percent) sets `object-position` (not supported by the hosted embed) ([#47](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/47)).

## [2.1.1] - 2026-11-28

### Upgrade
- `POST /api/_action/scalecommerce-vo/libraries/{id}/reprocess` answers 400 instead of 204 when `force` is present but not a boolean (e.g. `"true"` or `1`; `null` still counts as absent); API clients must send `true`/`false` ([#51](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/51)).

### Fixed
- The reprocess route rejects a `force` that is not a boolean (other than `null`) with 400 instead of treating it as false ([#51](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/51)).
- The library form shows a permanent note that a changed quality mode applies to existing videos only after a reprocess with "Re-encode all qualities" ([#50](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/50)).
- The gallery selection mode opens the file picker from a button like the management mode (hidden input with an accessible name, file name shown); long titles and status badges wrap or carry a `title` ([#52](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/52)).

## [2.1.0] - 2026-11-28

### Upgrade
- The lightbox element is a `<dialog class="scalecommerce-vo-lightbox">` instead of a `<div role="dialog">` (no manual `inert` on the page or `aria-modal`; the class names and the close button are unchanged); themes styling or querying it by tag or `role` need to adapt ([#32](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/32)).
- Pages with videos now contain a `<script type="application/ld+json">` VideoObject (only with a thumbnail and the upload date, which the API has to provide); switch off the plugin setting `jsonLd` if your theme or SEO plugin already outputs one ([#44](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/44)).
- The background hero renders its poster as `<img class="scalecommerce-vo-hero__poster">` behind the video (non-priority heroes: the `<video>` carries no `poster` attribute then); templates overriding the hero should adopt it or keep the single `poster` ([#43](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/43)).
- A native `<video>` with subtitle tracks is loaded with `crossorigin="anonymous"` (the CDN allows any origin); a self-hosted VideoOptimizer must send `Access-Control-Allow-Origin` for the video and subtitle files ([#42](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/42)).
- The native player honours the autoplay, muted start, loop and controls settings of the video's player theme in addition to the element's; set them in VideoOptimizer or override the template ([#41](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/41)).
- Theme `bigPlayButton: false` hides the facade play icon, theme `preload: none` keeps a native player from loading anything before play; theme `controls: false` hides the controls only for autoplaying videos ([#41](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/41)).
- The `data-vo-native-options` and player options JSON carry a new `theme` key and the facade play button gets shape/size modifier classes (`scalecommerce-vo-surface__play--round|rectangle|small|medium|large|hidden`); themes overriding these templates keep working without them ([#41](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/41)).

### Added
- The lightbox is a native `<dialog>` opened with `showModal()`: the browser keeps the focus inside, makes the page inert and closes it on Escape, also while the native controls or the embed iframe have the focus as far as the browser allows; browsers without `showModal()` keep the previous behaviour ([#32](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/32)).
- schema.org `VideoObject` (JSON-LD: name, description, thumbnailUrl, uploadDate when the embed config carries it, duration, contentUrl, embedUrl) for every video on a page, once per video; the plugin setting `jsonLd` (default on) switches it off ([#44](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/44)).
- Responsive posters: the facade poster and the background hero poster use `posterSrcset` (`srcset` and `sizes`); a hero with "priority" preloads its poster (`fetchpriority="high"`, the hero poster is not lazy loaded) ([#43](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/43)).
- Subtitle tracks of the video (`tracks` of `GET /embed`) become `<track>` elements in the native player (direct, facade and lightbox); the `<video>` gets `crossorigin="anonymous"` when there are tracks ([#42](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/42)).
- The native player applies the player theme of `GET /embed`: controls, autoplay with muted start, loop, preload (`none` or `metadata`; the theme's `auto` is capped to `metadata` so nothing downloads before play), `interactive: false` (direct players), no fullscreen/playback-rate menu/Picture-in-Picture where the browser's controls allow it, play button shape/size/visibility on the facade, and the accent colour as `--vo-accent` (focus ring of the plugin's own controls). Control bar colour, volume, time display and quality menu cannot be changed on native controls and are ignored ([#41](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/41)).

## [2.0.1] - 2026-11-27

### Fixed
- `composer.json` carried the version 1.2.2 in the 2.0.0 tag, so Packagist did not publish 2.0.0; 2.0.1 is the same code with the correct version.

## [2.0.0] - 2026-11-27

### Upgrade
- To use webhooks, create a webhook in VideoOptimizer under Integrations, Webhooks with the URL shown in the VideoOptimizer module (`/api/scalecommerce-vo/webhook` on the shop's admin/API host) and set its signing secret in the plugin setting `webhookSecret`; until then the route answers 503 ([#39](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/39)).
- `VideoOptimizerClient::listVideos()`, `listVideosPage()` and `listAllVideos()` take optional `$tags` and `$metadata` arguments; subclasses overriding them must accept and pass them on ([#37](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/37)).

### Added
- Subtitles per video (list, upload .vtt/.srt, download, delete) in the video detail and management of the organization's subtitle languages (list, add, delete; 409 shows how many videos still use a language) in the module ([#36](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/36)).
- Tags and metadata (key/value, e.g. CMS IDs) editable in the video detail; the video lists filter by tag and by metadata value ([#37](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/37)).
- Savings card in the module: file-size reduction and estimated bandwidth saved, for the organization or a library and a period ([#38](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/38)).
- Webhook receiver `POST /api/scalecommerce-vo/webhook` (API route without login, HMAC-SHA256 signature, replay window, duplicate detection, 1 MiB limit) that drops the cached embed and the cached pages of a video on `video.ready` and `video.failed`; the plugin setting `webhookSecret` and a module card with the URL to enter in VideoOptimizer ([#39](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/39)).
- The element configuration and the editor preview flag a selected video that no longer exists ([#35](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/35)).

### Fixed
- Subtitle upload sent the file with a JSON Content-Type and never reached the API; a failed upload now shows its error next to the form and keeps the file ([#36](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/36)).
- The video detail retries the playback lookup (3 times, 5 s apart) for a video that just became ready before it says the video cannot be played.
- A new library is created with the resolutions and codecs the form shows (included options preselected).

### Changed
- GitHub Actions run PHPUnit and PHPStan (level 5) on Shopware 6.6 and 6.7, Vitest and `shopware-cli extension validate` on every push and pull request ([#40](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/40)).
- DOM tests (Vitest/jsdom) for the storefront player, the facade and lightbox blocks and the hero lifecycle ([#34](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/34)).

## [1.2.2] - 2026-11-27

### Upgrade
- Leaving the module or switching the CMS element cancels a running upload in the video gallery; before, it ran on in the background and created the video ([#27](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/27)).
- `EmbedPageCacheSubscriber` takes the `VideoOptimizerClient` as optional fourth constructor argument; subclasses overriding the constructor must pass it on ([#25](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/25)).
- API calls no longer follow redirects (answered as 502), and the plugin's HTTP client refuses connections to private addresses (also behind host names and redirects). Not applied behind an outbound proxy (`HTTPS_PROXY`/`ALL_PROXY` or a configured `proxy`, except hosts in `NO_PROXY`; the proxy has to filter). A self-hosted VideoOptimizer on a private network needs the new plugin setting `blockPrivateNetworks` switched off; a failing DNS lookup on the shop server now also blocks the request ([#33](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/33)).

### Added
- Plugin setting `blockPrivateNetworks` (default on) to allow connections to private networks ([#33](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/33)).

### Changed
- Tests no longer depend on the install method; input-check boundaries covered ([#26](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/26)).
- README notes that `system_config:read` exposes the API token to MCP clients ([#31](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/31)).
- README documents the lightbox keyboard limitation while native controls or the embed iframe hold the focus ([#32](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/32)).
- A redirect answer from the API is reported as 502 with a hint to check the API base URL ([#33](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/33)).

### Fixed
- Unread embed lookups are cancelled at the end of the request and a failed lookup no longer keeps the client alive; fixes the test suite exiting 255 ([#25](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/25)).
- Library delete, reprocess and update invalidate cached pages and cached embeds by a per-library cache tag, also when the video listing is truncated or fails; pages are tagged with the library of their elements and grid items ([#29](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/29)).
- Background hero and autoplaying players keep playing after the MP4 fallback and continue at the same position; a hero play click before the source is attached is no longer lost, and is used only once ([#28](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/28)).
- Closing the video gallery aborts a running upload, so no video is created afterwards ([#27](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/27)).
- Video gallery keeps its loaded pages after rename, delete and poster changes (the changed entry is updated in place); media-library posters with a generic `Content-Type` use the media entity's type or file extension ([#30](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/30)).

### Security
- Base URL guard checks the IDNA-normalised host (full-width `localhost`), resolved IPs and redirect targets via `NoPrivateNetworkHttpClient` ([#33](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/33)).

## [1.2.1] - 2026-11-27

### Upgrade
- Admin proxy forwards `encoding_quality` on library create/update and rejects invalid values with 400 ([#22](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/22)).
- Admin reprocess route reads the JSON body (malformed → 400) and passes `force` ([#22](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/22)).
- Subclasses overriding `VideoOptimizerClient::reprocessLibrary()` must add `bool $force = false` ([#22](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/22)).

### Added
- Library encoding quality (performance/quality) and forced reprocess ([#22](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/22)).

### Changed
- Custom poster upload no longer sends a redundant poster selection ([#23](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/23)).

### Fixed
- URL import explains rejected YouTube links ([#24](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/24)).

## [1.2.0] - 2026-11-27

### Breaking
- Theme JS extending a plugin class via `PluginManager.getPlugin(...).get('class')` must use `PluginManager.override()` ([#17](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/17)).

### Changed
- Storefront loads player code and hls.js only on pages with video ([#17](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/17)).
- hls.js 1.7 ([#19](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/19)).
- README documents current behaviour and the data sent to VideoOptimizer ([#18](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/18)).

### Deprecated
- `EmbedAvailability` → `EmbedRenderState`, `DegradedEmbedCacheSubscriber` → `EmbedPageCacheSubscriber` (aliases kept) ([#21](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/21)).

### Removed
- `getAllVideos()` of the admin API service; `buildVideoSurface()` lost its unused `$presentation` argument ([#21](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/21)).

## [1.1.0] - 2026-11-27

### Breaking
- Proxy/firewall filtering by User-Agent: allow `VideoOptimizer-Shopware/*`.
- Theme overrides of the background hero template: adopt the new markup for the pause button and reduced motion ([#6](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/6)).
- CMS editors need the VideoOptimizer Viewer role to pick videos ([#11](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/11)).

### Added
- `User-Agent` with plugin, Shopware and PHP version and shop URL on every API request.
- Admin gallery pages 60 videos at a time ([#15](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/15)).
- Upload progress, per-part retry and cancel; processing tracked in the background ([#10](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/10)).
- Admin explains missing/rejected token and missing permissions; actions follow the user's role ([#11](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/11)).
- Background hero: pause button, honours `prefers-reduced-motion` and data saver ([#6](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/6)).

### Changed
- Native players load segments only on playback and autoplay only while visible ([#8](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/8)).
- Embed lookups run in parallel; API outages fail fast for 60 s ([#4](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/4)).
- Pages are cache-tagged per video and invalidated on admin changes ([#3](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/3)).
- Server-side list collection is time-boxed and logs truncation ([#15](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/15)).
- Shopware 6.8 preparation: PHP service/route config, inline styles moved to CSS classes ([#16](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/16)).

### Fixed
- Storefront accessibility: iframe titles, focus after facade, lightbox dialog/focus trap ([#7](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/7)).
- Admin accessibility and missing translations ([#13](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/13)).

## [1.0.2] - 2026-11-27

### Breaking
- API/embed base URLs with userinfo, query, fragment, localhost or non-public IPs are rejected ([#5](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/5)).
- Admin proxy: non-UUID ids → 404; upstream 401/403 and transport errors → 502 with error code ([#1](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/1), [#2](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/2), [#5](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/5)).

### Fixed
- Unreachable API or timeouts no longer end in an unhandled 500 ([#1](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/1)).
- A rejected API token no longer triggers an admin session refresh ([#2](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/2)).
- Pages rendered with a failed embed are cached for at most 60 s ([#3](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/3)).
- Videos without playable sources are hidden; fatal HLS errors fall back to MP4 or a notice ([#9](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/9)).
- Admin: saving without a library, stale gallery after switching, poster polling, media-library posters ([#12](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/12)).
- Source maps no longer shipped; tests run on PHPUnit 12+ ([#14](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/14)).

### Security
- Path traversal via `..` in admin proxy route parameters ([#5](https://github.com/ScaleCommerce/videooptimizer-shopware/issues/5)).

## [1.0.1] - 2026-11-26

### Fixed
- Admin video detail dialog plays the video instead of only showing the poster.

## [1.0.0] - 2026-11-26

### Changed
- Default `embedBaseUrl` is `https://player.videooptimizer.eu` (stored values are kept).

### Fixed
- Embed iframes allow picture-in-picture and fullscreen.
- Renaming a video uses a modal instead of the browser prompt.
- `shopware-cli extension validate` passes without errors.

## [0.5.2] - 2026-09-04

### Fixed
- Background hero: wrapped headline lines no longer overlap.

## [0.5.1] - 2026-09-04

### Changed
- Library page uses Shopware's native layout (smart bar, cards, context menus).

## [0.5.0] - 2026-09-04

First public release.

### Added
- Library reprocess, URL import, `embedBaseUrl` setting, Shopware 6.6 admin bundle, delete confirmations.

### Changed
- Embed lookups cached 1 h (failures 60 s), no blocking retry on 429.
- hls.js light build; lightbox and player teardown fixed.

### Fixed
- Upload/poster polling stops on failure; storefront cache invalidated after admin changes.

### Security
- Stored XSS in media split rich text and call-to-action URLs.
- API and embed base URLs must be `https://`; request bodies and content types allowlisted; embed iframes sandboxed.

## [0.4.0] – [0.4.7] - 2026-07-18 – 2026-07-27

Internal pre-releases: library editor, video detail with poster selection, CMS elements Media split, Background hero, Spotlight and Video grid, layout-accurate editor previews.

## [0.2.0] – [0.3.0] - 2026-07-18

Internal pre-releases: admin module (libraries, upload, rename, delete), video gallery, CMS element "Video" with native or embed player, ACL.
