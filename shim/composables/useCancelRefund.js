import { ref } from 'vue';
import { cancelFlow } from './cancelFlow.js';

// "Cancel order and refund": the server decides between `canceled`, `requested` and `checking` and the page prints its words.
export function useCancelRefund({ cancelWithRefund, reloadOrder, t = s => s }) {
    const flow = cancelFlow(t('The order could not be cancelled. Please try again or contact us.'));
    const outcome = ref(''), message = ref('');
    const confirm = orderId => flow.run(() => cancelWithRefund({ id: orderId }), reloadOrder, res => {
        outcome.value = res?.data?.outcome || '';
        message.value = res?.data?.message || '';
    });
    return { confirming: flow.confirming, sending: flow.sending, error: flow.error, outcome, message, open: flow.open, close: flow.close, confirm };
}
