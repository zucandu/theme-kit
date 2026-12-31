<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useAuthCustomerStore } from '@/stores/auth/customer';
import { useAccountBillingProfileStore } from '@/stores/accountBillingProfile';

/**
 * The checkout's platform fields (T101.880): the purchase order (PO) number (T102.1) and the department (T102.4), the read of the
 * signed-in customer's billing profile that pre-fills the department and says whether a PO is required, and the "PO required" hint.
 *
 * Lives in `cores/` because the platform overwrites that folder on every store update, while a theme's own files are never touched
 * once installed: a theme includes this component ONE time, and every later platform checkout field arrives with the store's update.
 *
 * Contract for a theme's checkout form
 *   - `v-model` is the comments object the form already keeps (`formdata.comments`). This component never mutates it: it emits a new
 *     object that holds the keys it owns (`po_number`, `department`) beside the form's own (`customer_note` stays the theme's).
 *   - The form sends that WHOLE object to the store (`orderStore.setCheckoutSelections({ comments: { ...formdata.comments } })`),
 *     not a fixed list of keys, so a field added here later reaches the server without the theme being edited.
 *   - `ready` is false until the form's own checkout load has finished (that load replaces the form's data). The department fill waits
 *     for it. A form that has no such load leaves the default (true).
 *   - `@require-po` is emitted once, when the account's billing profile says a PO is required: a form that keeps this component in a
 *     collapsed section opens it. A form with no collapsible section ignores it.
 *   - Look: the default classes use the theme variables `--ds-text`, `--ds-text-secondary`, `--ds-border`, `--ds-accent`, `--ds-white`
 *     and `--font-body`, so a theme that defines them needs nothing else. `labelClass`, `inputClass`, `hintClass` and `errorClass`
 *     REPLACE the matching default when given (they are not added to it).
 *   - The ids `checkout-po-number`, `checkout-department` and `checkout-po-hint` are stable. A guest sees the PO field only, and
 *     nothing is read for a guest.
 * The server decides again at Pay (a missing required PO is a 422 on `po_number`); this only saves the shopper a refused press.
 */
const props = defineProps({
    modelValue: { type: Object, default: () => ({}) },
    ready: { type: Boolean, default: true },
    labelClass: { type: String, default: 'block mb-1.5 text-sm text-[var(--ds-text)] font-[var(--font-body)]' },
    inputClass: {
        type: String,
        default: 'w-full px-3.5 py-2.5 border border-[color:var(--ds-border,#e0d8c8)] rounded-lg text-sm text-[var(--ds-text)] bg-[var(--ds-white)] focus:outline-none focus:ring-1 focus:ring-[var(--ds-accent)]/30 focus:border-[var(--ds-accent)] transition-colors placeholder:text-[var(--ds-text-secondary)] font-[var(--font-body)]',
    },
    hintClass: { type: String, default: 'text-[var(--ds-text-secondary)]' },
    errorClass: { type: String, default: 'text-red-700' },
});
const emit = defineEmits(['update:modelValue', 'require-po']);

const customerStore = useAuthCustomerStore();
const billingProfileStore = useAccountBillingProfileStore();

function setKey(key, value) {
    emit('update:modelValue', { ...props.modelValue, [key]: value });
}
const poNumber = computed({
    get: () => props.modelValue.po_number,
    set: (value) => setKey('po_number', value),
});
const department = computed({
    get: () => props.modelValue.department,
    set: (value) => setKey('department', value),
});

const isRegistered = computed(() => !customerStore.isGuest && Boolean(customerStore.profile?.id));
const mounted = ref(false);
let loadGeneration = 0;
let loadedForCustomerId = null;

// A guest (or an unauthenticated shopper whose profile is still null) has no billing profile (the endpoint refuses them),
// so nothing is read for one. Watch the profile id after mount rather than reading once in onMounted: themes that mount this
// component in a persistent checkout sidebar do so before Checkout finishes `fetchCustomerInfo()`, which otherwise misses
// a signed-in institutional account's `requirePo` and `department` pre-fill entirely.
onMounted(() => {
    mounted.value = true;
});
onBeforeUnmount(() => {
    loadGeneration += 1;
});
watch(
    () => [mounted.value, customerStore.isGuest, customerStore.profile?.id ?? null],
    async ([isMounted, isGuest, customerId]) => {
        if (!isMounted) return;
        if (isGuest || !customerId) {
            loadGeneration += 1;
            loadedForCustomerId = null;
            billingProfileStore.loaded = false;
            billingProfileStore.requirePo = false;
            return;
        }
        if (customerId === loadedForCustomerId && billingProfileStore.loaded) return;
        const ticket = ++loadGeneration;
        loadedForCustomerId = customerId;
        // A read left by an earlier visit is not this one's: the department fill below waits for this load.
        billingProfileStore.loaded = false;
        billingProfileStore.requirePo = false;
        await billingProfileStore.load();
        if (ticket !== loadGeneration) return;
        if (billingProfileStore.loaded && billingProfileStore.requirePo) emit('require-po');
    },
    { immediate: true },
);
// Filled once BOTH the form's load and the profile read are in: the form's load replaces its data with the saved selections, which
// would wipe an earlier fill. Only a department the shopper never touched (undefined) is filled, so one they cleared stays cleared.
watch(
    () => [props.ready, billingProfileStore.loaded],
    ([ready, loaded]) => {
        const fill = billingProfileStore.profile?.department;
        if (isRegistered.value && ready && loaded && fill && props.modelValue.department === undefined) setKey('department', fill);
    },
    { immediate: true },
);

const poRequired = computed(() => isRegistered.value && billingProfileStore.requirePo);
const poMissing = computed(() => poRequired.value && !String(props.modelValue.po_number || '').trim());
</script>

<template>
    <div>
        <!-- Schools and agencies buy on a purchase order; optional unless the account's billing profile requires it. -->
        <label for="checkout-po-number" :class="labelClass">{{ $t('Purchase order (PO) number') }}<span v-if="poRequired" :class="errorClass" aria-hidden="true"> *</span></label>
        <input id="checkout-po-number" v-model="poNumber" type="text" maxlength="64" autocomplete="off"
            :required="poRequired" :aria-invalid="poMissing" aria-describedby="checkout-po-hint"
            :class="[inputClass, 'mb-1']"
            :placeholder="poRequired ? $t('Required') : $t('Optional')" />
        <p id="checkout-po-hint" class="mb-4 text-xs min-h-4" :class="poMissing ? errorClass : hintClass">
            <template v-if="poMissing">{{ $t('Please enter your purchase order (PO) number to place this order.') }}</template>
        </p>
        <label v-if="isRegistered" for="checkout-department" :class="labelClass">{{ $t('Department') }}</label>
        <input v-if="isRegistered" id="checkout-department" v-model="department" type="text" maxlength="128" autocomplete="off"
            :class="[inputClass, 'mb-4']"
            :placeholder="$t('Optional')" />
    </div>
</template>
