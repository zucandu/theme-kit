function planPrice(plan, price) {
    if (!plan) return price;
    const amount = Math.max(0, Number(plan.discount_value) || 0);
    const discount = plan.discount_type === 'percent' ? price * amount / 100
        : plan.discount_type === 'none' ? 0 : amount;
    // As the server's round(…, 4): toPrecision(15) first, so 3.8714999999999997 reads 3.8715.
    return Math.round(+(+Math.max(0, price - discount)).toPrecision(15) * 1e4) / 1e4;
}

function planCadence(plan) {
    if (!plan) return '';
    const period = plan.interval_unit || 'month';
    const count = parseInt(plan.interval_count) || 1;
    return count > 1 ? count + ' ' + period + 's' : period;
}

export const useSellingPlan = () => ({ planCadence, planPrice });
