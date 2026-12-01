// hls.js is loaded on demand, once per page, when the first HLS source is attached. A single
// dynamic import keeps it in one shared chunk instead of a copy per storefront plugin.
let hlsPromise = null;
function loadHls() {
    hlsPromise ??= import('hls.js/dist/hls.light.mjs')
        .then((module) => module.default)
        .catch(() => {
            // A transient chunk error must not disable hls.js for the rest of the page.
            hlsPromise = null;
            return null;
        });
    return hlsPromise;
}

/**
 * Attaches a VideoOptimizer source to a <video>: hls.js (MSE), native HLS (Safari) or MP4.
 * A fatal hls.js error or a failing native source falls back to MP4 once; when nothing can play,
 * `onUnplayable` is called so the caller can show the poster and a short notice instead of a
 * black or empty player.
 *
 * Playback state is handed over, not guessed: `autoplay` or `shouldPlay()` (read when the source is
 * ready) start playback, and a video that was playing when hls.js or native HLS failed keeps
 * playing on the MP4 fallback.
 *
 * The hls.js instance is kept on the element (`video.__scvoHls`) so callers can destroy it
 * via destroyVideoSource() without tracking it themselves.
 */
// Playback the plugins start themselves (autoplay, play-while-visible, attaching a source, the
// initial mute) is marked, so the floating mini player can tell it from the visitor's: the events a
// marked action causes arrive within a moment; every other play/volumechange/seeking is the visitor's.
const EXPECTED_MS = 1500;

export function markExpectedPlayback(video) {
    video.__scvoExpectedUntil = Date.now() + EXPECTED_MS;
}

// Starts playback as the plugin's own action; a rejected play() (autoplay blocked) leaves nothing to
// expect, so the mark is cleared at once and a later visitor action is not mistaken for it.
function playMarked(video) {
    // The mini player clears this when the visitor takes over; the MP4 fallback after a failed HLS
    // source then continues as the plugin's own playback (see useMp4).
    video.__scvoOwnPlay = true;
    markExpectedPlayback(video);
    video.play().catch(() => {
        video.__scvoExpectedUntil = 0;
    });
}

/**
 * `data-vo-user-paused` on the <video>: paused by the visitor, e.g. through the theme's own control.
 * While it is there, nothing starts the video by itself (autoplay when the source is attached,
 * resuming when it scrolls back into view). A theme sets it when its control pauses (this also
 * covers a pause before the source is attached, when no pause event fires); the plugin sets it
 * when it sees a pause it did not cause and removes it when the video plays again.
 */
export const USER_PAUSED_ATTRIBUTE = 'data-vo-user-paused';

export function isUserPaused(video) {
    return video.hasAttribute?.(USER_PAUSED_ATTRIBUTE) === true;
}

export function isExpectedPlayback(video) {
    return Date.now() < (video.__scvoExpectedUntil ?? 0);
}

export async function attachVideoSource(
    video,
    { hls = null, mp4 = null },
    {
        autoplay = false,
        deferLoad = false,
        shouldPlay = () => false,
        onUnplayable = () => {},
    } = {}
) {
    // Autoplay is the first start only: a later source change (the MP4 fallback) must not restart a
    // video that the visitor or the theme's own control paused in the meantime.
    let autoplayPending = autoplay;
    const play = () => {
        const wanted = autoplayPending || shouldPlay();
        autoplayPending = false;
        if (wanted && !isUserPaused(video)) {
            playMarked(video);
        }
    };
    const failOnError = () =>
        video.addEventListener('error', () => onUnplayable(), { once: true });
    // `wasPlaying` is read before the failed source is torn down: switching the source pauses the
    // element, and nothing else would start it again.
    // `resumeAt` is the position of the failed source; the MP4 continues there instead of restarting.
    const useMp4 = (wasPlaying = false, resumeAt = 0) => {
        if (!mp4) {
            onUnplayable();
            return;
        }
        failOnError();
        if (!autoplayPending) {
            // The autoplay attribute (players built on click) would restart a paused video on the new
            // source; a video that was playing is resumed explicitly below.
            video.autoplay = false;
        }
        video.src = mp4;
        if (resumeAt > 0) {
            video.addEventListener(
                'loadedmetadata',
                () => {
                    video.currentTime = resumeAt;
                },
                { once: true }
            );
        }
        if (wasPlaying && !isUserPaused(video)) {
            // The same playback on another source: the plugin's own when the plugin started it.
            if (video.__scvoOwnPlay === true) {
                markExpectedPlayback(video);
            }
            video.play().catch(() => {});
        } else {
            play();
        }
    };

    // Set by destroyVideoSource(); the element may be torn down while hls.js is still loading.
    video.__scvoDestroyed = false;
    markExpectedPlayback(video);

    // hls.js needs Media Source Extensions. Without them (e.g. older iOS) it is not loaded at all,
    // and native HLS / MP4 are attached synchronously - still within the click that started
    // playback, which iOS requires for playback with sound.
    const mse = !!(window.ManagedMediaSource || window.MediaSource);
    if (hls && mse) {
        const Hls = await loadHls();
        if (video.__scvoDestroyed) {
            return;
        }
        if (Hls && Hls.isSupported()) {
            try {
                attachHlsJs(Hls, video, hls, mp4, deferLoad, play, useMp4);
            } catch {
                const wasPlaying = !video.paused;
                const resumeAt = video.currentTime || 0;
                destroyVideoSource(video);
                useMp4(wasPlaying, resumeAt);
            }
            return;
        }
    }

    if (hls && video.canPlayType('application/vnd.apple.mpegurl')) {
        video.addEventListener(
            'error',
            () => useMp4(!video.paused, video.currentTime || 0),
            {
                once: true,
            }
        );
        video.src = hls;
        play();
        return;
    }

    useMp4();
}

