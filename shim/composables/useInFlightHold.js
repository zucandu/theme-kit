import { getCurrentInstance, onBeforeUnmount, ref } from 'vue';

// The 503 the server sends while the first copy of a submission is still being handled; the code is read, never the wording.
export const IN_FLIGHT_CODE = 'in_flight';
export const isInFlight = error => error?.response?.status === 503 && error.response.data?.code === IN_FLIGHT_CODE;

// Holds a form's submit for a few seconds after that answer. It never sends anything itself.
export function useInFlightHold(ms = 8000) {
    const waiting = ref(false);
    let timer = null;
    const start = () => {
        waiting.value = true;
        clearTimeout(timer);
        timer = setTimeout(() => { waiting.value = false; }, ms);
    };
    if (getCurrentInstance()) onBeforeUnmount(() => clearTimeout(timer));
    return { waiting, start };
}
