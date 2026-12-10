// hls.js ships types for its full build only; the light build has the same API minus features
// the preview player does not use.
declare module 'hls.js/dist/hls.light.mjs' {
    export { default } from 'hls.js';
}
