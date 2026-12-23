// A theme can replace an installed page. Its files alone cannot install a plugin.
export function installedAccountPages(stubs, overrides) {
    const basename = path => path.replaceAll('\\', '/').split('/').pop();
    const pages = new Map(Object.entries(overrides).map(([path, load]) => [basename(path), load]));
    return Object.fromEntries(Object.entries(stubs).map(([path, load]) => [path, pages.get(basename(path)) ?? load]));
}

// The account shell retains the existing requiresAuth guard for both entry paths.
export function accountEntry(overview, subscriptions) {
    const children = [];
    if (overview) children.push({ path: '', name: 'account_overview', component: overview });
    if (subscriptions) children.push({ path: 'subscriptions', name: 'account_subscriptions', component: subscriptions });
    return { parent: overview ? {} : { redirect: { name: 'account_order_list' } }, children };
}
