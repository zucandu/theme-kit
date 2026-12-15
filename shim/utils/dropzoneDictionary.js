// Dropzone's own `{{token}}` placeholders stay out of translation keys; a translation that is empty or throws falls back to English.
export function safeDropzoneText(resolve, fallback) {
    try {
        const message = resolve();
        return typeof message === 'string' && message.trim() ? message : fallback;
    } catch {
        return fallback;
    }
}

export function dropzoneDictionary(t) {
    const text = (key, fallback, params) => safeDropzoneText(() => t(key, params), fallback);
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
