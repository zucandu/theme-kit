// What the platform remembers about an app embed's height between visits. The kit has no apps, so nothing is remembered
// and an embed always starts at its registered height.
export const startingHookHeight = hook => hook?.config?.height || '60px';
export const rememberHookHeight = () => {};
export const forgetHookHeight = () => {};