function attachHlsJs(Hls, video, hls, mp4, deferLoad, play, useMp4) {
    // hls.js ignores the video's preload hint and buffers right away; with deferLoad only the
    // playlists are fetched until playback starts. If the visitor already pressed play while hls.js
    // was loading, the "play" event is gone - attach and load right away then.
    // capLevelToPlayerSize keeps small tiles from pulling the 4K rendition.
    const playRequested = !video.paused;
    // The deferred path needs an MP4 as the idle source (see below); without one the media is attached
    // right away.
    const deferred = deferLoad && !playRequested && !!mp4;
    const player = new Hls({
        autoStartLoad: !deferred,
        capLevelToPlayerSize: true,
    });
    // Reachable for destroyVideoSource() before anything can emit an error.
    video.__scvoHls = player;
    if (deferred) {
        // The media stays detached until the visitor starts playback: an attached MediaSource without
        // data makes Chrome draw its loading spinner over the poster. A video without any source has
        // disabled native controls, so the MP4 is the idle source: preload=none keeps it from loading
        // anything, and the native play button works. A position set meanwhile (chapter click,
        // scrubbing) is kept by the browser as default start position.
        video.preload = 'none';
        video.src = mp4;
        video.addEventListener(
            'play',
            () => {
                if (video.__scvoHls !== player) {
                    return;
                }
                const at = Number(video.currentTime) || 0;
                // hls.js takes over; the MP4 stays only as the fallback of the failure path (useMp4()).
                video.removeAttribute('src');
                // Attaching the media interrupts the play() that got us here; resume it.
                player.on(Hls.Events.MEDIA_ATTACHED, () => {
                    if (
                        video.__scvoHls === player &&
                        video.paused &&
                        !isUserPaused(video)
                    ) {
                        video.play().catch(() => {});
                    }
                });
                if (at > 0) {
                    video.addEventListener(
                        'loadedmetadata',
                        () => {
                            if (Math.abs(video.currentTime - at) > 1) {
                                video.currentTime = at;
                            }
                        },
                        { once: true }
                    );
                }
                player.attachMedia(video);
                // Start loading at the requested position instead of the beginning.
                player.startLoad(at > 0 ? at : -1);
            },
            { once: true }
        );
    }
    player.on(Hls.Events.ERROR, (event, data) => {
        if (!data.fatal) {
            return;
        }
        const wasPlaying = !video.paused;
        const resumeAt = video.currentTime || 0;
        destroyVideoSource(video);
        useMp4(wasPlaying, resumeAt);
    });
    player.on(Hls.Events.MANIFEST_PARSED, () => {
        play();
        // Attaching the media interrupts a play() requested while hls.js was loading; resume it.
        if (playRequested && video.paused && !isUserPaused(video)) {
            video.play().catch(() => {});
        }
    });
    player.loadSource(hls);
    if (!deferred) {
        player.attachMedia(video);
    }
}

/**
 * Calls onChange(true|false) when the element enters or leaves the viewport (25 % visible).
 * Returns a function that stops observing. Without IntersectionObserver the element counts as
 * visible.
 */
