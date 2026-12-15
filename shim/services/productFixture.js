import productDetails from '../../fixtures/product-details.json';
import simpleDetails from '../../fixtures/product-details-simple.json';
import bundleDetails from '../../fixtures/product-details-bundle.json';
import bookingDetails from '../../fixtures/product-details-booking.json';

/** Read off the fixture rather than hardcoded, so a recapture cannot desync it. */
const slugOf = (fixture) => fixture.product.translations?.find((t) => t?.slug)?.slug ?? null;

/**
 * Which captured product a slug answers with.
 *
 * Four products, because a theme lays each of them out differently and three of
 * the four have a whole section of the page that the others do not:
 *
 *   simple       no picker, straight to add-to-cart
 *   configurable the variant axes
 *   bundle       `bundle_groups` — the accessory radios above add-to-cart
 *   booking      the date/room/notes picker and no qty stepper
 *
 * Built from the fixtures rather than written out, so a recapture that lands on
 * a different product cannot leave a dead slug behind.
 */
/** Values a broken template produces, never a real slug. */
const BAD_SLUGS = ['undefined', 'null', '', 'NaN'];

const BY_SLUG = new Map([
    [slugOf(simpleDetails), simpleDetails.product],
    [slugOf(bundleDetails), bundleDetails.product],
    [slugOf(bookingDetails), bookingDetails.product],
].filter(([slug]) => slug));

// Unlike slug previews, ID lists must never substitute an unrelated product.
export function productsForIds(ids) {
    const rows = [productDetails.product, ...BY_SLUG.values()];
    const known = new Map(rows.flatMap(row => [row, ...(row.children ?? [])])
        .filter(row => row.id != null).map(row => [String(row.id), row]));
    return [...new Set(ids.map(String))].map(id => known.get(id)).filter(Boolean);
}

export function productForSlug(slug) {
    // 🚨 `undefined` is not a slug a merchant typed, it is a template that
    // read a computed without `.value`. The fallback below would render a
    // product for it and the broken link would never be noticed — on a
    // live store the same URL is a 404. Said out loud instead.
    if (BAD_SLUGS.includes(String(slug))) {
        console.warn(`[theme-kit] /product/${slug} — that is not a slug. A link in the theme is building its URL from an empty value.`);
    }

    return BY_SLUG.get(slug) ?? productDetails.product;
}
