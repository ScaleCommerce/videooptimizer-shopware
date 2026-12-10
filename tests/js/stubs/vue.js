// Stand-in for the few Vue APIs the ShopCockpit composables use, so their logic runs without a
// component. Refs are plain holders (no reactivity); `unmount()` runs the registered hooks.
const unmountHooks = [];

export const ref = (value) => ({ value });

export const computed = (getter) => ({
    get value() {
        return getter();
    },
});

// Without reactivity nothing ever changes, so a watcher never fires; what it starts is tested on
// its own (e.g. `attachPlayer`).
export const watch = () => () => {};

export const onBeforeUnmount = (hook) => {
    unmountHooks.push(hook);
};

export function unmount() {
    unmountHooks.splice(0).forEach((hook) => hook());
}
