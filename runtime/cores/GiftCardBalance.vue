<script setup>
import { ref } from 'vue';
import { storefrontApi } from '@/services/api';
import { useHelpers } from '@/composables/useHelpers';

/**
 * "Check your gift card balance" (GC-BAL-1). Anyone holding the whole code sees the card's balance, what is on hold and its expiry;
 * nothing else. The code goes in a POST body once and is cleared as soon as the answer is shown; it is never put in a URL, kept in
 * storage or logged. A code that does not exist and a code that cannot be used get the same answer, on purpose.
 *
 * Put this component on a page of its own (e.g. /gift-card-balance) or in the account area. It shows an "unavailable" message while
 * the store has gift cards switched off.
 */
const { formatCurrency } = useHelpers();

const code = ref('');
const loading = ref(false);
const result = ref(null);
const message = ref('');

const money = (value) => formatCurrency(Number(value), 2, 'USD');
const date = (iso) => new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });

async function check() {
    const value = code.value.trim();
    if (!value || loading.value) return;
    loading.value = true;
    result.value = null;
    message.value = '';
    try {
        const response = await storefrontApi.post('/api/v3/storefront/gift-cards/balance', { code: value });
        result.value = response.data;
    } catch (error) {
        message.value = error.response?.data?.message || 'We could not check that code right now. Please try again in a moment.';
    } finally {
        code.value = ''; // the code never outlives the request
        loading.value = false;
    }
}
</script>

<template>
    <div class="gift-card-balance max-w-md" data-testid="gift-card-balance">
        <h2 class="text-xl font-semibold mb-3">{{ $t('Check your gift card balance') }}</h2>
        <form class="flex gap-2" @submit.prevent="check">
            <input
                v-model="code"
                type="text"
                autocomplete="off"
                autocapitalize="characters"
                spellcheck="false"
                :placeholder="$t('Enter your gift card code')"
                class="flex-1 min-w-0 border border-gray-300 rounded px-3 py-2 text-sm"
                :disabled="loading"
                :aria-label="$t('Gift card code')"
            />
            <button type="submit" class="px-4 py-2 text-sm font-medium rounded border border-gray-300 bg-white hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer" :disabled="loading || !code.trim()">
                {{ $t('Check balance') }}
            </button>
        </form>

        <p v-if="message" class="mt-3 text-sm text-red-700" role="alert">{{ message }}</p>

        <dl v-if="result" class="mt-4 text-sm space-y-1" aria-live="polite">
            <template v-if="result.status === 'expired'">
                <dt class="font-medium">{{ $t('This gift card has expired.') }}</dt>
                <dd class="text-gray-600">{{ $t('Please contact us about any balance that was left on it.') }}</dd>
            </template>
            <template v-else>
                <div class="flex justify-between"><dt>{{ $t('Gift card ending') }} {{ result.code_suffix }}</dt><dd class="font-semibold">{{ money(result.available) }}</dd></div>
                <div v-if="Number(result.on_hold) > 0" class="flex justify-between text-gray-600"><dt>{{ $t('On hold for an order in progress') }}</dt><dd>{{ money(result.on_hold) }}</dd></div>
                <div class="flex justify-between text-gray-600"><dt>{{ $t('Total balance') }}</dt><dd>{{ money(result.balance) }}</dd></div>
                <div class="flex justify-between text-gray-600"><dt>{{ $t('Expires') }}</dt><dd>{{ result.expires_at ? date(result.expires_at) : $t('Never') }}</dd></div>
            </template>
        </dl>
    </div>
</template>
