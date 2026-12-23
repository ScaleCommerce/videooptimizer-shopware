[← README](../README.md)

# Privacy and data protection

VideoOptimizer is made for shops that have to follow the GDPR: hosting in the EU, a German contracting party
(ScaleCommerce GmbH, Berlin), no advertising network and no third-party trackers. A data processing agreement (DPA/AVV)
is available from VideoOptimizer support.

## What happens in the visitor's browser

| | Native player (default) | Hosted player (embed) |
|---|---|---|
| Cookies | none | none |
| Browser storage | nothing | technical entries of the player inside its iframe (`nuxt-color-mode`, `vo_tab_id`, `vue-router:scroll`) |
| Connections | `*.videooptimizer.eu` for preview images and video files | `*.videooptimizer.eu` for player, preview images and video files |
| Third parties such as ad networks | none | none |

*Checked with plugin 2.4.10 in Chrome in December 2026: page opened, video played, then cookies, storage and requests
listed. You can repeat it in the developer tools of your browser (Application and Network).*

Like every image or video from a CDN, a video request transmits the visitor's IP address and browser details to the
delivery network. Name VideoOptimizer in your privacy policy. The cookies that Shopware itself sets are not affected by
the plugin.

If you want nothing at all to be stored, keep the default **native player** and give every video list a detail page: a
video list without one opens the hosted player.

## What the shop server sends

- **From the shop server:** API requests (with the token for admin actions, without it for the public
  embed data used while rendering the storefront). Every request identifies the plugin with a `User-Agent`
  such as `VideoOptimizer-Shopware/2.4.10 (Shopware 6.7.17.1; PHP 8.4.10; +https://shop.example.com)`: plugin,
  Shopware and PHP version and the shop's public URL (`APP_URL`, reduced to scheme, host, port and path).
  VideoOptimizer uses it to show which plugin versions an organization runs.

## API token

The token stays in the plugin configuration on the server. The administration talks to VideoOptimizer through
Shopware; for uploads the browser only receives short-lived presigned URLs.

*This page describes the technology and is not legal advice.*
