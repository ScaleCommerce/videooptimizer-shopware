import type { VoPlayback } from './api';

/** The part of hls.js the preview player uses. */
export interface PlayerHls {
    on(
        event: string,
        listener: (event: unknown, data: { fatal?: boolean }) => void
    ): void;
    loadSource(url: string): void;
    attachMedia(media: HTMLMediaElement): void;
    destroy(): void;
}

export interface HlsConstructor {
    new (): PlayerHls;
    isSupported(): boolean;
    Events: { ERROR: string };
}

export interface AttachOptions {
    /** Loads hls.js on demand, so it is only fetched when a video is opened. */
    loadHls(): Promise<HlsConstructor>;
    /** True once the dialog is gone; nothing is attached after that. */
    isStale(): boolean;
    /** Nothing can be played: the poster stays with a notice. */
    onFail(): void;
}

/** Tears down what `attachPlayer` set up; safe to call more than once. */
export type DetachPlayer = () => void;

/**
 * Attaches the sources to `media` in the storefront player's order, as the administration's
 * video detail does: hls.js (MSE), native HLS (Safari), then MP4. hls.js failing to load, a
 * fatal hls.js error and an error of the native HLS source fall back to the next; when nothing
 * is left, `onFail` is called.
 */
export async function attachPlayer(
    media: HTMLMediaElement,
    { hls, mp4 }: VoPlayback,
    { loadHls, isStale, onFail }: AttachOptions
): Promise<DetachPlayer> {
    let player: PlayerHls | null = null;
    const detach = () => {
        player?.destroy();
        player = null;
    };
    const fail = () => {
        detach();
        onFail();
    };
    const useMp4 = () => {
        if (!mp4) {
            fail();
            return;
        }
        media.addEventListener('error', fail, { once: true });
        media.src = mp4;
    };

    if (hls) {
        // A failed load (network, a chunk replaced by a deploy) leaves native HLS and MP4.
        const Hls = await loadHls().catch((error: unknown) => {
            console.warn('[VideoOptimizer] could not load hls.js', error);
            return null;
        });
        if (isStale()) {
            return detach;
        }
        if (Hls?.isSupported()) {
            const instance = new Hls();
            player = instance;
            instance.on(Hls.Events.ERROR, (_event, data) => {
                if (data.fatal) {
                    detach();
                    useMp4();
                }
            });
            instance.loadSource(hls);
            instance.attachMedia(media);
            return detach;
        }
        if (media.canPlayType('application/vnd.apple.mpegurl')) {
            media.addEventListener('error', useMp4, { once: true });
            media.src = hls;
            return detach;
        }
    }
    useMp4();
    return detach;
}