export function observeVisibility(element, onChange) {
    if (typeof window.IntersectionObserver !== 'function') {
        onChange(true);
        return () => {};
    }
    const observer = new window.IntersectionObserver(
        (entries) => entries.forEach((entry) => onChange(entry.isIntersecting)),
        { threshold: 0.25 }
    );
    observer.observe(element);
    return () => observer.disconnect();
}

/**
 * Plays a muted, autoplaying video only while it is visible and pauses it when it scrolls out
 * of view. Once the visitor pauses it themselves (any pause the plugin did not cause, also through
 * the theme's own control), it is marked with `data-vo-user-paused` and not resumed automatically
 * until it plays again; a theme can set the attribute itself. `keepPlaying`
 * tells that the visitor took over, so leaving the view no longer pauses it.
 * Returns a function that stops observing.
 */
export function autoplayWhileVisible(
    video,
    observed = video,
    { keepPlaying = () => false } = {}
) {
    let pausedForViewport = false;
    let pausedByUser = false;
    const onPause = () => {
        if (pausedForViewport) {
            pausedForViewport = false;
            return;
        }
        if (!video.ended) {
            pausedByUser = true;
            video.setAttribute?.(USER_PAUSED_ATTRIBUTE, '');
        }
    };
    const onPlay = () => {
        pausedByUser = false;
        video.removeAttribute?.(USER_PAUSED_ATTRIBUTE);
    };
    video.addEventListener('pause', onPause);
    video.addEventListener('play', onPlay);
    const stop = observeVisibility(observed, (visible) => {
        // A finished non-looping video is not restarted when it scrolls back into view.
        if (
            visible &&
            video.paused &&
            !pausedByUser &&
            !isUserPaused(video) &&
            !video.ended
        ) {
            playMarked(video);
        } else if (!visible && !video.paused && !keepPlaying()) {
            // keepPlaying: the visitor took over (mini player), so scrolling away must not pause it.
            pausedForViewport = true;
            video.pause();
        }
    });
    return () => {
        stop();
        video.removeEventListener('pause', onPause);
        video.removeEventListener('play', onPlay);
    };
}

/**
 * True when nothing may start playing by itself: the visitor asked for reduced motion or turned on
 * the browser's data saver.
 */
export function motionReduced() {
    const reduce = window.matchMedia?.(
        '(prefers-reduced-motion: reduce)'
    )?.matches;

    return !!reduce || window.navigator.connection?.saveData === true;
}

/**
 * True when the pause/play button is switched off for `el`: `data-vo-no-toggle` on the element or
 * on any ancestor (set by a theme, or on the video's markup when the plugin config switches the
 * button off). The theme then provides its own way to pause the video.
 */
export function playbackToggleDisabled(el) {
    return !!el?.closest?.('[data-vo-no-toggle]');
}

/**
 * True when a native player autoplays while its native controls are off: it needs its own
 * pause/play button (WCAG 2.2.2), also when the theme makes the player non-interactive, unless
 * the button is switched off (see playbackToggleDisabled()).
 */
export function needsPlaybackToggle(video, options = {}) {
    return (
        !video.controls &&
        resolvePlayback(options).autoplay &&
        !playbackToggleDisabled(video)
    );
}

/**
 * The pause/play button of a player without native controls (same look as the background hero's).
 * Hidden until a player binds it.
 */
export function createPlaybackToggle(labels = {}) {
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'scalecommerce-vo-video__toggle';
    toggle.hidden = true;
    toggle.setAttribute('aria-label', labels.pauseLabel || 'Pause video');
    const icon = document.createElement('span');
    icon.className = 'scalecommerce-vo-video__toggle-icon';
    icon.setAttribute('aria-hidden', 'true');
    toggle.appendChild(icon);

    return toggle;
}

/**
 * Makes `toggle` pause and resume `video` and keeps its label (and the `is-paused` class) in step
 * with the video's state. The click is the visitor's own action: it is deliberately not marked as
 * expected playback, so the mini player counts it as started by the visitor.
 * Returns a function that unbinds it.
 */
