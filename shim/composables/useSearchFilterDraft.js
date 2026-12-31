import { computed, ref, watch } from 'vue';

// A draft never updates the shared listing or route. Only Apply commits it.
export function useSearchFilterDraft(open, applied, listing, route, locale) {
    const draft = ref([]);
    const count = ref(null);
    const pending = ref(false);
    const changed = computed(() => draft.value.join('|') !== applied.value.join('|'));

    function begin() {
        draft.value = [...applied.value];
        open.value = true;
    }

    function apply() {
        open.value = false;
        if (changed.value) applied.value = [...draft.value];
    }

    watch([open, draft], ([visible, values], _, cleanup) => {
        pending.value = false;
        count.value = null;
        if (!visible) return;
        if (!changed.value) {
            count.value = listing.paginationInfo.total ?? null;
            return;
        }
        if (!listing.supportsFilterPreview) return;
        pending.value = true;
        const controller = new AbortController();
        const timer = setTimeout(async () => {
            try {
                const {keyword, view, search_span, ...params} = route.query;
                const result = await listing.previewSearchCount(keyword, {
                    ...params, group: 'store', flt: values.join('|'), lang: locale.value,
                }, controller.signal);
                if (!controller.signal.aborted) count.value = result;
            } catch {
                // A failed preview leaves Apply usable. Never report an inferred zero.
            } finally {
                if (!controller.signal.aborted) pending.value = false;
            }
        }, 250);
        cleanup(() => {
            clearTimeout(timer);
            controller.abort();
        });
    }, {flush: 'sync'});

    return {draft, changed, count, pending, begin, apply};
}
