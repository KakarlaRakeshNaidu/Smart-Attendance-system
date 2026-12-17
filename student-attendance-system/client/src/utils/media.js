// Uploaded photos are served by the API under /uploads and require the HttpOnly media cookie.
// Same-origin setups (Vite dev proxy, nginx container) use a relative URL. When VITE_API_URL points
// at another host, photos load from that host (set MEDIA_COOKIE_SAMESITE=none on the API).
function apiOrigin() {
    const explicit = import.meta.env.VITE_MEDIA_ORIGIN;
    if (explicit) return explicit.replace(/\/+$/, '');
    const api = import.meta.env.VITE_API_URL || '';
    return /^https?:\/\//i.test(api) ? new URL(api).origin : '';
}
const ORIGIN = apiOrigin();

export function mediaUrl(path) {
    if (!path || typeof path !== 'string') return null;
    if (/^(https?:|data:|blob:)/i.test(path)) return path;
    return ORIGIN + (path.startsWith('/') ? path : '/' + path);
}
