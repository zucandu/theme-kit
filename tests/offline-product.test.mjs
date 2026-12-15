import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { createPinia } from 'pinia';
import { readFile } from 'node:fs/promises';
import { useSellingPlan } from '../shim/composables/useSellingPlan.js';
import { usePaymentRequest } from '../shim/composables/usePaymentRequest.js';
import { contactPayload, contactDetailsError } from '../shim/utils/contactTopics.js';
import { returnLookupOrder } from '../shim/utils/returnAccess.js';
import { thumbUrl } from '../shim/utils/imagePreview.js';

test('HTTP and store agree on all four fixtures, including select axes', async () => {
    const server = await createServer({
        configFile: false, server: { middlewareMode: true, hmr: false, watch: null },
        optimizeDeps: { noDiscovery: true }, appType: 'custom',
    });
    try {
        const { storefrontApi } = await server.ssrLoadModule('/shim/services/api.js');
        const { useProductStore } = await server.ssrLoadModule('/shim/stores/catalog/product.js');
        const store = useProductStore(createPinia());
        for (const suffix of ['', '-simple', '-booking', '-bundle']) {
            const path = new URL('../fixtures/product-details' + suffix + '.json', import.meta.url);
            const { product } = JSON.parse(await readFile(path, 'utf8'));
            const slug = product.translations.find(row => row.slug).slug;
            const url = '/api/v3/storefront/product/' + slug;
            const { data } = await storefrontApi.get(url + '?attributes=compact');
            assert.equal(data.product.id, product.id);
            const found = await store.fetchProductsByIds(['not-a-fixture', product.id, String(product.id)]);
            assert.deepEqual(found.map(item => item.id), [product.id]);
            assert.equal((await store.retrieveProductDetails(slug)).id, product.id);
            store.setProductDetails(data.product);
            assert.equal(store.productDetails.id, product.id);
            assert.equal(store.getAttributes(data.product, 'select').length > 0, !suffix);
            assert.deepEqual((await storefrontApi.post(url)).data, {});
        }
        assert.deepEqual((await storefrontApi.get('/api/v3/storefront/fitment/products/1')).data, { fitment: [], classes: [] });
    } finally {
        await server.close();
    }
});

test('offline payment is unavailable and discounts never go negative', () => {
    const payment = usePaymentRequest();
    assert.match(payment.unavailable.value, /offline kit/);
    assert.equal(payment.paymentState.value, '');
    const { planPrice, planCadence } = useSellingPlan();
    assert.equal(planPrice({ discount_type: 'percent', discount_value: '25' }, 12), 9);
    assert.equal(planPrice({ discount_type: 'fixed', discount_value: '99' }, 12), 0);
    assert.equal(planCadence({ interval_count: 3, interval_unit: 'week' }), '3 weeks');
    assert.equal(planCadence({ interval_count: '3.5', interval_unit: 'day' }), '3 days');
});

test('optional form fields, lookup references and thumbnails', () => {
    assert.deepEqual(contactPayload({ topic: 'product', order_number: '13', subject: 'hidden' }), { topic: 'product' });
    assert.ok(contactDetailsError('order_number', { topic: 'return' }));
    assert.equal(contactDetailsError('subject', { topic: 'other', subject: 'x'.repeat(101) }), 'Keep the subject to 100 characters or fewer.');
    // The page checks every field; a long, multi-line message or name is not this helper's to refuse.
    for (const field of ['message', 'name']) assert.equal(contactDetailsError(field, { topic: 'return', order_number: '1', name: 'N'.repeat(80), message: 'two lines\n' + 'x'.repeat(70) }), '');
    assert.equal(returnLookupOrder({ order: '#13' }), '13');
    assert.equal(returnLookupOrder({ order: '#13', verify: '1' }), '#13');
    assert.equal(thumbUrl({ src: 'photo.jpg' }, 300), '/storage/300/photo.jpg');
});

test('an untranslated upload message keeps Dropzone\'s own placeholders', async () => {
    const { dropzoneDictionary } = await import('../shim/utils/dropzoneDictionary.js');
    // vue-i18n answers a missing key with the key, parameters unexpanded.
    const dict = dropzoneDictionary(key => key);
    assert.equal(dict.dictFileTooBig, 'File is too big ({{filesize}}MiB). Max filesize: {{maxFilesize}}MiB.');
    assert.equal(dict.dictResponseError, 'Server responded with {{statusCode}} code.');
});

