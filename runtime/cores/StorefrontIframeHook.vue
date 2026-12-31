<script setup>
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue';
import { Dialog, DialogPanel, DialogTitle } from '@headlessui/vue';
import { useI18n } from 'vue-i18n';
import { useAuthCustomerStore } from '@/stores/auth/customer';
import { useAppFrameRecovery, appFrameOrigin } from '@/composables/useAppFrameRecovery';
import StorefrontHookRecovery from './StorefrontHookRecovery.vue';
import { storefrontApi } from '@/services/api';
import { loggableError } from '@/utils/loggableError';
import { startingHookHeight, rememberHookHeight, forgetHookHeight } from '@/utils/hookBox';
import { useRoute } from 'vue-router';
import { useOrderStore } from '@/stores/order';
import { useCartStore } from '@/stores/cart';
import { useSettingsStore } from '@/stores/settings';

const props = defineProps({
    hook: {
        type: Object,
        required: true,
    },
    hookPoint: {
        type: String,
        required: true,
    },
    queryParams: {
        type: Object,
        default: () => ({}),
    },
    // Optional CSS selector for a reference input in the parent DOM. When set,
    // the host copies that element's computed style into the iframe (via
    // zuc:hook-style on hook-ready) so an embedded <input> matches the theme's
    // own inputs. Omit for hooks that don't render a themed input (e.g. toggles).
    styleRef: {
        type: String,
        default: '',
    },
    // Render as a floating corner iframe instead of inline in the page flow.
    // The app inside reports which corner it wants and how tall it currently
    // is; the host anchors a fixed, transparent iframe there and lets it catch
    // clicks only while it has something up, so the store stays usable behind
    // it. See storefront_overlay in config/constants.php.
    overlay: {
        type: Boolean,
        default: false,
    },
});

// How wide the floating iframe may get, and how much of the viewport it may
// ever take. Caps, not sizes: an app cannot grow its overlay to cover the
// store, whatever it reports.
const OVERLAY_WIDTH_PX = 380;
const OVERLAY_MAX_VIEWPORT_HEIGHT = '60vh';

// The app's own reported geometry for the floating case: how tall its content
// is right now (0 when it has nothing to show) and which corner it sits in.
const overlayHeightPx = ref(0);
const overlayPosition = ref('bottom-left');

// 'set-meta' lets an iframe write a single scalar into the host form's `meta`
// bag (e.g. the SMS app sets meta.twilio_sms on the register form). The parent
// component decides what to do with it — this hook only forwards a validated
// (key, value) pair; it never mutates form state itself.
const emit = defineEmits(['set-meta']);

const route = useRoute();
const orderStore = useOrderStore();
const cartStore = useCartStore();
const settingsStore = useSettingsStore();
const customerStore = useAuthCustomerStore();
const { t } = useI18n();

const iframeRef = ref(null);
const iframeHeight = ref(startingHookHeight(props.hook));
// Every iframe needs an accessible name. Without one a screen reader announces
// the frame as "frame" and offers no way to tell one embedded app from another,
// which axe rates `serious` (WCAG 4.1.2) — Lighthouse caught the salespop
// overlay on demo-store, 2026-09-03.
//
// `label` is the app's own name, as the hooks endpoint returns it. The hook
// point is the fallback rather than a generic "Embedded app" because it is at
// least specific ("storefront_overlay"), and an app with no label is a data
// problem to be visible, not one to paper over with a nicer string.
const iframeTitle = computed(() => props.hook.label || props.hookPoint);
// The modal is a second iframe with its own content and its own height. It is
// tracked separately so a height it reports can be routed to the modal that
// sent it, rather than resizing the inline hook sitting behind it.
const modalIframeRef = ref(null);
// A height the modal reports is content, not a licence to cover the screen. Cap
// it so the backdrop padding and the title bar stay visible however tall the
// app claims to be — same reasoning as OVERLAY_MAX_VIEWPORT_HEIGHT above.
const MODAL_MAX_VIEWPORT_HEIGHT = 'calc(100vh - 8rem)';

// Messages the modal iframe may send. It is the same signed app as the inline
// hook, but it is only allowed to talk about itself: its own height and closing
// itself. Discounts, meta and address fill stay restricted to the hook's own
// iframe, where the host knows which hook point the request belongs to.
const MODAL_ALLOWED_TYPES = ['zuc:modal-close', 'zuc:hook-ready', 'zuc:hook-resize', 'zuc:hook-error'];

/**
 * Which kind of page the shopper is on, by route name.
 *
 * An overlay app runs site-wide and generally wants to behave differently per
 * page — show on the homepage and product pages, stay off checkout, that sort
 * of thing. Without this it cannot tell: the overlay iframe is signed once and
 * mounted once (see below), so its own URL says only where the visit started.
 *
 * Named groups rather than the raw route name, because the route names are this
 * repo's business and an app should not have to learn that a manufacturer page
 * and a search page are both "a list of products". Anything unrecognised is
 * `other` rather than a guess — an app deciding whether to speak is better off
 * being told "somewhere else" than being told wrong.
 */
const PAGE_TYPES = {
    index: 'home',
    product: 'product',
    category: 'collection',
    manufacturer: 'collection',
    search: 'collection',
    cart: 'cart',
    checkout: 'checkout',
    checkout_success: 'checkout',
    pay: 'checkout',
    invoice: 'checkout',
    blog: 'blog',
    blog_listing: 'blog',
    blog_category: 'blog',
    blog_author: 'blog',
    blog_search: 'blog',
    article_details: 'blog',
};

const pageTypeFor = (name) => {
    if (typeof name !== 'string' || name === '') return 'other';
    if (PAGE_TYPES[name]) return PAGE_TYPES[name];

    // Every account_* route is the shopper's own area. Matched by prefix so a
    // new one does not silently become `other`, which is the group an app is
    // most likely to treat as "safe to show on".
    return name.startsWith('account') ? 'account' : 'other';
};

