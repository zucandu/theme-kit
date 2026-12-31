/**
 * Listing store — category, manufacturer and search result pages.
 *
 * One captured page of results, handed over as-is. The slug and query params are
 * accepted and ignored: filtering and sorting are the platform's query work, and
 * a page of results is all a grid needs to be laid out.
 *
 * So: change a filter, tick a facet, jump to page 3 — the same products come
 * back. The controls are yours to style; what they select is not simulated.
 *
 * "Load more" on the search page is a store option (`search_navigation`), off
 * unless the merchant picks it. Set `"search_navigation": "more"` under
 * `zucConfig` in theme-kit.config.json to lay the button out; it stops after five
 * pages, as on a store, and no rows are added.
 */
import { defineStore } from 'pinia';
import category from '../../../fixtures/category-listing.json';
import search from '../../../fixtures/search-result.json';

const pageOf = (fixture) => ({
    products: fixture.paginator.data,
    paginationLinks: fixture.paginator.links,
    paginationInfo: { from: fixture.paginator.from, to: fixture.paginator.to, total: fixture.paginator.total },
    filters: fixture.filters,
    object: fixture.object ?? {},
    ancestors: fixture.ancestors ?? [],
    subcategories: fixture.subcategories ?? [],
    searchWindow: null,
    supportsFilterPreview: false,
});

const MAX_SPAN = 5;

const searchWindowFor = ({ page = 1, search_span: span = 1 } = {}) => (
    window.zucConfig?.search_navigation === 'more'
        ? { span: +span, next: +span < MAX_SPAN ? +page + 1 : null }
        : null
);

export const useListingStore = defineStore('listing', {
    state: () => pageOf(category),

    actions: {
        async fetchProductsByCategory() { Object.assign(this, pageOf(category)); },
        async fetchProductsByManufacturer() { Object.assign(this, pageOf(category)); },
        async fetchProductsByKeyword(keyword, params) {
            Object.assign(this, pageOf(search), { searchWindow: searchWindowFor(params), supportsFilterPreview: true });
        },
        // The count beside the mobile filter's Apply button. Filtering is not simulated, so it is the page's own total.
        async previewSearchCount() { return search.paginator.total; },
    },
});
