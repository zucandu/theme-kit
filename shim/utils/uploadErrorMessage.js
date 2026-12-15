// The sentence an upload box shows for a refused file. The kit has no upload route, so this only shapes what a theme passes in.
export function uploadErrorMessage(response, xhr, t) {
    if (response && typeof response === 'object') {
        if (typeof response.message === 'string' && response.message.trim()) return t(response.message);
        const first = Object.values(response.errors ?? {}).flat().find(m => typeof m === 'string' && m.trim());
        if (first) return t(first);
    }
    if (xhr?.status === 413) return t('That file is too large for the server. Please choose a smaller one.');
    if (xhr && xhr.status === 0) return t('Network connection failed');
    if (typeof response === 'string' && response.trim() && !response.trim().startsWith('<') && !xhr) return response;
    return t('The file could not be uploaded.');
}

export function showUploadErrorInPreview(file, message) {
    const slot = file?.previewElement?.querySelector('[data-dz-errormessage]');
    if (slot) slot.textContent = message;
}