/**
 * The floating iframe's style: anchored to the corner the app asked for, no
 * wider than the cap, no taller than the app's content or the viewport cap —
 * and transparent, so only what the app draws shows over the store.
 *
 * It catches clicks (pointer-events: auto) ONLY while the app reports a height,
 * i.e. while it actually has a pop up. The rest of the time it is zero-height
 * and click-through, so the store behind it is fully usable. This is why the
 * overlay is a corner box and not a full-viewport sheet: a full-viewport iframe
 * would have to swallow every click on the page to let the app receive one.
 */
const overlayStyle = computed(() => {
    const interactive = overlayHeightPx.value > 0;
    const corner = overlayPosition.value === 'bottom-right'
        ? { right: '0px', left: 'auto' }
        : { left: '0px', right: 'auto' };

    return {
        position: 'fixed',
        bottom: '0px',
        ...corner,
        width: `min(${OVERLAY_WIDTH_PX}px, 100vw)`,
        height: interactive ? `min(${overlayHeightPx.value}px, ${OVERLAY_MAX_VIEWPORT_HEIGHT})` : '0px',
        border: 'none',
        background: 'transparent',
        pointerEvents: interactive ? 'auto' : 'none',
        overflow: 'hidden',
        zIndex: 2147483000,
    };
});

/**
 * Read the app's reported corner and height from a ready/resize message. Both
 * are optional and validated: an unknown corner or a non-number height is
 * ignored rather than trusted.
 */
const applyOverlayGeometry = (msg) => {
    if (msg.position === 'bottom-left' || msg.position === 'bottom-right') {
        overlayPosition.value = msg.position;
    }

    const height = typeof msg.height === 'number'
        ? msg.height
        : parseInt(msg.height, 10);

    if (Number.isFinite(height)) {
        overlayHeightPx.value = Math.max(0, height);
    }
};

// The hook points that sit on a page about one order (StorefrontHookController::ORDER_HOOK_POINT_PREFIXES).
const ORDER_HOOK_POINT = /^storefront_(order_success|account_order|track_order)_/;

/**
 * Ask the server for a signed embed URL.
 *
 * 🚨 This used to sign here, with `props.hook.signing_secret` and WebCrypto —
 * which meant the store's HMAC key was served to every visitor by a public
 * endpoint, and anyone could mint a valid signature for any `customer_id`. The
 * key never reaches the browser now.
 *
 * Note what is NOT sent: `customer_id` and `store_url`. The server takes the
 * customer from the bearer token, because a signature over a value the caller
 * supplied proves only that the caller asked for it. `order_id` is sent but the
 * server drops it unless it belongs to that customer.
 */
const fetchSignedUrl = async (path = null, options = {}) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(props.queryParams)) {
        if (value !== null && value !== undefined && key !== 'customer_id' && key !== 'store_url') {
            params.set(key, value);
        }
    }
    // 🚨 Read from the route, not from queryParams, and read it HERE rather
    // than in TrackOrderDetails.vue — because this file is the one that arrives.
    // `cores/` is re-copied into tenant-assets on every update (StoreUpdateJob
    // step 3c), while `storefront/` is additive-only: a store that already has
    // TrackOrderDetails.vue keeps its own copy for good. So a store on this
    // release runs the new signing call with the old page still sending a bare
    // `order_id`, which the server drops for an anonymous caller — and the guest
    // tracking embed silently goes blank. The order reference is that page's
    // credential; forwarding it here works no matter which copy of the page the
    // store has.
    //
    // T101.808: only for a hook placed on an order page. The server decides the same thing from the
    // hook's own `hook_point` and signs no order for any other hook, so this keeps the page's
    // credential out of the request for the overlay, the footer and the rest rather than relying on it.
    if (route?.params?.ref && !params.has('reference') && ORDER_HOOK_POINT.test(String(props.hook?.hook_point || props.hookPoint || ''))) {
        params.set('reference', route.params.ref);
    }

    if (path) params.set('path', path);

    const res = await storefrontApi.get(
        `/api/v3/storefront/hooks/${props.hook.id}/signed-url?${params.toString()}`,
        { ...options, skipGlobalErrorHandler: true },
    );

    return res.data.url;
};

// Re-sign reads are current-context, bounded and cancellable. They never replay
// an action inside the app. A different shopper/context discards retained frames.
// The overlay lives in the layout and is signed once per visit (see sendRoute):
// a page's order reference is not its context, or every visit to an order,
// invoice or checkout-success page would remount the site-wide app twice.
const appContext = computed(() => JSON.stringify([
    props.hook.id, props.hook.iframe_url, props.hookPoint,
    Object.entries(props.queryParams).sort(([a], [b]) => a.localeCompare(b)),
    props.overlay ? '' : (route.params?.ref || ''),
    customerStore.isLoggedIn ? String(customerStore.customerInfo?.id || '') : 'anonymous',
    // T101.181: confirming a held hook is a new context: its signing starts then (see untilConfirmed).
    props.hook.held ? 'held' : '',
]));
// Main logs a failed signing call by status and body (T101.46); the recovery
// helper turns the same failure into the dialog's retry state, so log first.
// T101.181: a hook remembered from the last visit (`hook.held`) has its box drawn at once but is not yet known to exist: the live
// hook list may have dropped it. Nothing is signed, and no request about it is made, until that list has confirmed it. The
// held load only waits, and ends when it is cancelled: the confirmation changes `appContext` (above), which cancels it and
// starts the real one with its OWN signing deadline. Waiting inside this load instead spent the deadline on the hook list,
// so a list that took 6 s and a signing that took 5 s showed the recovery notice for a live app.
const untilConfirmed = signal => (props.hook.held
    ? new Promise((resolve, reject) => signal?.addEventListener('abort', () => reject(signal.reason), { once: true }))
    : null);
