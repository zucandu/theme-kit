<script setup>
import { computed } from 'vue';
import PriceByCurrencyCode from './PriceByCurrencyCode.vue';

// The "Refunded" and "Net paid" rows of an order's totals block (T101.231). The figures are the server's `order.refund_summary`
// (`refunded`, `net`): the same sum the admin's "Total refunded" shows, with no-money refunds left out. Nothing is computed here, so a
// theme that renders these rows cannot disagree with the admin. Renders nothing when no money went back.
const props = defineProps({
    order: {
        type: Object,
        required: true
    },
    // Layout and colour belong to the page that includes the rows; the defaults suit a plain totals list.
    rowClass: {
        type: String,
        default: 'flex justify-between w-full text-sm'
    },
    labelClass: {
        type: String,
        default: 'text-gray-600'
    },
    valueClass: {
        type: String,
        default: 'text-gray-900 font-medium'
    }
});

const summary = computed(() => {
    const value = props.order?.refund_summary;
    return value && Number(value.refunded) > 0 ? value : null;
});
</script>

<template>
    <template v-if="summary">
        <div :class="rowClass" data-test="order-refunded-row">
            <span :class="labelClass">{{ $t('Refunded') }}</span>
            <span :class="valueClass">-<PriceByCurrencyCode :price="+summary.refunded" :currency-code="order.currency" /></span>
        </div>
        <div :class="rowClass" data-test="order-net-paid-row">
            <span :class="labelClass">{{ $t('Net paid') }}</span>
            <span :class="valueClass"><PriceByCurrencyCode :price="+summary.net" :currency-code="order.currency" /></span>
        </div>
    </template>
</template>
