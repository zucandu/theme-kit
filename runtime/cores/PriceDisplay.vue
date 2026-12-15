<script setup>
import { defineProps, computed } from 'vue';
import { useSettingsStore } from '@/stores/settings';
import { useHelpers, isFormattableCurrencyCode } from '@/composables/useHelpers';

const settingsStore = useSettingsStore();
const { formatCurrency } = useHelpers();

// Define props to accept `price` from the parent component
const props = defineProps({
    // A STORE-currency figure, as every store and getter holds it (T101.211), a number or a plain numeric string. It is converted to the
    // currency the visitor picked here, once; other text is printed as given. On a store with one currency the rate is 1 and nothing changes.
    price: {
        type: [Number, String],
        required: true
    },
    // The figure was already converted by its caller (`productStore.priceFormat()`): print it as it is.
    converted: {
        type: Boolean,
        default: false
    }
});

const priceReadOnly = computed(() => {
    const { decimal_digits, code } = settingsStore.selectedCurrencyObject ?? {};
    // A finite number, or a plain numeric string ("24.0000", "48": the API sends prices as decimal strings), is a store figure and is
    // converted. Anything else ("1,000.00", "$48.00", "") is already text: printed as given.
    const plain = typeof props.price === 'number' ? Number.isFinite(props.price) : /^-?\d+(\.\d+)?$/.test(String(props.price));
    const amount = props.converted || !plain ? props.price : +props.price * settingsStore.displayRate;
    if (!code || !isFormattableCurrencyCode(code)) return formatCurrency(amount, decimal_digits ?? 2);
    return formatCurrency(amount, decimal_digits, code);
});

</script>

<template>
    <div>{{ priceReadOnly }}</div>
</template>
