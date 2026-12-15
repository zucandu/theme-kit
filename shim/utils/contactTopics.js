const topics = [
    ['order_change', 'Change or cancel an order', 'required'],
    ['order', 'Order question', 'required'],
    ['shipping', 'Shipping question', 'optional'],
    ['return', 'Return or exchange', 'required'],
    ['product', 'Product question', 'hidden'],
    ['other', 'Something else', 'optional'],
];
const rules = new Map(topics.map(([id, , rule]) => [id, rule]));
export const CONTACT_TOPICS = topics.map(([value, label]) => ({ value, label }));
export const isOrderTopic = key => rules.has(key) && rules.get(key) !== 'hidden';
export const requiresOrderNumber = key => rules.get(key) === 'required';
export const normalizeContactText = input => String(input ?? '').trim();

export function contactPayload(form) {
    const result = { ...form };
    delete result.subject;
    delete result.order_number;
    if (form.topic === 'other') result.subject = normalizeContactText(form.subject);
    if (isOrderTopic(form.topic)) result.order_number = normalizeContactText(form.order_number);
    return result;
}

// Local feedback for the form layout. No message is delivered.
export function contactDetailsError(field, form) {
    if (field === 'topic') return rules.has(form.topic) ? '' : 'Choose a topic.';
    // Only the two single-line fields are checked here; name, email and message are the server's to judge.
    if (field !== 'subject' && field !== 'order_number') return '';
    const value = contactPayload(form)[field];
    if (value === undefined) return '';
    if (field === 'subject' && !value) return 'Enter a subject.';
    if (field === 'order_number' && requiresOrderNumber(form.topic) && !value) return 'Enter your order number.';
    const name = field === 'subject' ? 'subject' : 'order number';
    // The platform's own sentences, so a theme lays out the text a shopper really sees.
    if ([...value].length > (field === 'subject' ? 100 : 64)) return `Keep the ${name} to ${field === 'subject' ? 100 : 64} characters or fewer.`;
    return /[\p{Cc}]|=\?/u.test(value) ? `Enter the ${name} on one line without control characters or "=?".` : '';
}
