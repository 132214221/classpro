import { computed, reactive, ref, shallowRef } from 'vue';
import { buildCourseSearchKey, filterAdminCourses } from '../core/admin-rules.js';
import {
    adminArchiveCourse,
    adminGetCourseById,
    adminListCourses,
    adminListCoursesCompact,
} from '../services/admin-service.mjs';
import { getAdminCompactCache, setAdminCompactCache } from '../services/catalog-service.mjs';
import { ADMIN_PAGE_SIZE } from '../stores/admin.js';
import { catalog, ensureOptions, invalidateCatalog, semesters } from '../stores/catalog.js';
import { run } from './notice.js';

const SEARCH_DEBOUNCE_MS = 250;
const QUERY_TTL_MS = 60_000;

const withSearchKey = items => (items ?? []).map(item => (item._search ? item : { ...item, _search: buildCourseSearchKey(item) }));

/**
 * 管理端課程清單：優先載入精簡目錄並在本機篩選分頁；
 * 後端不支援時（501／404）改用伺服器分頁查詢。
 */
export function useAdminCatalog() {
    const filters = reactive({ q: '', semester: '', state: '' });
    const page = ref(1);
    const rows = shallowRef([]);
    const total = ref(0);
    const compact = shallowRef(null);
    let compactSupported = true;
    let compactRequest = null;
    let controller = null;
    let timer;
    const queryCache = new Map();
    const fullCourses = new Map();

    const semesterOptions = computed(() => {
        if (semesters.value.length) return semesters.value;
        return [...new Set((compact.value ?? []).map(course => course.semester))].sort().reverse();
    });

    function resetCache() {
        compact.value = null;
        compactRequest = null;
        queryCache.clear();
        fullCourses.clear();
    }

    function applyLocalFilter() {
        const filtered = filterAdminCourses(compact.value ?? [], { ...filters, q: filters.q.trim() });
        total.value = filtered.length;
        page.value = Math.min(page.value, Math.max(1, Math.ceil(total.value / ADMIN_PAGE_SIZE)));
        const start = (page.value - 1) * ADMIN_PAGE_SIZE;
        rows.value = filtered.slice(start, start + ADMIN_PAGE_SIZE);
    }

    async function fetchCompact(force) {
        const expected = catalog.options?.catalogRevision ?? null;
        if (!force && expected) {
            const stored = await getAdminCompactCache(expected);
            if (stored?.items) return withSearchKey(stored.items);
        }
        const response = await adminListCoursesCompact();
        const items = response.data ?? [];
        if (items.length) void setAdminCompactCache(response.meta?.catalogRevision ?? expected ?? 1, items);
        return withSearchKey(items);
    }

    function loadCompact(force) {
        if (compactRequest && !force) return compactRequest;
        const request = fetchCompact(force).then(items => {
            compact.value = items;
        }).finally(() => {
            if (compactRequest === request) compactRequest = null;
        });
        compactRequest = request;
        return request;
    }

    async function queryServer(force) {
        controller?.abort();
        const current = new AbortController();
        controller = current;
        const params = { ...filters, q: filters.q.trim(), page: page.value, pageSize: ADMIN_PAGE_SIZE };
        const key = JSON.stringify(params);
        let entry = queryCache.get(key);
        if (force || !entry || Date.now() - entry.at > QUERY_TTL_MS) {
            try {
                const response = await adminListCourses(params, current.signal);
                if (controller !== current) return;
                const items = response.data ?? [];
                entry = { items, total: response.meta?.total ?? items.length, at: Date.now() };
                queryCache.set(key, entry);
            } catch (error) {
                if (error?.name === 'AbortError') return;
                throw error;
            }
        }
        rows.value = entry.items;
        total.value = entry.total;
    }

    async function reload({ force = false } = {}) {
        clearTimeout(timer);
        if (compactSupported) {
            try {
                if (!compact.value || force) await loadCompact(force);
                applyLocalFilter();
                return;
            } catch (error) {
                if (error?.status !== 501 && error?.status !== 404) throw error;
                compactSupported = false;
            }
        }
        await queryServer(force);
    }

    const isLocal = () => compactSupported && Boolean(compact.value);

    function refilter({ debounce = false } = {}) {
        page.value = 1;
        clearTimeout(timer);
        if (isLocal()) applyLocalFilter();
        else if (debounce) timer = setTimeout(() => void run(reload), SEARCH_DEBOUNCE_MS);
        else void run(reload);
    }

    function goToPage(next) {
        page.value = next;
        if (isLocal()) applyLocalFilter();
        else void run(reload);
    }

    /** 課程目錄已異動：清除本機快取、重新取得選項與清單。 */
    async function refreshAfterChange() {
        resetCache();
        invalidateCatalog();
        await ensureOptions();
        await reload({ force: true });
    }

    async function loadFullCourse(course) {
        if (course.course_meetings !== undefined) return course;
        const key = `${course.id}:${course.version ?? 1}`;
        if (!fullCourses.has(key)) {
            const { data } = await adminGetCourseById(course.id);
            if (!data) return null;
            fullCourses.set(key, data);
        }
        return fullCourses.get(key);
    }

    async function setArchived(course, archived) {
        await adminArchiveCourse(course.id, archived, course.version);
        await refreshAfterChange();
    }

    return {
        filters, page, rows, total, semesterOptions,
        reload, refilter, goToPage, refreshAfterChange, loadFullCourse, setArchived,
    };
}
