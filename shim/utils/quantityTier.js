import { useSellingPlan } from '../composables/useSellingPlan.js';

// The quantity-discount tier a product page shows. A short model of the cart's rule, enough for a theme to lay out
// the tier cards and the price at a quantity: a product on sale has no tiers; a tier applies from `min_qty` (below 1
// reads as 1) up to `max_qty` (empty = open-ended); a tier that prices at 0 or less is ignored; of the tiers that
// apply, the highest `min_qty` wins, and the lowest `id` on a tie (list order for rows with none). discount_type 1 = amount off, 2 = percent off.

export function tierUnitPrice(price, tier) {
    const base = +price || 0, amount = +tier?.discount_amount || 0;
    if (!(amount > 0)) return null;
    const type = +tier.discount_type;
    if (type !== 1 && type !== 2) return null;
    const unit = type === 1 ? base - amount : base - base * (amount / 100);
    return unit > 0 ? unit : null;
}

export const tierMinQty = tier => Math.max(1, +tier.min_qty || 0);
export const tierHasNoMax = tier => tier.max_qty === null || tier.max_qty === undefined || tier.max_qty === '';

const priceable = (tiers, price, salePrice) => +salePrice > 0 || !Array.isArray(tiers) ? [] : tiers
    .filter(t => (tierHasNoMax(t) || +t.max_qty >= tierMinQty(t)) && tierUnitPrice(price, t) !== null)
    .map((t, i) => ({ t, i, o: t?.id !== undefined && t?.id !== null && t?.id !== '' ? +t.id : i }))
    .sort((a, b) => tierMinQty(a.t) - tierMinQty(b.t) || a.o - b.o || a.i - b.i)
    .map(({ t }) => t);

const winnerAt = (list, qty) => {
    const hits = list.filter(t => tierMinQty(t) <= qty && (tierHasNoMax(t) || +t.max_qty >= qty));
    return hits.length ? hits.find(t => tierMinQty(t) === tierMinQty(hits[hits.length - 1])) : null;
};

// Tiers that win at some quantity, by ascending `min_qty`: a twin that loses everywhere is not offered.
export function offeredTiers(tiers, price, salePrice = 0) {
    const list = priceable(tiers, price, salePrice);
    const winners = new Set();
    for (const t of list) {
        winners.add(winnerAt(list, tierMinQty(t)));
        if (!tierHasNoMax(t)) winners.add(winnerAt(list, +t.max_qty + 1));
    }
    return list.filter(t => winners.has(t));
}

export const activeTier = (tiers, qty, price, salePrice = 0) => winnerAt(priceable(tiers, price, salePrice), +qty || 0);

// The unit price before a selling plan: the sale price, else the active tier on the list price, else the list price.
export function unitPriceBeforePlan(product, qty) {
    const price = +product?.price || 0;
    if (+product?.sale_price > 0) return +product.sale_price;
    if (+product?.quantity_discount_status !== 1) return price;
    const tier = activeTier(product.quantity_discounts, qty, price, product.sale_price);
    return tier ? tierUnitPrice(price, tier) : price;
}

// With a plan selected, its discount is applied last.
export function unitPriceWithPlan(product, qty, plan) {
    return useSellingPlan().planPrice(plan, unitPriceBeforePlan(product, qty));
}
