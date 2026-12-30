import { ref, shallowRef } from 'vue';
import { filterUsers } from '../core/admin-rules.js';
import { ADMIN_PAGE_SIZE, hasUsersDirectory, loadUsersDirectory, queryUsers } from '../stores/admin.js';
import { run } from './notice.js';

const SEARCH_DEBOUNCE_MS = 250;

/** 帳號清單的查詢與分頁（學生頁與帳號頁共用）。toQuery 回傳目前的篩選條件。 */
export function useUserList(toQuery) {
    const page = ref(1);
    const rows = shallowRef([]);
    const total = ref(0);
    let timer;

    async function load({ force = false } = {}) {
        const query = toQuery();
        const directory = await loadUsersDirectory(force);
        if (directory) {
            const filtered = filterUsers(directory, query);
            total.value = filtered.length;
            page.value = Math.min(page.value, Math.max(1, Math.ceil(total.value / ADMIN_PAGE_SIZE)));
            const start = (page.value - 1) * ADMIN_PAGE_SIZE;
            rows.value = filtered.slice(start, start + ADMIN_PAGE_SIZE);
            return;
        }
        const result = await queryUsers({ ...query, page: page.value, pageSize: ADMIN_PAGE_SIZE }, force);
        rows.value = result.items;
        total.value = result.total;
    }

    function search({ debounce = false } = {}) {
        page.value = 1;
        clearTimeout(timer);
        if (debounce && !hasUsersDirectory()) timer = setTimeout(() => void run(load), SEARCH_DEBOUNCE_MS);
        else void run(load);
    }

    function goToPage(next) {
        page.value = next;
        void run(load);
    }

    return { page, rows, total, load, search, goToPage };
}
