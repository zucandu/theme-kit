export function searchTarget(keyword) {
    return { name: 'search', query: { keyword: keyword.trim() } };
}

export function languageSwitchPath(route) {
    const path = route.path.replace(/^\/|\/$/g, '');
    return route.name === 'search' ? path + route.fullPath.slice(route.path.length) : path;
}

function enabledLanguages(active, fallback, configured) {
    if (typeof configured === 'string') {
        try { configured = JSON.parse(configured); } catch { configured = []; }
    }
    return [fallback, ...(Array.isArray(configured) ? configured : [active])];
}

export function productTranslation(product, locale, fallback, configured) {
    const rows = product?.translations || [];
    const enabled = enabledLanguages(locale, fallback, configured);
    const routable = rows.filter(item => enabled.includes(item.locale));
    const row = routable.find(item => item.locale === locale)
        || routable.find(item => item.locale === fallback)
        || routable[0];
    if (!row) return rows[0] ? { ...rows[0], slug: undefined } : {};
    const slug = row.slug || routable.find(item => item.locale === fallback && item.slug)?.slug
        || routable.find(item => item.slug)?.slug;
    return { ...row, slug };
}

export function slugLanguage(product, translation, configured, fallback) {
    if (!translation.slug) return undefined;
    const enabled = enabledLanguages(translation.locale, fallback, configured);
    const owners = product.translations.filter(row => row.slug === translation.slug
        && (configured === undefined || enabled.includes(row.locale)));
    return owners.find(row => row.locale === translation.locale)?.locale || owners[0]?.locale;
}

// A router scoped to /fr cannot render a default-language URL on refresh.
export function fallbackHref(to, owner, active, fallback) {
    if (!owner || owner === active || typeof to !== 'string' || !/^\/(product|category)\//.test(to)) return null;
    if (!/^[a-z0-9_-]+$/i.test(owner)) return null;
    return (owner === fallback ? '' : '/' + owner) + to;
}

// Vue Router already decoded each value. Preserve every repeated filter and
// never send a draft-preview flag or an internal renderer switch from the URL.
export function searchPageQuery(query, resetWindow = false) {
    const next = { ...query };
    const raw = Array.isArray(query.flt) ? query.flt : [query.flt];
    const tokens = raw.flatMap(value => typeof value === 'string' ? value.split('|') : [])
        .map(value => value.trim()).filter(Boolean);
    if (tokens.length) next.flt = [...new Set(tokens)].join('|');
    else delete next.flt;
    if (resetWindow || typeof next.search_span !== 'string' || !/^[2-5]$/.test(next.search_span)) delete next.search_span;
    delete next.filter_preview;
    delete next.exact_block;
    return next;
}

// Layout belongs to the addressable page, never to the catalog request.
export function searchViewQuery(query, list) {
    const next = searchPageQuery(query);
    if (list) next.view = 'list';
    else delete next.view;
    return next;
}

export function searchRequestKey(route) {
    return JSON.stringify([route.path, searchViewQuery(route.query, false)]);
}

export function searchLayoutOnly(to, from) {
    return to?.name === 'search' && from?.name === 'search' && to.hash === from.hash
        && (to.query.view === 'list') !== (from.query.view === 'list')
        && searchRequestKey(to) === searchRequestKey(from);
}

// Expanding or returning to a shorter window keeps the same search and the shopper's header draft.
export function searchWindowStep(to, from) {
    if (to?.name !== 'search' || from?.name !== 'search' || to.path !== from.path) return false;
    // Loading more drops the original anchor so the router can preserve scroll.
    const split = route => {
        const {page = '1', search_span = '1', ...filters} = searchPageQuery(route.query);
        if (typeof page !== 'string' || !/^[1-9][0-9]{0,9}$/.test(page)) return null;
        return {page:Number(page), span:Number(search_span), filters:JSON.stringify(filters)};
    };
    const a = split(from);
    const b = split(to);
    return !!a && !!b && a.filters === b.filters && a.page >= a.span && b.page >= b.span
        && !(a.span > b.span ? from.hash : to.hash)
        && Math.abs(a.span - b.span) === 1 && a.page - a.span === b.page - b.span;
}

// The server owns the next page and the maximum window. Normal links always reach one page.
export function moreSearchResults(route, windowInfo) {
    const next = windowInfo?.next;
    const span = windowInfo?.span;
    if (!Number.isSafeInteger(next) || next < 2 || !Number.isInteger(span) || span < 1 || span >= 5) return null;
    return {
        path: route.path, state: {keepScroll:true},
        query: {...searchPageQuery(route.query), page:String(next), search_span:String(span + 1)},
    };
}
