export function returnAccessError(error) {
    const code = error?.response?.status;
    return code === 404 ? 'notfound' : code === 403 ? 'verification' : 'failed';
}

export const returnVerificationRoute = order => ({
    name: 'return_exchange_form', query: { order, verify: '1' },
});

export function returnLookupOrder({ order, verify }) {
    const first = Array.isArray(order) ? order[0] : order;
    if (typeof first !== 'string') return '';
    const key = verify === '1' ? first : first.trim().replace(/^#/, '');
    return /^[^\x00-\x1F\x7F]{1,64}$/.test(key) ? key : '';
}

// The kit never calls an external CAPTCHA provider.
export const returnCaptchaToken = async () => undefined;
