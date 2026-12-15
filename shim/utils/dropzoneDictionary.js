// Dropzone's own `{{token}}` placeholders stay out of translation keys; a translation that is empty or throws falls back to English.
// A missing key comes back as the key itself, `{filesize}` unexpanded: that too falls back, or the box prints the braces.
export function safeDropzoneText(resolve, fallback, { paramNames = [] } = {}) {
    try {
        const message = resolve();
        if (typeof message !== 'string' || !message.trim()) return fallback;
        const bare = message.replace(/\{\{[^}]+\}\}/g, '');
        return paramNames.some(p => bare.includes(`{${p}}`)) ? fallback : message;
    } catch {
        return fallback;
    }
}

export function dropzoneDictionary(t) {
    const text = (key, fallback, params) => safeDropzoneText(() => t(key, params), fallback, { paramNames: Object.keys(params ?? {}) });
    return {
        dictInvalidFileType: text("You can't upload files of this type.", "You can't upload files of this type."),
        dictFileTooBig: text('File is too big ({filesize}MiB). Max filesize: {maxFilesize}MiB.',
            'File is too big ({{filesize}}MiB). Max filesize: {{maxFilesize}}MiB.', { filesize: '{{filesize}}', maxFilesize: '{{maxFilesize}}' }),
        dictResponseError: text('Server responded with {statusCode} code.', 'Server responded with {{statusCode}} code.', { statusCode: '{{statusCode}}' }),
        dictMaxFilesExceeded: text('You can not upload any more files.', 'You can not upload any more files.'),
        dictCancelUpload: text('Cancel upload', 'Cancel upload'),
        dictRemoveFile: text('Remove', 'Remove'),
    };
}