const resolveSignedUrl = async (path = null, options = {}) => {
    try {
        await untilConfirmed(options.signal);
        return await fetchSignedUrl(path, options);
    } catch (caught) {
        const reason = options.signal?.aborted ? options.signal.reason : null;
        // Closing the dialog or changing owner cancels on purpose: not a failure.
        if (reason?.code === 'APP_FRAME_CANCELLED') throw caught;
        // The deadline aborts the request, which axios reports as "canceled";
        // log the timeout itself so it reads as one.
        const error = reason?.code === 'PAYMENT_READ_TIMEOUT' ? reason : caught;
        console.error(`Failed to sign storefront hook [${props.hook.id}]:`, loggableError(error));
        throw caught;
    }
};
const recovery = useAppFrameRecovery({ sign: resolveSignedUrl, contextKey: () => appContext.value, registeredUrl: () => props.hook.iframe_url });
const modal = recovery.modal;
const iframeSrc = computed(() => recovery.inline.url);
// T101.165: the box is held at the iframe's height from the moment this component mounts, not from the moment the signed address
// arrives. The iframe used to be inserted a request later, and everything below it (an account order's "Withdraw my request"
// button) moved down by its height after it had been drawn: a shopper clicked where the button WAS. Measured with the hook
// mounted late: the button at y 1560 moved to 1644 about two seconds after it appeared. Only while signing: a failed hook
// shows its recovery notice, not an empty gap.
const reserveInlineHeight = computed(() => !iframeSrc.value && ['idle', 'signing'].includes(recovery.inline.phase));
const ready = computed(() => ['loaded', 'ready'].includes(recovery.inline.phase));
const bridgeBusy = ref(false), modalCloseButton = ref(null);
const loginUrl = computed(() => '/login?redirect=' + encodeURIComponent(route.fullPath || '/account'));
const buildSrc = () => recovery.loadInline();
let focusTicket = 0, opener = null;
const buildModalUrl = request => {
    focusTicket++;
    if (!modal.isOpen) opener = iframeRef.value;
    return recovery.openModal(request);
};
const closeModal = async () => {
    const wasOpen = modal.isOpen, ticket = ++focusTicket, epoch = recovery.currentEpoch();
    recovery.closeModal();
    await nextTick();
    await new Promise(resolve => typeof requestAnimationFrame === 'function' ? requestAnimationFrame(resolve) : resolve());
    if (!wasOpen || ticket !== focusTicket || modal.isOpen || epoch !== recovery.currentEpoch() || !opener?.isConnected) return;
    const anotherDialog = Array.from(document.querySelectorAll('[role="dialog"],[role="alertdialog"]')).some(el => el.getClientRects?.().length && !el.closest('[hidden],[inert],[aria-hidden="true"]'));
    const active = document.activeElement;
    // Headless UI cannot always restore a cross-origin iframe. Fill that gap
    // only when it left focus on the body or its own hidden dialog, without overriding a newer dialog
    // or a control the shopper has already chosen.
    const visible = target => target?.isConnected && target.getClientRects?.().length && !target.closest?.('[hidden],[inert],[aria-hidden="true"]') && target.getBoundingClientRect?.().width > 0 && target.getBoundingClientRect?.().height > 0;
    const target = visible(opener) ? opener : opener.parentElement?.querySelector('.hook-recovery summary');
    const closingDialog = active?.closest?.('.app-hook-dialog');
    const released = !active || active === document.body || active === document.documentElement || active === modalCloseButton.value || (closingDialog && !closingDialog.getClientRects().length);
    if (!anotherDialog && visible(target) && released) target.focus?.({ preventScroll: true });
};
const problem = slot => ['error', 'auth', 'slow'].includes(slot.phase);
// Differs from #1981 on purpose: that showed the link under every healthy hook
// with a height, i.e. under every product card. Help appears only when the host
// knows of a problem (error / auth / slow), stays through a retry so focus has
// somewhere to land, and while a reload is awaiting confirmation.
const helpPinned = ref(false);
watch(() => recovery.inline.phase, phase => {
    if (problem(recovery.inline)) helpPinned.value = true;
    else if (['idle', 'loaded', 'ready'].includes(phase)) helpPinned.value = false;
}, { immediate: true });
const inlineHelpVisible = computed(() => !props.overlay && (problem(recovery.inline) || recovery.inline.confirmReload || (helpPinned.value && recovery.inline.phase === 'signing')));
// After a deliberate reload the "Loading…" line that held focus goes away. On
// failure the recovery panel puts focus back on its action; on success the
// panel itself goes, so focus moves to the app frame (or the dialog's Close).
let refocusSlot = null;
const reload = slot => { if (!bridgeBusy.value) { refocusSlot = slot; return recovery.requestReload(slot); } };
const confirmReload = slot => { if (!bridgeBusy.value) { refocusSlot = slot; return recovery.confirmReload(slot); } };
const focusLost = () => { const a = document.activeElement; return !a || a === document.body || a === document.documentElement || a.isConnected === false; };
watch([() => recovery.inline.phase, () => modal.phase], () => {
    const slot = refocusSlot;
    if (!slot || slot.phase === 'signing' || slot.phase === 'idle') return;
    refocusSlot = null;
    if (!['loading', 'loaded', 'ready'].includes(slot.phase) || !focusLost()) return;
    const frame = slot === modal ? modalIframeRef.value : iframeRef.value;
    (frame?.isConnected ? frame : slot === modal ? modalCloseButton.value : null)?.focus?.({ preventScroll: true });
}, { flush: 'post' });
const frameLoad = (event, slot, frame) => { if (event.target === frame) recovery.loaded(slot); };
const frameError = (event, slot, frame) => { if (event.target === frame) recovery.failed(slot); };

