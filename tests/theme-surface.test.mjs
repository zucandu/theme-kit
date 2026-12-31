import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';

// Every name a theme imports from an `@/...` module must be exported by the matching shim.
// Build alone cannot say so: a missing module fails first, and a missing export only
// shows once every module resolves. Point ZUC_THEME_DIR at a copy of the default theme
// (Storefront.vue + storefront/); without one the test skips.
const SHIM = fileURLToPath(new URL('../shim', import.meta.url));
const themeDir = resolve(process.env.ZUC_THEME_DIR || fileURLToPath(new URL('../theme', import.meta.url)));
const CORES = fileURLToPath(new URL('../runtime/cores', import.meta.url));
const present = existsSync(join(themeDir, 'Storefront.vue')) && existsSync(join(themeDir, 'storefront'));

/** The shim file behind an `@/...` import, written with or without its extension. */
const shimFile = mod => (mod.endsWith('.js') ? [''] : ['.js', '/index.js']).map(s => join(SHIM, mod.slice(2) + s)).find(existsSync);

async function walk(dir, out = []) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) await walk(path, out);
        else if (/\.(vue|js)$/.test(entry.name)) out.push(path);
    }
    return out;
}

/** @returns {Map<string, Map<string, string[]>>} module -> imported name -> files */
async function importedNames() {
    const found = new Map();
    // The kit's own cores/ are platform components the theme mounts, so what they import counts too.
    const files = [join(themeDir, 'Storefront.vue'), ...await walk(join(themeDir, 'storefront')), ...await walk(CORES)];
    for (const file of files) {
        const source = await readFile(file, 'utf8');
        for (const [, clause, mod] of source.matchAll(/import\s+([^;'"]+?)\s+from\s+['"](@\/[^'"]+)['"]/g)) {
            const names = found.get(mod) ?? new Map();
            found.set(mod, names);
            const add = name => names.set(name, [...(names.get(name) ?? []), file.startsWith(themeDir) ? file.slice(themeDir.length + 1) : 'runtime/cores/' + file.split(/[\\/]/).pop()]);
            const braces = clause.match(/\{([^}]*)\}/);
            if (braces) for (const part of braces[1].split(',')) { const n = part.trim().split(/\s+as\s+/)[0]; if (n) add(n); }
            const head = clause.replace(/\{[^}]*\}/, '').replace(/,/g, ' ').trim();
            if (head && !head.startsWith('* as')) add('default');
        }
    }
    return found;
}

test('every name the theme imports from @/ is exported by the shim', { skip: !present && 'no theme folder (set ZUC_THEME_DIR)' }, async () => {
    const server = await createServer({
        configFile: false, appType: 'custom', optimizeDeps: { noDiscovery: true },
        server: { middlewareMode: true, hmr: false, watch: null },
        resolve: { alias: [
            { find: '@storefront-plugins', replacement: fileURLToPath(new URL('../runtime/plugins-stub', import.meta.url)) },
            { find: '@', replacement: SHIM },
        ] },
    });
    const problems = [];
    // A few shim modules reach for the browser at load time (the router behind the stores); a stub window is enough to read their exports.
    const hadWindow = 'window' in globalThis;
    if (!hadWindow) {
        const location = { pathname: '/', search: '', hash: '', href: 'http://localhost/', origin: 'http://localhost' };
        globalThis.location = location;
        const storage = { getItem: () => null, setItem() {}, removeItem() {} };
        globalThis.localStorage = globalThis.sessionStorage = storage;
        globalThis.window = { location, localStorage: storage, sessionStorage: storage, history: { state: null, replaceState() {}, pushState() {} }, addEventListener() {}, removeEventListener() {} };
    }
    try {
        for (const [mod, names] of await importedNames()) {
            const file = shimFile(mod);
            if (!file) { problems.push(`${mod}: no shim module`); continue; }
            let exported;
            try { exported = await server.ssrLoadModule(file); } catch (e) { problems.push(`${mod}: does not load (${e.message})`); continue; }
            for (const [name, users] of names) {
                if (!(name in exported)) problems.push(`${mod}: missing export ${name} (used in ${users[0]})`);
            }
        }
    } finally {
        if (!hadWindow) { delete globalThis.window; delete globalThis.location; delete globalThis.localStorage; delete globalThis.sessionStorage; }
        await server.close();
    }
    assert.deepEqual(problems, []);
});

// A store member a theme reads that the shim store lacks is `undefined` at run time, not an error: a price prints as
// "___" because `displayRate` is missing, a flow never offers its button. Check `const s = useXStore()` call sites.
// Read by the default theme but defined by no v3 store either (both reads are optional: `?.id`, `?? 'en'`).
const NOT_IN_V3 = new Set(['useListingStore.listingObject', 'useSettingsStore.locale']);

