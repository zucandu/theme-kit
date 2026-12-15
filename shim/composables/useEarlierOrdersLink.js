import { ref } from 'vue';

// "Add my earlier guest orders": one request at a time; the line shown afterwards never claims that any orders exist.
export function useEarlierOrdersLink({ requestLink, t = s => s }) {
    const sending = ref(false), sent = ref(false), error = ref('');
    async function request() {
        if (sending.value) return false;
        sending.value = true;
        error.value = '';
        try {
            await requestLink();
        } catch (e) {
            error.value = e?.response?.status === 429
                ? t('You have asked for this link too many times. Please wait a while and try again.')
                : t('We could not send the link just now. Please try again in a moment.');
            sending.value = false;
            return false;
        }
        sent.value = true;
        sending.value = false;
        return true;
    }
    return { sending, sent, error, request };
}