function trustedFrameMessage(event, frame) {
    const origin = appFrameOrigin(props.hook.iframe_url);
    return !!origin && frame?.contentWindow === event.source && event.origin === origin
        && appFrameOrigin(frame.src || frame.getAttribute?.('src')) === origin;
}

const isValidModalPath = (path) => {
    if (typeof path !== 'string') return false;
    if (!path.startsWith('/')) return false;
    if (/^(javascript|data|vbscript):/i.test(path)) return false;
    if (path.startsWith('//')) return false;
    if (path.includes('..')) return false;
    return true;
};

/**
 * Normalise a height an iframe gave us to a CSS length. Apps send either a
 * number of pixels or an already-formatted string; anything else is rejected,
 * because it would be interpolated straight into a style and take the whole
 * declaration down with it.
 */
const toCssHeight = (value) => {
    if (typeof value === 'number' && Number.isFinite(value)) return `${Math.max(0, value)}px`;
    if (typeof value !== 'string' || value.trim() === '') return null;

    const raw = value.trim();

    // 🚨 A bare number as a string is the single most common shape an app sends,
    // because `String(el.scrollHeight)` produces it. Passing it through unitless
    // yields `height: 520`, which is not a CSS length: the declaration is dropped
    // and the frame keeps whatever height it had. Treat it as pixels, the same as
    // the numeric case above.
    if (/^\d+(?:\.\d+)?$/.test(raw)) return `${raw}px`;

    return raw;
};

// A CSS length, which is what `min()` requires — `auto`, keywords and junk are all
// valid enough for a bare `height:` but poison the whole `min()` expression.
const CSS_LENGTH = /^\d+(?:\.\d+)?(?:px|em|rem|vh|vw|vmin|vmax|%|pt|pc|cm|mm|in|ch|ex|q)$/i;

/**
 * A modal height, held to the viewport cap whatever the app asked for.
 *
 * 🚨 Returns null rather than an expression whenever the value cannot go inside
 * `min()`, so the caller's fallback actually fires. Three shapes get here and all
 * three used to produce broken CSS:
 *
 *   'auto'  → `min(auto, …)`  invalid — and `auto` is the first thing a developer
 *                             reaches for when the content decides the height
 *   0 / '0' → `min(0px, …)`   valid CSS, zero-height modal: worse than invalid,
 *                             because it renders as an empty box with no clue why
 *   '520'   → handled upstream now, but a unitless value must never reach `min()`
 *
 * A modal is a thing the shopper is looking at; there is no useful reading of
 * "zero pixels tall", so a non-positive height means *keep what you had*.
 */
const cappedModalHeight = (value) => {
    const height = toCssHeight(value);

    if (height === null || ! CSS_LENGTH.test(height) || parseFloat(height) <= 0) return null;

    return `min(${height}, ${MODAL_MAX_VIEWPORT_HEIGHT})`;
};

// T101.181: what is remembered is what the app reported on its LAST completed load. A load that completes (hook-ready)
// without the app having reported a height forgets it, so the box follows config.height / the default again next visit.
let heightReportedThisLoad = false;
const applyInlineHeight = (msg) => {
    const height = toCssHeight(msg.height);
    if (height === null) return;
    iframeHeight.value = height;
    heightReportedThisLoad = true;
    // T101.181: the next visit starts the box at this height, so the page does not move when the app reports it again.
    rememberHookHeight(props.hook.id, height);
};

const applyModalHeight = (msg) => {
    const height = cappedModalHeight(msg.height);
    if (height !== null) modal.height = height;
};