test('quantity tiers follow the cart rule: highest min_qty, sale price and zero-priced tiers excluded', async () => {
    const { offeredTiers, activeTier, unitPriceBeforePlan, tierUnitPrice } = await import('../shim/utils/quantityTier.js');
    const tiers = [
        { id: 1, min_qty: 2, max_qty: null, discount_type: 2, discount_amount: 10 },
        { id: 2, min_qty: 5, max_qty: 9, discount_type: 1, discount_amount: 3 },
        { id: 3, min_qty: 3, max_qty: null, discount_type: 1, discount_amount: 99 },
    ];
    assert.equal(tierUnitPrice(10, tiers[2]), null);
    assert.equal(offeredTiers(tiers, 10).length, 2);
    assert.equal(activeTier(tiers, 3, 10).id, 1);
    assert.equal(activeTier(tiers, 6, 10).id, 2);
    assert.equal(activeTier(tiers, 10, 10).id, 1);
    assert.equal(unitPriceBeforePlan({ price: 10, quantity_discount_status: 1, quantity_discounts: tiers }, 6), 7);
    assert.equal(unitPriceBeforePlan({ price: 10, sale_price: 8, quantity_discount_status: 1, quantity_discounts: tiers }, 6), 8);
    // Equal min_qty: the platform takes the lowest id, not the first listed.
    const twins = [{ id: 9, min_qty: 5, max_qty: null, discount_type: 1, discount_amount: 1 }, { id: 4, min_qty: 5, max_qty: 10, discount_type: 1, discount_amount: 2 }];
    assert.equal(activeTier(twins, 6, 10).id, 4);
    assert.deepEqual(offeredTiers(twins, 10).map(t => t.id), [4, 9]);
});

test('request flows, in-flight hold and error messages', async () => {
    const { useCancelRefund } = await import('../shim/composables/useCancelRefund.js');
    const { useCancelRequest } = await import('../shim/composables/useCancelRequest.js');
    const { useEarlierOrdersLink } = await import('../shim/composables/useEarlierOrdersLink.js');
    const { isInFlight } = await import('../shim/composables/useInFlightHold.js');
    const { errorMessage, isCancelled } = await import('../shim/utils/errorMessage.js');
    const { NO_IMAGE_URL } = await import('../shim/utils/imagePreview.js');
    let reloads = 0;
    const refund = useCancelRefund({ cancelWithRefund: async () => ({ data: { outcome: 'canceled', message: 'done' } }), reloadOrder: async () => { reloads++; } });
    refund.open();
    assert.equal(refund.confirming.value, true);
    assert.equal(await refund.confirm(1), true);
    assert.deepEqual([refund.outcome.value, refund.message.value, refund.confirming.value, reloads], ['canceled', 'done', false, 1]);
    const refused = useCancelRequest({ requestCancel: async () => { throw { response: { data: { message: 'No.' } } }; }, withdrawRequest: async () => ({}), reloadOrder: async () => {} });
    assert.equal(await refused.confirm(1), false);
    assert.equal(refused.error.value, 'No.');
    const link = useEarlierOrdersLink({ requestLink: async () => { throw { response: { status: 429 } }; } });
    assert.equal(await link.request(), false);
    assert.match(link.error.value, /too many/);
    assert.equal(isInFlight({ response: { status: 503, data: { code: 'in_flight' } } }), true);
    assert.equal(errorMessage({ code: 'ERR_CANCELED' }, s => s), null);
    assert.equal(isCancelled({ name: 'CanceledError' }), true);
    assert.equal(errorMessage({ isAxiosError: true }, s => s), 'Network connection failed');
    assert.equal(thumbUrl('no-image.png', 300), NO_IMAGE_URL);
});

test('the display rate is 1 for the store currency, so a price never prints as the placeholder', async () => {
    const server = await createServer({
        configFile: false, server: { middlewareMode: true, hmr: false, watch: null },
        optimizeDeps: { noDiscovery: true }, appType: 'custom',
    });
    try {
        const { useSettingsStore } = await server.ssrLoadModule('/shim/stores/settings.js');
        const store = useSettingsStore(createPinia());
        assert.equal(store.displayRate, 1);
        assert.equal(store.displayCurrencyDiffers, false);
    } finally {
        await server.close();
    }
});

test('demo sign-out clears the customer and invalidates the session version', async () => {
    const server = await createServer({
        configFile: false, appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null },
        optimizeDeps: { noDiscovery: true },
    });
    const saved = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const memory = new Map();
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
        getItem: key => memory.get(key), setItem: (k, v) => memory.set(k, v), removeItem: key => memory.delete(key),
    } });
    try {
        const { useAuthCustomerStore } = await server.ssrLoadModule('/shim/stores/auth/customer.js');
        const auth = useAuthCustomerStore(createPinia());
        assert.equal(auth.hasAccessToken, false);
        auth.signIn();
        assert.equal(auth.hasAccessToken, true);
        assert.equal(await auth.checkEmailAvailability({ email: auth.profile.email }), false);
        assert.equal(await auth.checkEmailAvailability({ email: 'offline-new@example.invalid' }), true);
        const revision = auth.tokenVersion;
        await auth.signOut();
        assert.ok(auth.tokenVersion > revision);
        assert.equal(auth.profile, null);
        assert.equal(auth.hasAccessToken, false);
        assert.equal(memory.has('jwt_customer'), false);
    } finally {
        if (saved) Object.defineProperty(globalThis, 'localStorage', saved);
        else delete globalThis.localStorage;
        await server.close();
    }
});
