function planPrice(plan, price) {
    if (!plan) return price;
    const amount = Math.max(0, Number(plan.discount_value) || 0);
    const discount = plan.discount_type === 'percent' ? price * amount / 100
        : plan.discount_type === 'none' ? 0 : amount;
    return Math.round(Math.max(0, price - discount) * 10000) / 10000;
}

function planCadence(plan) {
    if (!plan) return '';
    const period = plan.interval_unit || 'month';
    const count = Number(plan.interval_count);
    return count > 1 ? count + ' ' + period + 's' : period;
}

export const useSellingPlan = () => ({ planCadence, planPrice });
