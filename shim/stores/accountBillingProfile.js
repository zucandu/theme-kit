/**
 * Billing profile store (T102.3 / T102.4): the signed-in customer's organization, department, vendor ID, AP email and
 * invoice options. Read by `cores/CheckoutExtraFields.vue` (department pre-fill, "PO required") and by the account's
 * Billing details block.
 *
 * Here it answers with a plain profile that requires no purchase order (PO), so the checkout shows the PO field as
 * optional and the department empty, which is what most shoppers see. To see the "PO required" state while designing,
 * set `require_po_at_checkout: 1` in PROFILE below: the core opens its section, stars the field and shows the hint
 * until a PO is typed. `save()` keeps what you type for the session; nothing is sent anywhere.
 */
import { defineStore } from 'pinia';

const PROFILE = {
    billing_profile: {
        organization_name: null, department: null, vendor_id: null, ap_email: null,
        show_org_on_invoice: 1, show_po_on_invoice: 1, show_vendor_on_invoice: 1, show_tax_id_on_invoice: 0,
        tax_exempt_id: null, require_po_at_checkout: 0,
    },
    tax_exempt_account: false,
};

export const useAccountBillingProfileStore = defineStore('accountBillingProfile', {
    state: () => ({
        profile: null,
        taxExemptId: null,
        requirePo: false,
        taxExemptAccount: false,
        loaded: false,
        failed: false,
    }),
    actions: {
        apply(data) {
            const { tax_exempt_id: taxExemptId = null, require_po_at_checkout: requirePo = 0, ...editable } = data?.billing_profile || {};
            this.profile = editable;
            this.taxExemptId = taxExemptId;
            this.requirePo = Number(requirePo) === 1;
            this.taxExemptAccount = !!data?.tax_exempt_account;
            this.loaded = true;
            this.failed = false;
        },
        async load() {
            this.apply(PROFILE);
        },
        async save(fields) {
            const { tax_exempt_id: ignoredTaxId, require_po_at_checkout: ignoredRequirePo, ...editable } = fields;
            PROFILE.billing_profile = { ...PROFILE.billing_profile, ...editable };
            this.apply(PROFILE);
            return PROFILE;
        },
    },
});
