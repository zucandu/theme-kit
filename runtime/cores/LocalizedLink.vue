<script setup>
import { fallbackHref } from '@/utils/storefrontSearchLocale.js';
import { computed } from 'vue';
import { useSettingsStore } from '@/stores/settings'
const settingsStore = useSettingsStore();
const props = defineProps({
    to: {
        type: [String, Object],
        required: true
    },
    slugLocale: String,
    label: {
        type: String,
        default: 'Click here'
    }
});

// Utility function to normalize the path
const normalizePath = (path) => {
    if (typeof path === 'string') {
        // Process string paths
        return `/${path.replace(/^\/+|\/+$/g, '').replace(/\/+/g, '/')}`;
    } else if (typeof path === 'object' && path !== null) {
        // Process route objects
        if (path.path) {
            // Normalize the `path` property in the route object
            path.path = `/${path.path.replace(/^\/+|\/+$/g, '').replace(/\/+/g, '/')}`;
        }
        // Return the modified route object
        return path;
    } else {
        // Handle invalid `path` inputs
        console.warn('LocalizeLink: Expected a string or object for "path", but received:', path);
        return '/'; // Return a default fallback
    }
};

const fallbackLink = computed(() => props.slugLocale
    ? fallbackHref(props.to, props.slugLocale, settingsStore.selectedLanguage, zucConfig.default_language)
    : null);

const computedTo = computed(() => {
    const languagePrefix = settingsStore.languagePrefix;

    if (typeof props.to === 'string') {
        // `normalizePath()` already guarantees exactly one leading slash, so the prefix is
        // concatenated as-is. Adding another `/` for a `to` that lacked one produced `//path`,
        // which a browser reads as a PROTOCOL-RELATIVE url — `//shop-now` resolves to
        // `http://shop-now/`, a different host — so a merchant-entered banner link without a
        // leading slash sent the customer off the store entirely.
        return `${languagePrefix}${normalizePath(props.to)}`;
    } else if (typeof props.to === 'object' && props.to !== null) {
        // Handle object-based routes
        if (props.to.path) {
            // Normalize the `path` in the route object
            const normalizedPath = normalizePath(props.to.path);
            return {
                ...props.to,
                path: `${languagePrefix}${normalizedPath}`
            };
        }
        console.warn('Route object is missing "path" property:', props.to);
        return '/'; // Default fallback
    } else {
        console.warn('Unexpected "to" type:', props.to);
        return '/'; // Default fallback
    }
});


</script>

<template>
    <a v-if="fallbackLink" :href="fallbackLink"><slot>{{ label }}</slot></a>
    <router-link v-else :to="computedTo">
        <slot>{{ label }}</slot>
    </router-link>
</template>