<div align="center">

# VideoOptimizer for Shopware

**Product videos that start fast, look sharp and set no cookies. Managed where you manage your shop.**

[![Latest Version](https://img.shields.io/packagist/v/scalecommerce/videooptimizer-shopware.svg)](https://packagist.org/packages/scalecommerce/videooptimizer-shopware)
[![PHP](https://img.shields.io/badge/php-%E2%89%A5%208.2-777bb4.svg?logo=php&logoColor=white)](https://www.php.net/)
[![Shopware](https://img.shields.io/badge/Shopware-6.6%20%7C%206.7-189eff.svg)](https://www.shopware.com/)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

[**Start your free 30-day trial**](https://videooptimizer.eu/en/integrations/shopware) (no credit card) · [Pricing](https://videooptimizer.eu/en/pricing) · [Documentation](#documentation) · [Report a bug](https://github.com/ScaleCommerce/videooptimizer-shopware/issues)

![Shopware storefront with a background video behind the headline and a video next to text](https://raw.githubusercontent.com/ScaleCommerce/videooptimizer-shopware/main/docs/screenshots/storefront.jpg)

</div>

Video shows what a product photo cannot: how something moves, sounds, fits and works. But an MP4 in the media manager is
one heavy file for every device, and a YouTube embed brings Google, its logo and other people's videos into your shop.

[VideoOptimizer](https://videooptimizer.eu/) takes your original, encodes it in several qualities and delivers it through
a CDN. This plugin brings it into Shopware: upload a video, pick it for a product or a Shopping Experience, done.

## Why not just an MP4 or YouTube?

| | MP4 in the media manager | YouTube embed | **VideoOptimizer** |
|---|---|---|---|
| Quality adapts to device and connection | No, one file for everyone | Yes | **Yes, 360p up to 4K** |
| Traffic | Comes from your shop or its storage | YouTube | **CDN, not your shop server** |
| Encoding, preview images | You do it by hand | Automatic | **Automatic, own preview image possible** |
| Cookies and tracking | None | Playback sends data to Google; visitor consent is usually required | **No cookies, no ad network** |
| Ads and suggested videos | None | Possible | **None** |
| Look | Your shop | YouTube logo and controls | **Your shop, your accent colour** |
| Subtitles | Not in Shopware's video element | Yes | **Yes** |
| Hosting | Your server | Google | **In the EU, by a German company** |

**Compared with an MP4:** a phone on mobile data gets a small version, a large screen a sharp one, and the player switches
while playing. Unless you choose autoplay, current browsers load the video itself only when a visitor presses play, and a campaign with many viewers does not
slow down your checkout.

**Compared with YouTube:** customers stay in your shop. No ad before your product, no competitor suggested after it, and no
consent overlay where the video should be. [More on the comparison](https://videooptimizer.eu/en/compare/youtube-alternative).

## Privacy: no cookies, made for the GDPR

- **No cookies.** Neither the plugin nor either of the two players sets one, so there is no video cookie to ask for.
- **Nothing stored in the browser** with the native player, which is the default. The hosted player keeps a few technical
  entries, no cookies; a video list without a detail page uses it.
- **No third parties in the player:** no advertising network, no external trackers. Videos come from
  `videooptimizer.eu` hosts only.
- **Hosted in the EU**, contract with ScaleCommerce GmbH in Berlin, data processing agreement (DPA/AVV) available.
- **Your API token stays on the server** and never reaches a browser.

What exactly is transmitted, and how to check it yourself: [Privacy and data protection](https://github.com/ScaleCommerce/videooptimizer-shopware/blob/main/docs/privacy.md).

## What you get

**Product videos in the image gallery.** Choose a video on the product and its position between the images. It plays in
place with sound, in the zoom view too, and pauses when the customer moves on. Variants and languages can have their own.

**Eight elements for Shopping Experiences.** Video, media split, background hero, spotlight, video grid, video list,
video detail and video with clickable chapters. Shown directly, behind a preview image or in a lightbox.

**Everything in the administration.** Upload by drag and drop or import from a URL, choose the preview image from
suggested frames, your media library or the exact frame in the player, add subtitles, tags and metadata.

**Light on your pages.** Player code loads only on pages with a video, the video itself only on play, autoplaying videos run only
while they are visible.

**Good for search engines.** Videos are described as schema.org `VideoObject`, so search engines know title, preview image
and duration.

**Accessible.** Keyboard operation, subtitles, a pause button for moving videos, and no autoplay for visitors who prefer
reduced motion.

<div align="center">

![Video gallery of a library in the Shopware administration](https://raw.githubusercontent.com/ScaleCommerce/videooptimizer-shopware/main/docs/screenshots/videos.jpg)

<sub>All videos of a library, right in the Shopware administration.</sub>

![Dialog of a video with player, preview images and tags](https://raw.githubusercontent.com/ScaleCommerce/videooptimizer-shopware/main/docs/screenshots/video-dialog.jpg)

<sub>Preview image, tags and metadata of a video.</sub>

![Shopping Experiences editor with VideoOptimizer elements](https://raw.githubusercontent.com/ScaleCommerce/videooptimizer-shopware/main/docs/screenshots/shopping-experiences.jpg)

<sub>The elements in the Shopping Experiences editor.</sub>

</div>

## Quick start

You need Shopware 6.6.1 or later (6.6 or 6.7), PHP 8.2 or later and a VideoOptimizer account
([free 30-day trial](https://videooptimizer.eu/en/integrations/shopware)).

1. **Install the plugin**
   ```bash
   composer require scalecommerce/videooptimizer-shopware
   bin/console plugin:refresh
   bin/console plugin:install --activate ScaleVideoOptimizer
   bin/console cache:clear
   ```
2. **Connect your account.** Create an API token (`vp_...`) in VideoOptimizer and save it under
   **Extensions → My extensions → VideoOptimizer → Configure**. It needs `library:view` to list videos and `video:create` to upload them; add the create, edit and delete
   permissions for what your team should do in Shopware.
3. **Upload a video** under **Content → VideoOptimizer**.
4. **Show it:** in the card "VideoOptimizer video" of a product, or with a block from the **Video** category in
   Shopping Experiences.

The administration and storefront files are included, no build step is needed. If the storefront lacks styles after the
installation, run `bin/console theme:compile`.

<details>
<summary>Installation without Composer</summary>

Place the plugin under `custom/plugins/ScaleVideoOptimizer`, then run the three `bin/console` commands above.

</details>

## Documentation

| Topic | Content |
|---|---|
| [Working with videos](https://github.com/ScaleCommerce/videooptimizer-shopware/blob/main/docs/usage.md) | Libraries, upload, Shopping Experiences, product video, search engines |
| [Configuration](https://github.com/ScaleCommerce/videooptimizer-shopware/blob/main/docs/configuration.md) | All settings, roles and permissions |
| [Privacy and data protection](https://github.com/ScaleCommerce/videooptimizer-shopware/blob/main/docs/privacy.md) | Cookies, storage, connections, data sent by the shop |
| [Operations](https://github.com/ScaleCommerce/videooptimizer-shopware/blob/main/docs/operations.md) | Webhooks, scheduled task, caching, several servers, proxies |
| [Theme integration](https://github.com/ScaleCommerce/videooptimizer-shopware/blob/main/docs/theming.md) | Pause button, styling, template overrides |
| [Troubleshooting](https://github.com/ScaleCommerce/videooptimizer-shopware/blob/main/docs/troubleshooting.md) | Symptoms, causes, fixes |
| [Development](https://github.com/ScaleCommerce/videooptimizer-shopware/blob/main/docs/development.md) | Tests and builds |

VideoOptimizer itself: [documentation](https://videooptimizer.eu/en/docs) · [API](https://api.videooptimizer.eu/)

## Update and uninstall

```bash
composer update scalecommerce/videooptimizer-shopware
bin/console plugin:update ScaleVideoOptimizer
bin/console assets:install
bin/console theme:compile
bin/console cache:clear
```

Read the "Upgrade" lines of the [CHANGELOG](CHANGELOG.md) first and hard-reload the administration afterwards
(`Cmd+Shift+R` / `Ctrl+Shift+R`).

`bin/console plugin:uninstall ScaleVideoOptimizer` removes the plugin and its configuration including the API token,
unless you keep the user data. Your videos stay in your VideoOptimizer account.

## Contributing

Issues and pull requests are welcome at
[github.com/ScaleCommerce/videooptimizer-shopware](https://github.com/ScaleCommerce/videooptimizer-shopware/issues).

## License

[MIT](LICENSE), © [ScaleCommerce GmbH](https://scale.sc/), the company behind VideoOptimizer. Ships
[hls.js](https://github.com/video-dev/hls.js) (Apache License 2.0), see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
