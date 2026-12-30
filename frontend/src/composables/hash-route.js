import { ref } from 'vue';

/** 以網址雜湊值作為路由，可直接部署於任何靜態主機。 */

export const SCREEN_IDS = Object.freeze({
    login: 'login-page',
    student: 'search-page',
    schedule: 'schedule-page',
    favorites: 'favorites-page',
    credits: 'credits-page',
    admin: 'admin-page',
});

const ADMIN_ROUTES = new Set(['admin', 'student']);
const SKIP_LINK_HASH = '#main';

export const hash = ref(location.hash);
export const focusRequests = ref(0);

window.addEventListener('hashchange', () => {
    if (location.hash === SKIP_LINK_HASH) return;
    hash.value = location.hash;
    focusRequests.value += 1;
});

export function resolveRoute(hashValue, profile) {
    if (!profile) return 'login';
    const name = hashValue.slice(1).split('?')[0];
    if (profile.role === 'admin') return ADMIN_ROUTES.has(name) ? name : 'admin';
    return name !== 'login' && Object.hasOwn(SCREEN_IDS, name) ? name : 'student';
}

export function navigate(route) {
    location.hash = `#${route}`;
}
