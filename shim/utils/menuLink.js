/** An address typed in full: another site, or a mail or phone link. */
const FULL_ADDRESS = /^(?:(?:https?:)?\/\/|mailto:|tel:)/i;

/**
 * Where a menu entry goes: `{ href }` for an address typed in full, `{ path }` for a page of the store, null when it goes nowhere
 * (a "Read only" entry, a content block).
 *
 * @param {Object} item - A menu item, or an element of its blocks (only these have a `block_type`).
 * @param {string|undefined} url - The entry's own address in the shopper's language.
 * @param {string} path - The same as a path of the store, from `parseMenuLink()`.
 */
export function menuLinkTarget(item, url, path) {
    if (!item || item.link === 'readonly' || (item.block_type && item.block_type !== 'link')) return null;

    const address = String(url ?? '').trim();

    return FULL_ADDRESS.test(address) ? { href: address } : { path };
}
