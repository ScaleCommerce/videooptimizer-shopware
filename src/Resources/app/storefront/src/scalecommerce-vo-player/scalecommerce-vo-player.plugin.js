import {
    attachVideoSource,
    autoplayWhileVisible,
    destroyVideoSource,
    markUnavailable,
    markExpectedPlayback,
    motionReduced,
    resolvePlayback,
    applyPlayerTheme,
    bindPlaybackToggle,
    needsPlaybackToggle,
} from '../helper/attach-video-source';

export default class ScalecommerceVoPlayer extends window.PluginBaseClass {
    static options = {
        hls: null,
        mp4: null,
        webm: null,
        poster: null,
        controls: true,
        autoplay: false,
        muted: false,
        loop: false,
        unavailableLabel: null,
        pauseLabel: null,
        playLabel: null,
        theme: null,
    };

    init() {
        this.video = this.el.querySelector('.scalecommerce-vo-video__player');
        if (!this.video) {
            return;
        }

        this._applyOptions();
        this._attachSource();
    }

    _applyOptions() {
        const playback = resolvePlayback(this.options);
        this._autoplay = playback.autoplay;
        this.video.controls = playback.controls;
        // Autoplay is driven by visibility (see _attachSource), not by the attribute, so players
        // below the fold don't start loading and playing at page load.
        this.video.autoplay = false;
        this.video.preload = playback.preload;
        this.video.loop = playback.loop;
        // Browsers block autoplay with sound, so a video set to autoplay must start muted
        // (mirrors the hosted VideoOptimizer embed). An explicit "muted" option still applies.
        markExpectedPlayback(this.video);
        this.video.muted = playback.muted;
        applyPlayerTheme(this.video, this.el, this.options);
        if (this.options.poster) {
            this.video.poster = this.options.poster;
        }
    }

    _attachSource() {
        const { hls, mp4, webm, unavailableLabel } = this.options;
        const autoplay = this._autoplay;
        // hls.js loads on demand, so autoplay starts only once the source is attached.
        const attached = attachVideoSource(
            this.video,
            { hls, mp4: mp4 || webm },
            {
                deferLoad: true,
                onUnplayable: () => {
                    markUnavailable(this.el, this.video, unavailableLabel);
                    if (this.toggle) {
                        this.toggle.hidden = true;
                    }
                },
            }
        );
        this._setupToggle(attached);
        // Other plugins (chapters) wait for the source before they seek.
        this.el.__scvoReady = attached;
        // Reduced motion / data saver: no autoplay, the poster and the controls stay.
        if (autoplay && !motionReduced()) {
            attached.then(() => {
                if (!this._destroyed) {
                    this._stopAutoplay = autoplayWhileVisible(
                        this.video,
                        this.el,
                        {
                            // The mini player takes over once the visitor interacted with the video.
                            keepPlaying: () =>
                                this.el.closest('[data-scalecommerce-vo-mini]')
                                    ?.__scvoMiniStarted === true,
                        }
                    );
                }
            });
        }
    }

    // An autoplaying player without native controls gets a visible, keyboard-reachable pause/play
    // button (WCAG 2.2.2); it shows up once the source is attached, also with reduced motion, where
    // nothing starts on its own and the button is the only way to play.
    _setupToggle(attached) {
        this.toggle = this.el.querySelector('.scalecommerce-vo-video__toggle');
        if (!this.toggle || !needsPlaybackToggle(this.video, this.options)) {
            return;
        }
        attached.then(() => {
            if (
                !this._destroyed &&
                !this.el.classList.contains(
                    'scalecommerce-vo-video--unavailable'
                )
            ) {
                this._unbindToggle = bindPlaybackToggle(
                    this.video,
                    this.toggle,
                    this.options
                );
            }
        });
    }

    destroy() {
        this._destroyed = true;
        this._unbindToggle?.();
        if (this._stopAutoplay) {
            this._stopAutoplay();
        }
        if (this.video) {
            destroyVideoSource(this.video);
        }
    }
}
