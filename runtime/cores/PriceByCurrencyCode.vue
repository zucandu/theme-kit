<script setup>
import { defineProps } from 'vue';
import { useSettingsStore } from '@/stores/settings';

const settingsStore = useSettingsStore();

// Define props to accept `price` and `currency` from the parent component
const props = defineProps({
    price: {
        type: [Number, String],
        required: true
    },
    currencyCode: {
        type: String,
        required: true
    }
});

const currency = settingsStore.findCurrencyByCode(props.currencyCode);
// review (T101.681): a currency with no row still has its own minor units (JPY 0, KWD 3); the browser knows them. An unknown or malformed code gets 2.
function codeDigits(code) {
    try {
        return new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits;
    } catch {
        return 2;
    }
}
const fallbackDigits = currency ? 2 : codeDigits(props.currencyCode);
function moneyFormat(price, decimal) {
    return Math.abs(+price).toFixed(decimal).toString().replace(/(\d)(?=(\d{3})+(?!\d))/g, '$1,');
}
// T101.283: a negative amount reads "-$50.00" / "-50.00€", the sign before the whole figure (not between symbol and digits).
// A figure that prints as zero ("-0.004" at two places) carries no sign.
function signOf(price, decimal) {
    return +price < 0 && /[1-9]/.test(moneyFormat(price, decimal)) ? '-' : '';
}
</script>

<template>
    <span class="display-price-with-currency">
        <template v-if="currency">
            <span v-if="currency.position === 'l'">
                {{ signOf(price, currency.decimal_digits) }}{{ currency.symbol }}{{ moneyFormat(price, currency.decimal_digits) }}
            </span>
            <span v-else>
                {{ signOf(price, currency.decimal_digits) }}{{ moneyFormat(price, currency.decimal_digits) }}{{ currency.symbol }}
            </span>
        </template>
        <!-- T101.681: a currency this storefront has no row for (a contract made in a currency since removed) still prints its amount and code, never a row of underscores. -->
        <span v-else>{{ signOf(price, fallbackDigits) }}{{ moneyFormat(price, fallbackDigits) }} {{ currencyCode }}</span>
    </span>
</template>