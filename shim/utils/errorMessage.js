export function errorMessage(error, translate, fallback = 'Something went wrong. Please try again.') {
    const message = error?.response?.data?.message;
    return translate(typeof message === 'string' && message.trim() ? message : fallback);
}