export function bindPlaybackToggle(video, toggle, labels = {}) {
    const pauseLabel = labels.pauseLabel || 'Pause video';
    const playLabel = labels.playLabel || 'Play video';
    const sync = () => {
        const label = video.paused ? playLabel : pauseLabel;
        toggle.setAttribute('aria-label', label);
        toggle.setAttribute('title', label);
        toggle.classList.toggle('is-paused', video.paused);
    };
    const onClick = () => {
        if (video.paused) {
            video.play().catch(() => {});
        } else {
            video.pause();
        }
    };
    toggle.addEventListener('click', onClick);
    video.addEventListener('play', sync);
    video.addEventListener('pause', sync);
    sync();
    toggle.hidden = false;

    return () => {
        toggle.removeEventListener('click', onClick);
        video.removeEventListener('play', sync);
        video.removeEventListener('pause', sync);
    };
}

export function destroyVideoSource(video) {
    video.__scvoDestroyed = true;
    if (video.__scvoHls) {
        video.__scvoHls.destroy();
        video.__scvoHls = null;
    }
}

/**
 * Marks a player wrapper as unavailable: the poster stays visible, controls are removed and a
 * short notice is shown as text in a live region (`role="status"`), so assistive technology
 * announces it. The region is inserted empty and filled right after, which is what makes screen
 * readers announce a region that did not exist before.
 */
export function markUnavailable(wrapper, video, label) {
    video.controls = false;
    video.removeAttribute('src');
    wrapper.classList.add('scalecommerce-vo-video--unavailable');
    const text = label || 'Video unavailable';
    wrapper.setAttribute('data-vo-unavailable', text);
    let notice = wrapper.querySelector('.scalecommerce-vo-video__notice');
    if (!notice) {
        notice = document.createElement('div');
        notice.className = 'scalecommerce-vo-video__notice';
        notice.setAttribute('role', 'status');
        wrapper.appendChild(notice);
    }
    window.setTimeout(() => {
        notice.textContent = text;
    }, 50);
}

/**
 * Playback settings of a native player: the element's own options combined with the `theme` of the
 * video (GET /embed). The theme can only add behaviour the editor did not set (autoplay, muted start,
 * loop); its `controls: false` (background style) applies only when the video autoplays, otherwise the
 * controls stay so visitors can start and pause. The element's explicit choices are never overridden.
 * Keys the browser's native controls cannot honour (control bar colour, volume, time display,
 * quality menu) are ignored.
 */
export function resolvePlayback(options = {}) {
    const theme =
        options.theme && !Array.isArray(options.theme) ? options.theme : {};
    const autoplay = !!options.autoplay || theme.autoplay === true;
    return {
        controls:
            options.controls !== false &&
            !(theme.controls === false && autoplay),
        autoplay,
        // Browsers block autoplay with sound, so an autoplaying video starts muted.
        muted: !!options.muted || theme.mutedStart === true || autoplay,
        loop: !!options.loop || theme.loopButton === true,
        // Capped at "metadata": video is downloaded only on play (the theme default is "auto").
        preload: theme.preload === 'none' ? 'none' : 'metadata',
    };
}

/**
 * Applies the theme to a <video> as far as native controls allow: hides the fullscreen button and
 * the playback-rate menu (Chromium `controlsList`), disables Picture-in-Picture, and makes a
 * non-interactive (`interactive: false`, direct players only) player ignore the pointer.
 */
export function applyPlayerTheme(video, wrapper, options = {}, direct = true) {
    const theme =
        options.theme && !Array.isArray(options.theme) ? options.theme : {};
    const list = [];
    if (theme.fullscreenButton === false) {
        list.push('nofullscreen');
    }
    if (theme.playbackSpeed === false) {
        list.push('noplaybackrate');
    }
    if (list.length) {
        video.setAttribute('controlslist', list.join(' '));
    }
    if (theme.pictureInPicture === false) {
        video.disablePictureInPicture = true;
        video.setAttribute('disablepictureinpicture', '');
    }
    // `interactive: false` is for the player placed in the page, not after a click on a facade.
    if (direct && theme.interactive === false && wrapper) {
        wrapper.classList.add('scalecommerce-vo-video--static');
    }
}

/**
 * Adds the subtitle tracks of a video as <track> children. The CDN allows any origin, so the
 * <video> gets crossorigin="anonymous" (needed to load the files from another origin).
 */
export function addTracks(video, tracks = []) {
    if (!Array.isArray(tracks) || !tracks.length) {
        return;
    }
    video.setAttribute('crossorigin', 'anonymous');
    tracks.forEach((track) => {
        const element = document.createElement('track');
        element.kind = track.kind === 'captions' ? 'captions' : 'subtitles';
        element.srclang = track.srclang;
        element.label = track.label || track.srclang;
        element.src = track.src;
        if (track.default) {
            element.default = true;
        }
        video.appendChild(element);
    });
}
