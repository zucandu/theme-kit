import { ref } from 'vue';

// The part the three cancel flows share: a dialog, one request at a time, the server's own words on a refusal,
// and a re-read of the order afterwards (a failed re-read never makes a stored change look like a failure).
export function cancelFlow(fallbackError) {
    const confirming = ref(false), sending = ref(false), error = ref('');
    const open = () => { if (!sending.value) { error.value = ''; confirming.value = true; } };
    const close = () => { if (!sending.value) confirming.value = false; };
    async function run(send, reload, onDone) {
        if (sending.value) return false;
        sending.value = true;
        error.value = '';
        let result;
        try {
            result = await send();
        } catch (e) {
            error.value = e?.response?.data?.message || fallbackError;
            sending.value = false;
            return false;
        }
        try { await reload(); } catch { /* the next page load shows it */ }
        onDone?.(result);
        confirming.value = false;
        sending.value = false;
        return true;
    }
    return { confirming, sending, error, open, close, run };
}
