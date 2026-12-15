// Kit pages mount on the client. There is no server snapshot to hydrate.
import { ref } from 'vue';

export const LAZY_HYDRATION = false;
export const onServer = () => false;
export const startsFromServer = () => false;
export const useClientReady = () => ref(true);
export const useSsrState = (_name, initial) => ref(initial());
