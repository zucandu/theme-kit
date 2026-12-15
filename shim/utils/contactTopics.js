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
    const value = contactPayload(form)[field];
    if (value === undefined) return '';
    if (field === 'subject' && !value) return 'Enter a subject.';
    if (field === 'order_number' && requiresOrderNumber(form.topic) && !value) return 'Enter your order number.';
    if ([...value].length > (field === 'subject' ? 100 : 64)) return 'Shorten this field.';
    return /[\p{Cc}]|=\?/u.test(value) ? 'Use a single line of text.' : '';
}
