import { ref } from 'vue';
import { cancelFlow } from './cancelFlow.js';

// Cancel an order that has not shipped. The server says who may; this asks once and reloads the order.
export function useCancelOrder({ cancelOrder, reloadOrder, t = s => s }) {
    const flow = cancelFlow(t('The order could not be cancelled. Please try again or contact us.'));
    const done = ref(false);
    async function confirm(orderId) {
        const ok = await flow.run(() => cancelOrder({ id: orderId }), reloadOrder);
        if (ok) done.value = true;
        return ok;
    }
    return { confirming: flow.confirming, sending: flow.sending, error: flow.error, done, open: flow.open, close: flow.close, confirm };
}
