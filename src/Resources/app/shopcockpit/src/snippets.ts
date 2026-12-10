/**
 * Turns the administration's snippet files into ShopCockpit messages.
 *
 * The texts are maintained once, in `administration/src/module/scalecommerce-vo/snippet/`.
 * Reading them from there keeps both surfaces worded alike.
 */

export type SnippetTree = { [key: string]: string | SnippetTree };

/** `{ a: { b: 'x' } }` to `{ 'a.b': 'x' }`, the flat form ShopCockpit's catalogue takes. */
export function flattenSnippets(
    tree: SnippetTree,
    prefix = ''
): Record<string, string> {
    const flat: Record<string, string> = {};

    for (const [key, value] of Object.entries(tree)) {
        const path = prefix ? `${prefix}.${key}` : key;
        if (typeof value === 'string') {
            flat[path] = value;
        } else {
            Object.assign(flat, flattenSnippets(value, path));
        }
    }

    return flat;
}

/**
 * Fills `{name}` placeholders the way the administration's `$t(key, params)` does; ShopCockpit's
 * `ctx.i18n.t` leaves them as they are. A placeholder without a value stays visible.
 */
export function fill(
    text: string,
    params: Record<string, string | number>
): string {
    return text.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
        Object.hasOwn(params, name) ? String(params[name]) : placeholder
    );
}
