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
