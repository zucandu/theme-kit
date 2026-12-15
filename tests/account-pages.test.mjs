import test from 'node:test';
import assert from 'node:assert/strict';
import { accountEntry, installedAccountPages } from '../runtime/account-pages.js';

const overview = () => 'overview';
const subscriptions = () => 'subscriptions';

test('account entry uses the overview if present and orders otherwise', () => {
    assert.deepEqual(accountEntry().parent, { redirect: { name: 'account_order_list' } });
    assert.deepEqual(accountEntry().children, []);
    assert.deepEqual(accountEntry(overview).parent, {});
    assert.deepEqual(accountEntry(overview).children, [{ path: '', name: 'account_overview', component: overview }]);
});

test('subscriptions are independent of the optional overview', () => {
    const expected = { path: 'subscriptions', name: 'account_subscriptions', component: subscriptions };
    assert.deepEqual(accountEntry(undefined, subscriptions).children, [expected]);
    assert.deepEqual(accountEntry(overview, subscriptions).children[1], expected);
});

test('only installed account pages can be overridden, including Windows paths', () => {
    const installed = { '/account/A.vue': overview, '/account/B.vue': overview };
    const theme = { 'theme\\account\\A.vue': subscriptions, '/theme/C.vue': subscriptions };
    assert.deepEqual(installedAccountPages({}, theme), {});
    assert.deepEqual(installedAccountPages(installed, theme), { '/account/A.vue': subscriptions, '/account/B.vue': overview });
});