const handleMessage = (event) => {
    const msg = event.data;
    if (typeof msg?.type !== 'string' || !msg.type.startsWith('zuc:')) return;

    // zuc:scroll-to-hook is a cross-iframe broadcast: any iframe can request
    // the parent to scroll another hook point into view. Handle it before the
    // source-filter so every mounted instance can claim its matching target.
    if (msg.type === 'zuc:scroll-to-hook') {
        const target = typeof msg.target === 'string' ? msg.target : '';
        const knownSender = Array.from(document.querySelectorAll('iframe[data-hook-id]')).some(frame => !frame.closest?.('[hidden]') && frame.contentWindow === event.source && appFrameOrigin(frame.src) === event.origin);
        if (knownSender && target && target === props.hookPoint && iframeRef.value) {
            iframeRef.value.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        return;
    }

    const fromOwnIframe = trustedFrameMessage(event, iframeRef.value);
    const fromModalIframe = modal.isOpen && trustedFrameMessage(event, modalIframeRef.value);

    // Height messages from the modal must never resize the underlying inline
    // hook — that is why they used to be dropped here. Dropping them also left
    // the modal stuck at whatever height zuc:modal-open guessed, so an app had
    // to hard-code a number and live with dead space or a scrollbar. They are
    // admitted now and routed to the modal instead (see the switch below), which
    // keeps the original guarantee while letting the modal fit its content.
    if (!fromOwnIframe
        && !(fromModalIframe && MODAL_ALLOWED_TYPES.includes(msg.type))) {
        return;
    }

    switch (msg.type) {
        case 'zuc:hook-ready':
            // The modal reporting ready says nothing about the inline hook, so
            // it must not flip `ready` or trigger sendHookStyle() — those belong
            // to the hook's own iframe, which is what styleRef is measured for.
            if (fromModalIframe) {
                recovery.ready(modal);
                applyModalHeight(msg);
                break;
            }

            if (props.overlay) {
                applyOverlayGeometry(msg);
            } else {
                applyInlineHeight(msg);
                if (!heightReportedThisLoad) forgetHookHeight(props.hook.id);
            }
            recovery.ready(recovery.inline);
            // Once the iframe is ready, push the host theme's input style so an
            // embedded <input> matches the surrounding fields (no-op if styleRef
            // is unset or matches nothing).
            sendHookStyle();
            // And where the shopper is, for an overlay app that runs site-wide.
            // Sent here rather than on mount because this is the first moment
            // the iframe is known to be listening. No-op for inline hooks.
            sendRoute();
            break;
        case 'zuc:hook-resize':
            if (fromModalIframe) {
                applyModalHeight(msg);
                break;
            }

            if (props.overlay) {
                applyOverlayGeometry(msg);
            } else {
                applyInlineHeight(msg);
            }
            break;
        case 'zuc:hook-error':
            recovery.failed(fromModalIframe ? modal : recovery.inline, ['session_expired', 'unauthorized'].includes(msg.code) || [401, 419].includes(Number(msg.status)));
            break;
        case 'zuc:set-meta':
            // Forward a single (key, value) into the host form's meta bag. Only
            // string keys and JSON-primitive values are accepted; nested
            // objects/arrays are rejected so an iframe can't smuggle a large or
            // structured payload into a customer record via meta.
            if (typeof msg.key === 'string' && msg.key !== ''
                && (msg.value === null || ['string', 'number', 'boolean'].includes(typeof msg.value))) {
                emit('set-meta', { key: msg.key, value: msg.value });
            }
            break;
        case 'zuc:modal-open':
            if (msg.url && isValidModalPath(msg.url)) {
                const width = toCssHeight(msg.width);
                buildModalUrl({ path: msg.url, title: typeof msg.title === 'string' ? msg.title : iframeTitle.value,
                    width: width && CSS_LENGTH.test(width) && parseFloat(width) > 0 ? width : '600px',
                    height: cappedModalHeight(msg.height) ?? cappedModalHeight('80vh') });
            }
            break;
        case 'zuc:modal-close':
            closeModal();
            break;
        case 'zuc:request-context':
            // Remembered so the totals can be re-sent when they change. Only apps that
            // asked are told: an app that never wanted context is not listening for it,
            // and a message it ignores is still a message it has to receive and discard.
            wantsContext.value = true;
            sendContext();
            break;
        case 'zuc:apply-discount':
            // msg.module MUST equal hook.client_id — prevents an iframe owned by app A
            // from applying a discount under app B's module id. msg.input carries raw
            // user intent only (e.g. { redeem_reward_points: 70 }); any `amount` field
            // is ignored because applyAppDiscount -> CheckoutService::applyDiscount
            // recomputes the dollar amount server-to-server via appService->postData.
            handleApplyDiscount(msg);
            break;
        case 'zuc:remove-discount':
            handleRemoveDiscount(msg);
            break;
        case 'zuc:claim-gift':
            // The gift-with-purchase counterpart of apply-discount, and the same
            // rule for the same reason: msg.module MUST equal hook.client_id, and
            // msg.input carries raw user intent ONLY. There is deliberately no
            // product_id, qty or price in this message — claimAppGift -> the
            // claim-gift relay asks the app server-to-server which products this
            // shopper has earned, and v3 prices them at 0 itself. A message that
            // named a product would be worse than a forged amount: the endpoint
            // behind it is reachable by any shopper holding a guest checkout
            // token, so it would be a self-service free order needing nothing
            // forged at all. See docs/APP_GIFT_ENTITLEMENT_CONTRACT.md.
            handleClaimGift(msg);
            break;
        case 'zuc:fill-address':
            // An app (e.g. Radar autocomplete) pushes a chosen address into the
            // checkout form. msg.module MUST equal hook.client_id (same anti-spoof
            // guard as apply-discount). Prefill only — written to the order store,
            // never auto-submitted or trusted server-side (an address isn't money).
            handleFillAddress(msg);
            break;
    }
};

// Computed-style properties copied from the reference input into the iframe.
// Fixed whitelist — the iframe applies these keys individually, never a raw CSS
// string, so the host can only influence an input's appearance, not inject CSS.
const HOOK_STYLE_PROPS = [
    'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
    'borderStyle', 'borderColor', 'borderRadius',
    'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
    'fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing',
    'color', 'backgroundColor', 'height', 'boxShadow',
];

// Copy the reference input's computed style into the iframe so its embedded
// <input> matches the theme. No-op when styleRef is unset / selector misses.
const sendHookStyle = () => {
    if (!props.styleRef) return;
    let el;
    try {
        el = document.querySelector(props.styleRef);
    } catch {
        return; // invalid selector — ignore
    }
    if (!el) return;

    // Renamed off `computed`, which is now imported from Vue for overlayStyle.
    const computedStyle = window.getComputedStyle(el);
    const style = {};
    for (const prop of HOOK_STYLE_PROPS) {
        const val = computedStyle[prop];
        if (val) style[prop] = val;
    }
    replyToIframe({ type: 'zuc:hook-style', style });
};

// Send a message back to the iframe that originated the request. Using the known
// iframe contentWindow instead of event.source prevents a spoofed recipient.
// Exact origin and captured view/version ownership also prevent a navigated or
// replacement frame from receiving an earlier action's reply.
const captureReply = () => {
    const frame = iframeRef.value, epoch = recovery.currentEpoch(), version = recovery.inline.version;
    const origin = appFrameOrigin(iframeSrc.value);
    return message => {
        if (origin && frame?.isConnected && frame === iframeRef.value && epoch === recovery.currentEpoch() && version === recovery.inline.version) frame.contentWindow?.postMessage(message, origin);
    };
};
const replyToIframe = message => captureReply()(message);

/**
 * Tell an overlay app which page the shopper is on, now and whenever that
 * changes.
 *
 * 🚨 This is a message and not a signed query parameter, and both halves of
 * that are deliberate.
 *
 * Not a query parameter, because the overlay iframe is signed once and mounted
 * once. It is rendered by the storefront layout, not by a page, so it survives
 * every in-app navigation — which is the whole reason it can keep state across
 * a visit. A parameter baked into its `src` would freeze at the landing page
 * and then be quietly wrong for the rest of the visit, which is worse than
 * absent: an app cannot tell a stale answer from a current one.
 *
 * Not signed, because the signature means "the store asserts this" and the
 * route is something the browser knows and the browser is the caller — signing
 * it would prove only that the caller asked for it, the same reason
 * `customer_id` is not in CLIENT_PARAMS. Nothing here is a permission: an app
 * uses it to decide whether to speak, so the worst a forged value buys is a
 * notification on a page the merchant would rather not have had one.
 *
 * Overlay only. An inline hook is mounted by the page it belongs to and
 * unmounted when that page goes, so it already knows where it is.
 */
const sendRoute = () => {
    if (!props.overlay) return;

    replyToIframe({
        type: 'zuc:route',
        path: route.path,
        page_type: pageTypeFor(route.name),
    });
};

/**
 * Re-send on navigation. Watching `route.path` rather than the whole route
 * object: a query-string change (a filter, a tracking parameter) is the same
 * page to every app that asked this question, and re-announcing it would have
 * an app treat one page view as several.
 */
watch(
    () => route.path,
    () => {
        // Only once the app has said it is listening. Before hook-ready the
        // iframe may not have installed its message handler, and a message
        // posted into a window that is not listening is simply lost.
        if (ready.value) sendRoute();
    },
);

/**
 * Cart context, for an app bounding user input or reacting to a threshold.
 *
 * 🚨 No monetary decision is made from any of it: the backend recomputes every
 * discount server-side (`docs/CHECKOUT_SUBTOTAL_TRUST.md`). These are numbers an
 * app may *read* to decide what to say, never ones it may spend.
 */
const wantsContext = ref(false);
watch(appContext, () => {
    wantsContext.value = false;
    heightReportedThisLoad = false;
    iframeHeight.value = startingHookHeight(props.hook);
    overlayHeightPx.value = 0;
});

/**
 * The cart lines, in the same shape as one row of a checkout draft, so an app
 * already parsing drafts needs no second parser for this message.
 *
 * Three fields and no more, deliberately. A cart row also carries translations,
 * sku, weight, tax_class_id, inventory and bundle selections; none of that is
 * needed to count quantities, and a postMessage is the wrong place to widen by
 * accident.
 *
 * `id` keeps the composite `812!9f2c8a…` form a configured or booking product
 * has — that IS the line's identity, here as in a draft. An app that wants the
 * bare product id strips the suffix the way both sides already do
 * (`explode('!', $id)[0]` server-side).
 */
const contextItems = computed(() => (cartStore.items || []).map(item => ({
    id: item.id,
    qty: item.qty,
    finalprice: item.finalprice,
    // T73.1 — this line was granted by a gift campaign, not bought.
    //
    // 🚨 Needed by apps that measure a COUNT, not a total. A gift is priced at 0,
    // so it moves no subtotal and a "spend $50" rule is safe without this — but
    // `item_count` and this list include it, so a "buy 3, get one free" rule would
    // count another campaign's tote as the third item and pay out on a cart of two.
    // An app excludes every is_gift line from its own arithmetic, including gifts
    // it did not create.
    //
    // ⛔ The owning module is deliberately NOT here. Knowing a line is not a
    // purchase is what an app needs; knowing WHICH app granted it would tell every
    // app that asked for context which other campaigns the merchant is running.
    is_gift: item.is_gift === true,
})));

/**
 * Whether this app asked, at registration time, to be told the cart's contents.
 *
 * 🚨 Not a permission the app cannot grant itself — it registers its own hook —
 * but it is what stops the *silent* widening. Before this, `zuc:context` carried
 * a subtotal and a currency; without the flag, every app already sitting at a
 * cart hook point for some unrelated reason would begin receiving the basket's
 * contents the moment the store updated, with nothing asked of anyone.
 *
 * It also puts the decision somewhere a real gate can be added without touching
 * this file or any theme again: `StorefrontHookController::index()` returns
 * `config` and can strip this key for an app the hub has not approved for it,
 * the way `read-customer-pii` gates contact fields.
 */
const wantsCartItems = computed(() => !! props.hook?.config?.wants_cart_items);

/** Cheap change-detector for the lines — see the watch below. */
const contextItemsKey = computed(() => JSON.stringify(contextItems.value));

const sendContext = () => {
    const payload = {
        type: 'zuc:context',
        module: props.hook.client_id,
        subtotal: cartStore.subtotal,
        currency: settingsStore.selectedCurrency,
    };

    // Purely additive: an older iframe ignores the key, and a newer one that
    // never receives it falls back to whatever it does without line data.
    if (wantsCartItems.value) payload.items = contextItems.value;

    replyToIframe(payload);
};

/**
 * Re-send whenever the context changes, to whichever apps asked for it.
 *
 * 🚨 Without this, `zuc:context` is answer-once and silently goes stale. An app
 * that mounts on the cart page, asks, and is told `subtotal: 450` is never told
 * again when the shopper edits a quantity — the page does not remount, so the
 * iframe lives on holding a number that stopped being true. A "spend $50 more
 * for a free gift" banner then counts down from the wrong figure, which is worse
 * than showing nothing: the app cannot tell a stale answer from a current one.
 *
 * Watching the values rather than the cart mutations deliberately. Every path
 * that moves money ends here — a quantity edit, a removed line, an applied
 * coupon, a currency switch — so one watch covers them all, including the ones
 * nobody has thought of yet. Chasing the individual mutations instead would mean
 * a new one silently not reporting, which is the failure this exists to remove.
 *
 * The lines are watched through their own fingerprint rather than left to the
 * subtotal to imply: swapping one product for another at the same price moves no
 * total at all, and an app counting *quantities* would sit on a stale list with
 * no way to tell.
 */
watch(
    () => [cartStore.subtotal, settingsStore.selectedCurrency, contextItemsKey.value],
    () => {
        if (ready.value && wantsContext.value) sendContext();
    },
);

const handleApplyDiscount = async (msg) => {
    const reply = captureReply();
    const module = typeof msg.module === 'string' ? msg.module : '';
    if (!module || module !== props.hook.client_id) {
        reply({ type: 'zuc:discount-applied', ok: false, module, error: 'module_mismatch' });
        return;
    }

    // Apply/remove only make sense during checkout, where a draft exists.
    if (!orderStore.checkoutDraftId) {
        reply({ type: 'zuc:discount-applied', ok: false, module, error: 'no_draft' });
        return;
    }

    const input = msg.input && typeof msg.input === 'object' ? msg.input : {};
    if (bridgeBusy.value || orderStore.paymentInFlight) { reply({ type: 'zuc:discount-applied', ok: false, module, error: 'busy' }); return; }
    bridgeBusy.value = true;
    try {
        const ok = await orderStore.applyAppDiscount(module, input);
        reply({ type: 'zuc:discount-applied', ok, module });
    } catch { reply({ type: 'zuc:discount-applied', ok: false, module, error: 'unconfirmed' }); }
    finally { bridgeBusy.value = false; }
};

const handleRemoveDiscount = async (msg) => {
    const reply = captureReply();
    const module = typeof msg.module === 'string' ? msg.module : '';
    if (!module || module !== props.hook.client_id) {
        reply({ type: 'zuc:discount-removed', ok: false, module, error: 'module_mismatch' });
        return;
    }

    if (!orderStore.checkoutDraftId) {
        reply({ type: 'zuc:discount-removed', ok: false, module, error: 'no_draft' });
        return;
    }

    if (bridgeBusy.value || orderStore.paymentInFlight) { reply({ type: 'zuc:discount-removed', ok: false, module, error: 'busy' }); return; }
    bridgeBusy.value = true;
    try {
        const ok = await orderStore.removeAppDiscount(module);
        reply({ type: 'zuc:discount-removed', ok, module });
    } catch { reply({ type: 'zuc:discount-removed', ok: false, module, error: 'unconfirmed' }); }
    finally { bridgeBusy.value = false; }
};

const handleClaimGift = async (msg) => {
    const reply = captureReply();
    const module = typeof msg.module === 'string' ? msg.module : '';
    if (!module || module !== props.hook.client_id) {
        reply({ type: 'zuc:gift-claimed', ok: false, module, error: 'module_mismatch' });
        return;
    }

    // Same gate as apply-discount: the entitlement is resolved against a checkout
    // draft, and outside checkout there is none. The cart page advertises the gift
    // ("spend $12 more") and claims nothing — see the contract doc for why the
    // relay is not run there.
    if (!orderStore.checkoutDraftId) {
        reply({ type: 'zuc:gift-claimed', ok: false, module, error: 'no_draft' });
        return;
    }

    // Forwarded, not interpreted. Any product_id / qty / price the iframe puts in
    // here rides along to the app's own server, which is free to ignore it; it
    // never reaches a cart write, because v3 takes the product list from the app's
    // signed answer and nothing else.
    const input = msg.input && typeof msg.input === 'object' ? msg.input : {};
    if (bridgeBusy.value || orderStore.paymentInFlight) { reply({ type: 'zuc:gift-claimed', ok: false, module, error: 'busy' }); return; }
    bridgeBusy.value = true;
    try {
        // T101.810: `ok` only says the store took the request. What the cart holds afterwards rides along when the server says
        // it (a store that does not yet send it leaves the keys out, and the app reads `ok` alone as before).
        let answer = {};
        const ok = await orderStore.claimAppGift(module, input, data => { answer = data || {}; });
        const outcome = typeof answer.gift_in_cart === 'boolean'
            ? { gift_in_cart: answer.gift_in_cart, gift_placed: answer.gift_placed === true, gift_reason: typeof answer.gift_reason === 'string' ? answer.gift_reason : null }
            : {};
        reply({ type: 'zuc:gift-claimed', ok, module, ...outcome });
    } catch { reply({ type: 'zuc:gift-claimed', ok: false, module, error: 'unconfirmed' }); }
    finally { bridgeBusy.value = false; }
};

const handleFillAddress = (msg) => {
    const module = typeof msg.module === 'string' ? msg.module : '';
    if (!module || module !== props.hook.client_id) {
        replyToIframe({ type: 'zuc:address-filled', ok: false, module, error: 'module_mismatch' });
        return;
    }

    const address = msg.address && typeof msg.address === 'object' ? msg.address : null;
    if (!address) {
        replyToIframe({ type: 'zuc:address-filled', ok: false, module, error: 'no_address' });
        return;
    }

    // Prefill only — the order store holds it; the checkout Address form maps it
    // into its fields. No backend call (an address isn't money to recompute).
    orderStore.prefillAddress(address);
    replyToIframe({ type: 'zuc:address-filled', ok: true, module });
};

// Lazy inline frames get their finite loading feedback only once visible.
watch([iframeRef, () => recovery.inline.version], ([frame], previous, cleanup) => {
    if (!frame) return;
    if (typeof IntersectionObserver === 'undefined') { recovery.waitForFrame(recovery.inline); return; }
    const observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) { recovery.waitForFrame(recovery.inline); observer.disconnect(); }
    });
    observer.observe(frame); cleanup(() => observer.disconnect());
}, { flush: 'post' });
watch([modalIframeRef, () => modal.isOpen], ([frame, open]) => { if (frame && open) recovery.waitForFrame(modal); }, { flush: 'post' });
onMounted(() => window.addEventListener('message', handleMessage));
onUnmounted(() => { window.removeEventListener('message', handleMessage); recovery.dispose(); });
</script>

