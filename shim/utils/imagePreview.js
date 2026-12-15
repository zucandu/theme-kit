export const NO_IMAGE_URL = '/storage/store/no-image.png';

const source = value => String(value?.src ?? value ?? '').trim();
export const isNoImage = value => /(^|\/)no-image\.png([?#]|$)/.test(source(value));

export function thumbUrl(value, size) {
    const path = source(value);
    if (!path || isNoImage(path)) return NO_IMAGE_URL;
    if (/^(https?:|data:image\/|blob:|\/\/)/i.test(path)) return path;
    const dir = String(size ?? '').replace(/^\/+|\/+$/g, '');
    return '/storage/' + (dir ? dir + '/' : '') + path.replace(/^\/?(storage\/)?/, '');
}