test('every store member the theme and the cores read exists on the shim store', { skip: !present && 'no theme folder (set ZUC_THEME_DIR)' }, async () => {
    const { createPinia, setActivePinia } = await import('pinia');
    const server = await createServer({
        configFile: false, appType: 'custom', optimizeDeps: { noDiscovery: true },
        server: { middlewareMode: true, hmr: false, watch: null },
        resolve: { alias: [
            { find: '@storefront-plugins', replacement: fileURLToPath(new URL('../runtime/plugins-stub', import.meta.url)) },
            { find: '@', replacement: SHIM },
        ] },
    });
    const hadWindow = 'window' in globalThis;
    if (!hadWindow) {
        const location = { pathname: '/', search: '', hash: '', href: 'http://localhost/', origin: 'http://localhost' };
        globalThis.location = location;
        const storage = { getItem: () => null, setItem() {}, removeItem() {} };
        globalThis.localStorage = globalThis.sessionStorage = storage;
        globalThis.window = { location, localStorage: storage, sessionStorage: storage, history: { state: null, replaceState() {}, pushState() {} }, addEventListener() {}, removeEventListener() {} };
    }
    const problems = [];
    try {
        setActivePinia(createPinia());
        const stores = new Map();
        const files = [join(themeDir, 'Storefront.vue'), ...await walk(join(themeDir, 'storefront')), ...await walk(CORES)];
        for (const file of files) {
            const source = await readFile(file, 'utf8');
            const where = file.startsWith(themeDir) ? file.slice(themeDir.length + 1) : 'runtime/cores/' + file.split(/[\\/]/).pop();
            const factories = new Map();
            for (const [, names, mod] of source.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"](@\/stores\/[^'"]+)['"]/g)) {
                for (const n of names.split(',').map(s => s.trim().split(/\s+as\s+/)[0]).filter(Boolean)) factories.set(n, mod);
            }
            for (const [factory, mod] of factories) {
                const members = new Set();
                const call = `${factory}\\s*\\(\\s*\\)`;
                for (const m of source.matchAll(new RegExp(String.raw`(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*${call}`, 'g'))) {
                    for (const u of source.matchAll(new RegExp(String.raw`(?<![\w$.])${m[1]}\.([A-Za-z_$][\w$]*)`, 'g'))) members.add(u[1]);
                    for (const r of source.matchAll(new RegExp(String.raw`const\s*\{([^}]*)\}\s*=\s*storeToRefs\(\s*${m[1]}\s*\)`, 'g'))) {
                        for (const n of r[1].split(',').map(s => s.trim().split(/[\s:]/)[0]).filter(Boolean)) members.add(n);
                    }
                }
                for (const m of source.matchAll(new RegExp(String.raw`const\s*\{([^}]*)\}\s*=\s*${call}`, 'g'))) {
                    for (const n of m[1].split(',').map(s => s.trim().split(/[\s:]/)[0]).filter(Boolean)) members.add(n);
                }
                if (!stores.has(mod)) {
                    const loaded = await server.ssrLoadModule(shimFile(mod));
                    stores.set(mod, loaded);
                }
                const store = stores.get(mod)[factory]();
                for (const name of members) if (!(name in store) && !NOT_IN_V3.has(factory + '.' + name)) problems.push(`${mod}: ${factory}() has no ${name} (read in ${where})`);
            }
        }
    } finally {
        if (!hadWindow) { delete globalThis.window; delete globalThis.location; delete globalThis.localStorage; delete globalThis.sessionStorage; }
        await server.close();
    }
    assert.deepEqual(problems, []);
});

// `const { localizedRoute } = useRedirect()` builds fine when the shim returns no such member, then throws in the browser.
// The composables need a running app to call, so this reads their source: the name has to be in it.
test('every member the theme takes from a composable is in the shim', { skip: !present && 'no theme folder (set ZUC_THEME_DIR)' }, async () => {
    const problems = [];
    for (const file of [join(themeDir, 'Storefront.vue'), ...await walk(join(themeDir, 'storefront')), ...await walk(CORES)]) {
        const source = await readFile(file, 'utf8');
        for (const [, names, mod] of source.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"](@\/composables\/[^'"]+)['"]/g)) {
            const shim = shimFile(mod);
            if (!shim) continue; // reported by the first test
            const shimSource = await readFile(shim, 'utf8');
            for (const composable of names.split(',').map(n => n.trim()).filter(Boolean)) {
                for (const [, members] of source.matchAll(new RegExp(String.raw`const\s*\{([^}]*)\}\s*=\s*${composable}\s*\(`, 'g'))) {
                    for (const name of members.replace(/\/\/.*$/gm, '').split(',').map(m => m.trim().split(/[\s:=]/)[0]).filter(Boolean)) {
                        if (!new RegExp(String.raw`(?<![\w$])${name.replace('$', '\\$')}(?![\w$])`).test(shimSource)) problems.push(`${mod}: ${composable}() has no ${name} (used in ${file.split(/[\\/]/).pop()})`);
                    }
                }
            }
        }
    }
    assert.deepEqual(problems, []);
});