<template>
    <!-- 🚨 `allow-popups-to-escape-sandbox` is on all three iframes below, and removing it breaks
         every `target="_blank"` link an app renders. Without it the new tab inherits this sandbox,
         and a sandboxed tab may not load a page whose Cross-Origin-Opener-Policy is anything but
         `unsafe-none` — which every store response is (SecurityHeaders). Chrome shows
         ERR_BLOCKED_BY_RESPONSE; measured on `demo` with the Sales Pop product link, 2026-09-23.
         The iframe itself stays sandboxed; only the tabs it opens are ordinary tabs. -->

    <!-- Inline: sits in the page flow where the hook point is placed. -->
    <div v-if="!overlay" class="app-hook-inline" :style="reserveInlineHeight ? { minHeight: iframeHeight } : null">
        <StorefrontHookRecovery v-if="inlineHelpVisible" :state="recovery.inline" :label="iframeTitle" :login-url="loginUrl" :busy="bridgeBusy" @reload="reload(recovery.inline)" @confirm="confirmReload(recovery.inline)" @cancel="recovery.cancelReload(recovery.inline)" />
        <iframe
            v-if="iframeSrc"
            :key="recovery.inline.version"
            ref="iframeRef"
            :src="iframeSrc"
            @load="frameLoad($event, recovery.inline, iframeRef)"
            @error="frameError($event, recovery.inline, iframeRef)"
            :title="iframeTitle"
            :style="{ height: iframeHeight, width: '100%', border: 'none' }"
            :data-hook-point="hookPoint"
            :data-hook-id="hook.id"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
            loading="lazy"
        ></iframe>
    </div>

    <!-- Floating: a corner-anchored, transparent iframe teleported to the body
         so nothing on the page can clip it or knock it off the viewport. Only
         click-catching while the app has a pop up (see overlayStyle). -->
    <Teleport v-if="overlay" to="body">
        <iframe
            v-if="iframeSrc"
            :key="recovery.inline.version"
            ref="iframeRef"
            :src="iframeSrc"
            @load="frameLoad($event, recovery.inline, iframeRef)"
            @error="frameError($event, recovery.inline, iframeRef)"
            :title="iframeTitle"
            :style="overlayStyle"
            :data-hook-point="hookPoint"
            :data-hook-id="hook.id"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
            loading="lazy"
        ></iframe>
    </Teleport>

    <!-- Retain this same-context frame across accidental dismissal; no hidden
         modal may send actions. A new owner/path or explicit reload clears it. -->
    <Dialog v-if="modal.created" :open="modal.isOpen" :unmount="false" :initial-focus="modalCloseButton" class="app-hook-dialog" @close="closeModal">
        <div class="app-hook-backdrop" aria-hidden="true" />
        <div class="app-hook-dialog-scroll">
            <DialogPanel class="app-hook-dialog-panel" :style="{ maxWidth: modal.width }">
                <header class="app-hook-dialog-header">
                    <DialogTitle as="h2">{{ modal.title || iframeTitle }}</DialogTitle>
                    <button ref="modalCloseButton" type="button" class="app-hook-dialog-close" :aria-label="t('Close app dialog')" @click="closeModal">×</button>
                </header>
                <div class="app-hook-dialog-body">
                    <StorefrontHookRecovery :state="modal" :label="modal.title || iframeTitle" :login-url="loginUrl" :active="modal.isOpen" :busy="bridgeBusy" @reload="reload(modal)" @confirm="confirmReload(modal)" @cancel="recovery.cancelReload(modal)" />
                    <iframe v-if="modal.url" :key="modal.version" ref="modalIframeRef" :src="modal.url" :title="modal.title || iframeTitle" :data-hook-id="hook.id" :style="{ height: modal.height, width: '100%', border: 'none' }" @load="frameLoad($event, modal, modalIframeRef)" @error="frameError($event, modal, modalIframeRef)" sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"></iframe>
                </div>
            </DialogPanel>
        </div>
    </Dialog>
