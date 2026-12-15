<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
const props = defineProps({ state: { type: Object, required: true }, label: { type: String, required: true }, loginUrl: String, active: { type: Boolean, default: true }, busy: Boolean });
const emit = defineEmits(['reload', 'confirm', 'cancel']);
const { t } = useI18n();
const problem = computed(() => ['error', 'auth', 'slow'].includes(props.state.phase));
const keep = ref(null), retry = ref(null), status = ref(null);
let alive = true, ticket = 0;
watch(() => props.active, () => { ticket++; });
// The "Loading…" line that took focus is removed when signing ends. If it still
// held focus, hand it to the retry action rather than letting it fall to <body>.
let statusFocused = false;
watch(() => props.state.phase, async (phase, before) => {
    if (before !== 'signing') return;
    const had = statusFocused; statusFocused = false;
    if (!had || !['error', 'auth', 'slow'].includes(phase)) return;
    const current = ticket;
    await nextTick();
    const a = document.activeElement;
    if (alive && current === ticket && props.active && (!a || a === document.body || a === document.documentElement || !a.isConnected) && retry.value?.isConnected) retry.value.focus({ preventScroll: true });
});
onBeforeUnmount(() => { alive = false; ticket++; });
async function action(name) {
    const current = ++ticket;
    emit(name);
    const version = props.state.version;
    await nextTick();
    const target = props.state.confirmReload ? keep.value : props.state.phase === 'signing' ? status.value : retry.value;
    if (alive && current === ticket && props.active && version === props.state.version && target?.isConnected && target.getClientRects().length && !target.closest('[hidden],[inert],[aria-hidden="true"]')) { target.focus({ preventScroll: true }); statusFocused = target === status.value; }
}
</script>
<template>
    <div class="hook-recovery" :data-app-phase="state.phase">
        <p v-if="busy" role="status">{{ t('Finishing the current app action. Do not repeat it while it is being checked.') }}</p>
        <p v-if="state.phase === 'signing'" ref="status" tabindex="-1" role="status">{{ t('Loading') }} {{ label }}…</p>
        <p v-else-if="problem" role="alert">
            <template v-if="state.phase === 'auth'">{{ t('This app may need a fresh sign-in. Keep this page open, sign in in a new tab, then reload the app here.') }}</template>
            <template v-else-if="state.phase === 'slow'">{{ t('This app is taking longer to load. You can wait, or reload it below.') }}</template>
            <template v-else>{{ t('This app could not be opened. Try again, or contact the store.') }}</template>
        </p>
        <details v-if="state.phase !== 'signing'" :open="problem || state.confirmReload">
            <summary>{{ label }} — {{ t('not loading or session expired?') }}</summary>
            <p>{{ t('Reloading opens a fresh app session. If you were submitting something, check its result before repeating that action.') }}</p>
            <div v-if="state.confirmReload" role="group" :aria-label="t('Reload this app?')">
                <p>{{ t('Reload this app? Unsaved changes inside it may be lost. The rest of this page stays as it is.') }}</p>
                <div class="hook-recovery-actions">
                    <button ref="keep" type="button" @click="action('cancel')">{{ t('Keep current app') }}</button>
                    <button type="button" :disabled="busy" @click="action('confirm')">{{ t('Reload app') }}</button>
                </div>
            </div>
            <div v-else class="hook-recovery-actions">
                <button ref="retry" type="button" :disabled="busy" @click="action('reload')">{{ state.url ? t('Reload app') : t('Try again') }}</button>
                <a v-if="state.phase === 'auth'" :href="loginUrl" target="_blank" rel="noopener noreferrer">{{ t('Sign in') }}<span> ({{ t('new tab') }})</span></a>
                <a href="/contact-us" target="_blank" rel="noopener noreferrer">{{ t('Contact us') }}<span> ({{ t('new tab') }})</span></a>
            </div>
        </details>
    </div>
</template>
<style scoped>
.hook-recovery{font:inherit;font-size:14px;line-height:1.6;color:var(--ds-ink,#17191c);overflow-wrap:anywhere;min-width:0;margin:12px 0 16px}
.hook-recovery:has(details[open]),.hook-recovery[data-app-phase="signing"],.hook-recovery[data-app-phase="error"],.hook-recovery[data-app-phase="auth"],.hook-recovery[data-app-phase="slow"]{padding:12px 14px;border:1px solid var(--ds-line,#ddd);border-radius:var(--ds-radius-control,6px);background:var(--ds-surface,#f5f4f1)}
.hook-recovery p{margin:0}.hook-recovery details>p,.hook-recovery [role="group"]{margin-top:12px}.hook-recovery>p+details{margin-top:8px}
.hook-recovery summary{min-height:44px;padding:8px 0;cursor:pointer;text-decoration:underline;text-underline-offset:3px;box-sizing:border-box}
.hook-recovery-actions{display:flex;align-items:center;flex-wrap:wrap;gap:8px 12px;margin:12px 0 0}
.hook-recovery button,.hook-recovery a{display:inline-flex;align-items:center;justify-content:center;min-height:44px;max-width:100%;font:inherit;color:inherit;overflow-wrap:anywhere;white-space:normal;box-sizing:border-box}
.hook-recovery button{border:1px solid var(--ds-edge,#8b8e91);border-radius:6px;padding:8px 12px;background:var(--ds-white,#fff);cursor:pointer}.hook-recovery a{text-decoration:underline;gap:4px}.hook-recovery button:disabled{opacity:.65;cursor:wait}.hook-recovery :focus-visible{outline:2px solid var(--ds-ink,#17191c);outline-offset:3px}
</style>
