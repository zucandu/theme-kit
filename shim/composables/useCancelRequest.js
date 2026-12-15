import { ref } from 'vue';
import { cancelFlow } from './cancelFlow.js';

// "Request cancellation": changes nothing on the order, staff decide. The page text comes from the re-read order.
export function useCancelRequest({ requestCancel, withdrawRequest, reloadOrder, t = s => s }) {
    const flow = cancelFlow(t('Your request could not be sent. Please try again or contact us.'));
    const reason = ref(''), done = ref(false), withdrawn = ref(false);
    const confirm = orderId => {
        const text = reason.value.trim();
        return flow.run(() => requestCancel(text ? { id: orderId, reason: text } : { id: orderId }), reloadOrder, () => {
            done.value = true; withdrawn.value = false; reason.value = '';
        });
    };
    const withdraw = orderId => flow.run(() => withdrawRequest({ id: orderId }), reloadOrder, () => {
        done.value = false; withdrawn.value = true;
    });
    return { confirming: flow.confirming, sending: flow.sending, error: flow.error, reason, done, withdrawn, open: flow.open, close: flow.close, confirm, withdraw };
}
