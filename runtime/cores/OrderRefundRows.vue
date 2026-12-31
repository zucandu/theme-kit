<script setup>
import { computed } from 'vue';
import PriceByCurrencyCode from './PriceByCurrencyCode.vue';

// The "Refunded" and "Net paid" rows of an order's totals block (T101.231). The figures are the server's `order.refund_summary`
// (`refunded`, `net`): the same sum the admin's "Total refunded" shows, with no-money refunds left out. Nothing is computed here, so a
// theme that renders these rows cannot disagree with the admin. Renders nothing when no money went back.
// T101.828: an order whose refund has a sales-tax part (the server splits such a refund into a goods row and a row id'd `…-tax`, "Sales tax
// refunded") shows the server's `refund_summary.lines` above those two totals, tax row directly under its refund. Every figure and label is the
// server's, nothing is added up here; the rows sum to `refunded`. An order with no tax row reads exactly as before.
// With the rows shown the sum reads "Total refunded": a goods row may itself be labelled "Refunded" (offline method, manual record).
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

const isTaxLine = (line) => typeof line?.id === 'string' && line.id.endsWith('-tax');

const detailLines = computed(() => {
    const lines = summary.value?.lines;
    return Array.isArray(lines) && lines.some(isTaxLine) ? lines : [];
});
</script>

<template>
    <template v-if="summary">
        <div v-for="line in detailLines" :key="line.id" :class="[rowClass, isTaxLine(line) ? 'ps-3' : '']" :data-test="isTaxLine(line) ? 'order-refund-tax-row' : 'order-refund-line-row'">
            <span :class="labelClass">{{ $t(line.label) }}</span>
            <span :class="valueClass">-<PriceByCurrencyCode :price="+line.amount" :currency-code="line.currency || order.currency" /></span>
        </div>
        <div :class="rowClass" data-test="order-refunded-row">
            <span :class="labelClass">{{ detailLines.length ? $t('Total refunded') : $t('Refunded') }}</span>
            <span :class="valueClass">-<PriceByCurrencyCode :price="+summary.refunded" :currency-code="order.currency" /></span>
        </div>
        <div :class="rowClass" data-test="order-net-paid-row">
            <span :class="labelClass">{{ $t('Net paid') }}</span>
            <span :class="valueClass"><PriceByCurrencyCode :price="+summary.net" :currency-code="order.currency" /></span>
        </div>
    </template>
</template>