</template>
<style scoped>
.app-hook-inline{min-width:0;max-width:100%}.app-hook-inline>iframe{display:block}.app-hook-status{font-size:14px;line-height:1.6;margin:8px 0;color:var(--ds-ink,#17191c)}.app-hook-dialog{position:relative;z-index:9999;color:var(--ds-ink,#17191c)}.app-hook-backdrop{position:fixed;inset:0;background:rgba(0,0,0,.5)}.app-hook-dialog-scroll{position:fixed;inset:0;overflow-y:auto;display:flex;align-items:center;justify-content:center;padding:16px}.app-hook-dialog-panel{position:relative;display:flex;flex-direction:column;width:100%;min-width:0;max-height:calc(100vh - 32px);max-height:calc(100dvh - 32px);background:var(--ds-white,#fff);border:1px solid var(--ds-line,#ddd);border-radius:12px;box-shadow:0 12px 40px rgba(0,0,0,.25);overflow:hidden}.app-hook-dialog-header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;border-bottom:1px solid var(--ds-line,#ddd);flex-shrink:0}.app-hook-dialog-header h2{font:inherit;font-weight:650;line-height:1.5;margin:0;overflow-wrap:anywhere;min-width:0}.app-hook-dialog-close{display:inline-flex;align-items:center;justify-content:center;width:44px;min-height:44px;flex-shrink:0;border:1px solid var(--ds-edge,#888);border-radius:6px;background:var(--ds-surface,#f5f4f1);color:inherit;font-size:24px;cursor:pointer}.app-hook-dialog-body{overflow:auto;min-height:0;padding:0 16px 16px}.app-hook-dialog :focus-visible{outline:2px solid var(--ds-ink,#17191c);outline-offset:3px}
</style>
