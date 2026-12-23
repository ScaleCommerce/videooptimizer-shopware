[← README](../README.md)

# Troubleshooting

| Symptom | Cause | Fix |
|---------|-------|-----|
| A request fails with **400 "VideoOptimizer API token is not configured."** | No token saved, or the configured API base URL isn't `https://` | Open the plugin configuration and save a valid `vp_...` token / an `https://` base URL |
| The org-wide video listing (all libraries) fails with **403** | The token lacks the `library:view` permission | Grant `library:view` to the token in your VideoOptimizer account, or browse per library instead |
| Saving a non-`https://` API/embed base URL is **rejected** | Both URLs are required to be `https://` so the token and storefront traffic are never sent in plaintext | Use an `https://` URL |
| A video **renders nothing** on the storefront | The video was deleted upstream, or a lookup failure is still cached (up to 60 seconds) | Wait for the cache to expire, or check the Shopware log for a `warning` naming the video UUID and the upstream error |
| The administration shows **"No VideoOptimizer API token is configured"** or **"…lacks the View permission"** | Token missing/rejected, or the admin user has no VideoOptimizer role | Save a valid token (users allowed to change plugin settings get a link), or grant the **Viewer** role under **Settings → Users & permissions → Roles** |
| Videos **disappear for about a minute** | The VideoOptimizer API was unreachable or rate-limited; uncached videos fail fast for 60 seconds | Nothing to do; pages rendered meanwhile are cached for 60 seconds only and recover automatically |
| Requests to VideoOptimizer are **blocked by a proxy/firewall** | Outgoing requests carry the `User-Agent` `VideoOptimizer-Shopware/<version> (…)` | Allow that User-Agent and the hosts `api.videooptimizer.eu` / `player.videooptimizer.eu` |
| Requests fail and the log shows **`Host "…" is blocked`** or **`IP "…" is blocked`** | The private network guard refused the connection: the API host resolves to a private address (self-hosted VideoOptimizer), or the shop server cannot resolve the host name (DNS failure, or a proxy-only network without an outbound proxy configured) | Self-hosted on a private network: switch off **Block private networks** in the plugin configuration. DNS failure: fix name resolution on the shop server. Proxy-only network: configure `HTTPS_PROXY` (the guard is then not applied) |
| In the **lightbox**, Tab/Esc seem not to work while the native controls or the embed iframe have the focus | The browser does not pass key events to the page there. The lightbox is a native modal `<dialog>`, so the browser itself keeps the focus inside and closes it on Escape as far as it allows | If a browser does not close it, click outside the player or on the close button |
| The admin still shows the **old UI after an update** | The browser served the previous cached admin bundle | Hard-reload the administration (`Cmd+Shift+R` / `Ctrl+Shift+R`) |
