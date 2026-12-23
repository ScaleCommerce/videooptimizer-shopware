[← README](../README.md)

# Configuration

Open **Extensions → My extensions → VideoOptimizer → Configure**. All settings are global; values saved for a single sales
channel are ignored.

| Field | Description |
|---|---|
| `apiToken` | Your VideoOptimizer API token (`vp_...`). |
| `apiBaseUrl` | API base URL, must be `https://`. Default: `https://api.videooptimizer.eu/api/v1`. |
| `embedBaseUrl` | Public host serving the hosted embed player, must be `https://`. Default: `https://player.videooptimizer.eu`. Existing installations that still use `https://videooptimizer.eu` keep working. |
| `webhookSecret` | Signing secret of the webhook, see [Webhooks](operations.md#webhooks). |
| `jsonLd` | Output a schema.org `VideoObject` (JSON-LD) once per video on a page (default on). Switch off if your theme or SEO plugin already outputs one. Like all plugin settings it is global, not per sales channel. |
| `playbackToggle` | Pause/play button on background/hero videos and on native players that autoplay without controls (default on). Switch off only if your theme brings its own control, see [Pause/play button](theming.md#pauseplay-button). Global, like `jsonLd`. |
| `productVideoPlayerMode` | Player of the product video in the image gallery: native (default) or hosted embed. |
| `ownershipIndexInterval` | Minutes between rebuilds of the ownership index (5 to 1440, default 15), see [Video detail at scale](operations.md#video-detail-at-scale). |
| `lookupBudgetSite` / `lookupBudgetClient` | Uncached lookups per minute for the whole shop (default 30) and per client (default 10), 1 to 1000: video detail pages while the ownership index is missing, incomplete or the video not ready, and list follow-up pages (cursors from the URL). |
| `blockPrivateNetworks` | Refuse connections to private, loopback and link-local addresses, also behind host names and redirects (default on). Switch off for a self-hosted VideoOptimizer on a private network; not applied behind an outbound proxy. |

## Permissions (ACL)

The module is gated by the `scalecommerce_vo` privilege group under **Content**, with the usual four roles:

| Role | Grants |
|---|---|
| Viewer | Read libraries, videos, encodings, thumbnails |
| Editor | Update libraries and videos, select/upload posters and thumbnails, reprocess a library |
| Creator | Create libraries, upload/import videos (depends on viewer + editor) |
| Deleter | Delete videos and libraries |

Poster and thumbnail selection and library reprocessing require **update**; deleting videos or libraries
requires **delete**.

The administration only shows the actions a user may perform. **CMS editors** who place VideoOptimizer
elements in Shopping Experiences need at least the **Viewer** role, independent of their CMS permissions;
without it, the element configuration explains which permission is missing. The product video card on the
product detail page is shown only with the **Viewer** role, and only users with `product.editor` can change it.

**Shopware MCP server.** The API token is stored in the system configuration. If you connect an MCP client
to Shopware's (experimental) MCP server, its `system_config:read` privilege exposes the token
(`ScaleVideoOptimizer.config.apiToken`) to that client. Grant it only to clients you trust, or give the
token the narrowest permissions in your VideoOptimizer account. The plugin registers no MCP tools.
