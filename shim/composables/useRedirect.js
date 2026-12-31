// composables/useRedirect.js
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { loggableError } from '@/utils/loggableError';

export function useRedirect() {

    const { locale } = useI18n(); // Access the translation function
    const router = useRouter();
    
    /** The route a path leads to in the shopper's language, for a push or a `<router-link :to>`. */
    const localizedRoute = (path, options = {}) => {
        const { query = {} } = options;
        // An explicit empty query on a path containing ?... makes Vue Router discard
        // that path's query. Resolve first so sign-in keeps the exact return context.
        const target = router.resolve(path.startsWith('/') ? path : '/' + path);

        const isDefaultLanguage = locale.value === zucConfig.default_language;

        const alreadyLocalized = target.path === `/${locale.value}` || target.path.startsWith(`/${locale.value}/`);
        const localizedPath = isDefaultLanguage || alreadyLocalized
            ? target.path
            : `/${locale.value}${target.path}`;

        return {
            path: localizedPath,
            query: { ...target.query, ...query },
            hash: options.hash ?? target.hash,
        };
    }

    const redirectTo = (path, options = {}) => {
        const { params = {} } = options;

        return router.push({ ...localizedRoute(path, options), params }).catch((err) => {
            if (err.name !== 'NavigationDuplicated') {
                console.error(loggableError(err));
            }
        });
    }

    return { redirectTo, localizedRoute };
}
