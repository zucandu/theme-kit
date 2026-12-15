// Like the kit router, allow inspecting checkout without a live stock check.
export const useCheckoutStepGuard = () => ({ blockIfNotReady: () => false });
