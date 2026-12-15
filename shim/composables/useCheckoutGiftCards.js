import { computed, ref } from 'vue';

// How many theme-drawn gift card boxes are mounted; the store's own fallback box stands down while one is.
export const themeGiftCardBoxes = ref(0);

// Gift cards at checkout. The box is offered so it can be laid out, but no code is ever accepted offline.
export function useCheckoutGiftCards() {
    const code = ref(''), loading = ref(false), error = ref('');
    async function applyCode() {
        if (!code.value.trim()) return false;
        error.value = 'Gift cards cannot be applied in the offline kit.';
        return false;
    }
    return {
        code, loading, error, applyCode, removeCard: async () => {},
        quote: ref(null), cards: ref([]), holdMinutes: ref(15), covered: ref(false), giftTotal: ref('0.00'), amountDue: ref(null),
        available: ref(true), partialOnly: ref(false), partialMethods: ref([]), saleRestricted: ref(false), saleNoMethod: ref(false),
        standingDown: computed(() => false),
    };
}
