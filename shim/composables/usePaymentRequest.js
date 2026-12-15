import { ref } from 'vue';

// An offline session has no payment link. Never present a payable or paid order.
export function usePaymentRequest() {
    return {
        unavailable: ref(true), state: ref('unavailable'), loading: ref(false),
        canRetry: ref(false), reloadRequired: ref(false), isPaid: ref(false),
        orderId: ref(null), amount: ref(null), currency: ref(''), note: ref(''),
        customerNote: ref(''), requestDetails: ref(null), orderDetails: ref(null),
        retry() {}, reload() {},
    };
}
