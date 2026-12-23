Stub for the `@storefront-plugins` alias.

Storefront plugin addons are installed per store, so a theme has to render with
none present. `runtime/router.js` globs `addons/*.vue` and `account/*.vue` here; both
folders stay empty on purpose, and an empty glob yields zero extra routes —
the same state a freshly provisioned store is in.

Drop a `.vue` file into either folder to preview how a theme behaves once a
store installs an app that adds a page.

For account pages, a matching file in the theme's storefront/plugins/account
folder replaces the stub. For example, add account/MyDrums.vue here to simulate
an installed My Drums page. Without the stub, the theme file adds no route.
The preview uses AccountOverview.vue when present, otherwise /account opens
the orders list. AccountSubscriptions.vue supplies the optional subscriptions
route. Previewing a route does not create data for its API.
