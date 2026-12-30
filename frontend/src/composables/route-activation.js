import { computed, watch } from 'vue';
import { session } from '../stores/session.js';
import { hash, resolveRoute } from './hash-route.js';
import { run } from './notice.js';

export const activeRoute = computed(() => resolveRoute(hash.value, session.profile));

/** 使用者已登入且進入指定頁面時執行載入流程。 */
export function useRouteActivation(name, handler) {
    watch(
        () => Boolean(session.profile) && activeRoute.value === name,
        active => { if (active) void run(handler); },
        { immediate: true },
    );
}
