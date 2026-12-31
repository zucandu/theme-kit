<script setup>
import { computed, nextTick, onMounted, ref } from 'vue';
import { useHelpers } from '@/composables/useHelpers';
import { useSettingsStore } from '@/stores/settings';
import { themeGiftCardBoxes, useCheckoutGiftCards } from '@/composables/useCheckoutGiftCards';

/**
 * Gift cards on the checkout (GC-BAL-1): a code box, the applied cards with what each pays and what stays on it, and what is left to
 * pay. It draws nothing until the server says gift cards can be used on this checkout (`gift_cards.enabled` in the checkout/init answer)
 * or a card is already applied, so a store with the feature off is unchanged.
 *
 * `fallback` is set only by the store itself, when the theme's checkout form has no box of its own (utils/checkoutGiftCardsFallback.js):
 * it then stands down the moment a theme box exists. A theme that places this component, or builds its own on the composable, never sets it.
 *
 * Amounts arrive from the server as strings in the store's currency (gift cards exist for a store that charges in US dollars only, and
 * the server refuses any other); they are formatted in the store's currency and its decimals, never a hard-coded one. The code is typed
 * here, sent once, and cleared; it is never kept.
 */
const props = defineProps({
    fallback: { type: Boolean, default: false },
});

const { formatCurrency } = useHelpers();
const settingsStore = useSettingsStore();
const {
    code, loading, cards, error, holdMinutes, covered, amountDue, available, partialOnly, partialMethods, saleRestricted, saleNoMethod, applyCode, removeCard,
} = useCheckoutGiftCards({ fallback: props.fallback });

const codeInput = ref(null);
const submitGiftCard = async () => {
    const applied = await applyCode();
    if (!applied && error.value) {
        await nextTick();
        codeInput.value?.focus();
    }
};
// The store's own box waits a moment before it shows: a theme that draws the box itself mounts it right after checkout/init answers,
// and the store's box must not flash above the payment area first.
const settled = ref(!props.fallback);
onMounted(() => { if (props.fallback) setTimeout(() => { settled.value = true; }, 400); });

const visible = computed(() => available.value && settled.value && !(props.fallback && themeGiftCardBoxes.value > 0));
// T101.286: a gift card in the cart can be paid for only by the methods the server lists; this says so, with or without the card box.
const saleNotice = computed(() => saleRestricted.value && settled.value && !(props.fallback && themeGiftCardBoxes.value > 0));

const storeCurrency = computed(() => (settingsStore.currencies || []).find(c => c.code === zucConfig.default_currency));
const money = (value) => formatCurrency(Number(value), storeCurrency.value?.decimal_digits ?? 2, zucConfig.default_currency);
</script>

<template>
    <div v-if="visible" class="checkout-gift-cards text-gray-900 dark:text-gray-100" :class="{ 'mt-4': fallback }" data-testid="checkout-gift-cards">
        <label class="block text-sm font-medium mb-1 text-gray-700 dark:text-gray-300" for="checkout-gift-card-code">{{ $t('Gift card') }}</label>
        <form class="flex gap-2" @submit.prevent="submitGiftCard">
            <input
                id="checkout-gift-card-code"
                ref="codeInput"
                :aria-invalid="error ? 'true' : undefined"
                :aria-describedby="error ? 'checkout-gift-card-error' : undefined"
                v-model="code"
                type="text"
                inputmode="text"
                autocomplete="off"
                autocapitalize="characters"
                spellcheck="false"
                :placeholder="$t('Enter your gift card code')"
                class="flex-1 min-w-0 border border-gray-300 rounded px-3 py-2 text-sm bg-white text-gray-900 placeholder:text-gray-400 focus:outline-hidden focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 dark:bg-slate-700 dark:border-slate-600 dark:text-gray-100 dark:placeholder:text-gray-400 dark:focus:border-blue-400 transition-colors"
                :disabled="loading"
            />
            <button
                type="submit"
                class="px-4 py-2 text-sm font-medium rounded border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700 focus:outline-hidden focus:ring-2 focus:ring-blue-500/30 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
                :disabled="loading || !code.trim()"
            >
                {{ $t('Apply gift card') }}
            </button>
        </form>
        <p v-if="error" id="checkout-gift-card-error" class="mt-2 text-sm text-red-700 dark:text-red-400" role="alert" data-testid="checkout-gift-cards-error">{{ error }}</p>

        <ul v-if="cards.length" class="mt-3 space-y-2">
            <li v-for="card in cards" :key="card.handle" class="flex items-start justify-between gap-3 text-sm">
                <div class="min-w-0">
                    <div class="font-medium">{{ $t('Gift card ending') }} {{ card.suffix }}</div>
                    <div v-if="card.usable" class="text-gray-600 dark:text-gray-400">
                        {{ money(card.applied) }} {{ $t('applied') }} · {{ $t('balance after this order') }} {{ money(card.balance_after) }}
                    </div>
                    <div v-else class="text-red-700 dark:text-red-400">{{ card.problem }}</div>
                </div>
                <button
                    type="button"
                    class="shrink-0 text-sm underline cursor-pointer text-gray-700 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white disabled:opacity-50"
                    :disabled="loading"
                    @click="removeCard(card.handle)"
                >{{ $t('Remove') }}</button>
            </li>
        </ul>

        <p v-if="cards.length" class="mt-3 text-sm font-medium" data-testid="checkout-gift-cards-due">
            <template v-if="covered">{{ $t('Your gift cards pay for the whole order.') }}</template>
            <template v-else>{{ $t('Remaining to pay') }}: {{ money(amountDue) }}</template>
        </p>
        <!-- T101.287: only a card payment can pay the rest of a part-gift-card order; the page offers no other method, and says why. -->
        <p v-if="partialOnly && partialMethods.length" class="mt-1 text-xs text-gray-600 dark:text-gray-400" data-testid="checkout-gift-cards-card-only">
            {{ $t('The rest of your order can be paid by card only. Other payment methods cannot be combined with a gift card.') }}
        </p>
        <p v-else-if="partialOnly" class="mt-1 text-sm text-amber-800 dark:text-amber-300" role="alert" data-testid="checkout-gift-cards-no-method">
            {{ $t('This store cannot take a card payment for the rest of your order right now. Remove the gift card to pay another way.') }}
        </p>
        <p v-if="cards.length" class="mt-1 text-xs text-gray-500 dark:text-gray-400">
            <!-- T100.F39: minutes concatenated between parameterless keys; a `{minutes}` placeholder is filled only in a
                 key vue-i18n finds, and a new en.json key never reaches a live store, so shoppers read it literally. -->
            {{ $t('Your gift card balance is held for you for') }} {{ holdMinutes }} {{ $t('minutes once you place the order.') }}
        </p>
    </div>
    <!-- T101.286: a gift card in the cart is paid for by the methods the store offers for it, and by no other. Its own element, so a store whose
         checkout offers no gift-card box (a cart with a gift card cannot use gift-card balance) still tells the shopper why the list is short. -->
    <p v-if="saleNotice && saleNoMethod" class="mt-4 text-sm text-amber-800 dark:text-amber-300" role="alert" data-testid="checkout-gift-card-sale-no-method">
        {{ $t('A gift card cannot be bought on this store right now, because no payment method that can issue one is available. Please remove the gift card from your cart, or contact the store.') }}
    </p>
    <p v-else-if="saleNotice" class="mt-4 text-xs text-gray-600 dark:text-gray-400" data-testid="checkout-gift-card-sale-note">
        {{ $t('A gift card in your order can be paid for only with the payment methods shown here.') }}
    </p>
</template>
