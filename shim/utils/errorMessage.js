export const NETWORK_MESSAGE = 'Network connection failed';
export const GENERIC_MESSAGE = 'Something went wrong. Please try again.';

// A request the page itself abandoned (navigation, unmount): nothing to say.
export const isCancelled = error =>
    error?.code === 'ERR_CANCELED' || error?.name === 'CanceledError' || error?.__CANCEL__ === true;

// The text to toast for a failed request, or null when the shopper must hear nothing.
export function errorMessage(error, translate, fallback = GENERIC_MESSAGE) {
    if (isCancelled(error) || error?.globalToasted) return null;
    if (error?.response) {
        const message = error.response.data?.message;
        return translate(typeof message === 'string' && message.trim() ? message : fallback);
    }
    return translate(error?.isAxiosError || error?.config ? NETWORK_MESSAGE : fallback);
}
