[← README](../README.md)

# Theme integration

## Pause/play button

Videos that move by themselves get a visible, keyboard-reachable pause/play button (WCAG 2.2.2 Pause, Stop,
Hide): the background hero and native players that autoplay without controls (also when opened from a poster or
in the lightbox). Themes that bring their own control can leave it out:

- **For the whole shop:** switch off **Pause/play button for moving videos** (`playbackToggle`) in the plugin
  configuration. The plugin then renders `data-vo-no-toggle` on its videos. Like all plugin settings it is global;
  values saved for a single sales channel are ignored.
- **For a single video or a part of the page:** add the HTML attribute `data-vo-no-toggle` to the `<video>`, to
  the surface element (`.scalecommerce-vo-surface` / `[data-scalecommerce-vo-block]`) or to any ancestor (a CMS
  section, a block wrapper, even `<body>`), e.g. in a theme template override. The attribute works by presence,
  its value is ignored, and it applies regardless of the plugin setting.

Players built on click (poster/facade, lightbox, product gallery) cannot be reached by a theme control before the
click, so without the button they keep the browser's native controls, even if the video's theme switches them
off. Players rendered directly in the page and the background hero are otherwise unchanged: autoplay, muted
start, visibility and `prefers-reduced-motion` behave as before.

**Pause from the theme's control.** When your control pauses a video, set `data-vo-user-paused` on the `<video>`
(by presence) and remove it when the visitor starts the video again. While it is there, the plugin starts nothing
by itself: no autoplay when the source is attached, no resume when the video scrolls back into view. This also
covers a pause before the source is attached, when no `pause` event fires. The plugin sets the attribute itself
when it notices a pause it did not cause, and removes it when the video plays again.

> [!IMPORTANT]
> Without the button, your theme must provide another way to pause moving content that plays longer than five
> seconds (WCAG 2.2.2). Videos that do not start by themselves (`prefers-reduced-motion`, the data saver, or
> autoplay blocked by the browser, e.g. iOS Low Power Mode or Safari's autoplay policy) stay on their poster; the
> button is otherwise the way to start them, so your control should offer play as well.

## Styling

The player surfaces read CSS custom properties: `--vo-accent` (accent colour, from the video's player theme) and
`--scvo-aspect` (aspect ratio). Element classes start with `scalecommerce-vo-`.

Themes that override `storefront/utilities/video.html.twig` must keep the block `video_utility` of the plugin, otherwise
the product video is missing in the image gallery and its zoom modal.
