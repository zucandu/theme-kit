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
    assert.equal(usePaymentRequest().unavailable.value, true);
    const { planPrice, planCadence } = useSellingPlan();
    assert.equal(planPrice({ discount_type: 'percent', discount_value: '25' }, 12), 9);
    assert.equal(planPrice({ discount_type: 'fixed', discount_value: '99' }, 12), 0);
    assert.equal(planCadence({ interval_count: 3, interval_unit: 'week' }), '3 weeks');
});

test('optional form fields, lookup references and thumbnails', () => {
    assert.deepEqual(contactPayload({ topic: 'product', order_number: '13', subject: 'hidden' }), { topic: 'product' });
    assert.ok(contactDetailsError('order_number', { topic: 'return' }));
    assert.equal(returnLookupOrder({ order: '#13' }), '13');
    assert.equal(returnLookupOrder({ order: '#13', verify: '1' }), '#13');
    assert.equal(thumbUrl({ src: 'photo.jpg' }, 300), '/storage/300/photo.jpg');
});
