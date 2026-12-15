import { reactive } from 'vue';

export function appFrameOrigin(value) {
    try {
        const url = new URL(value);
        return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.origin : '';
    } catch { return ''; }
}

// The kit has no installed apps (`useStorefrontIframeHooks` is always empty), so no embed ever asks for a signed URL.
// This keeps the shape the hook component reads, idle and inert.
export function useAppFrameRecovery() {
    const make = () => reactive({ url: '', phase: 'idle', version: 0, confirmReload: false });
    const modal = Object.assign(make(), { created: false, isOpen: false, path: '', title: '', width: '600px', height: '80vh' });
    const noop = () => {};
    return {
        inline: make(), modal, currentEpoch: () => 0,
        loadInline: noop, openModal: noop, closeModal: noop, requestReload: noop, confirmReload: noop, cancelReload: noop,
        loaded: noop, failed: noop, ready: noop, waitForFrame: noop, dispose: noop,
    };
}
