import { adminListAuditLogs, adminListGraduationRequirements, adminListUsers } from '../services/admin-service.mjs';

export const ADMIN_PAGE_SIZE = 20;
const LIST_TTL_MS = 60_000;
const AUDIT_TTL_MS = 20_000;
/** 帳號總數在此上限內時整批載入，之後的查詢與分頁都在本機完成。 */
const FULL_DIRECTORY_LIMIT = 1000;

let directory = null;
let directoryRequest = null;
const userPages = new Map();
const requirementLists = new Map();
const auditPages = new Map();

async function cached(cache, key, ttl, force, load) {
    const entry = cache.get(key);
    if (!force && entry && Date.now() - entry.at <= ttl) return entry.value;
    const value = await load();
    cache.set(key, { value, at: Date.now() });
    return value;
}

const toPage = response => {
    const items = response.data ?? [];
    return { items, total: Number(response.meta?.total ?? items.length) };
};

export const hasUsersDirectory = () => Boolean(directory);

/** 回傳完整帳號清單；超過上限時回傳 null，改用伺服器分頁。 */
export function loadUsersDirectory(force = false) {
    if (directory && !force) return Promise.resolve(directory);
    if (directoryRequest && !force) return directoryRequest;
    const request = adminListUsers({ page: 1, pageSize: FULL_DIRECTORY_LIMIT }).then(response => {
        const { items, total } = toPage(response);
        directory = total <= items.length ? items : null;
        return directory;
    }).finally(() => {
        if (directoryRequest === request) directoryRequest = null;
    });
    directoryRequest = request;
    return request;
}

export function queryUsers(params, force = false) {
    return cached(userPages, JSON.stringify(params), LIST_TTL_MS, force, async () => toPage(await adminListUsers(params)));
}

export function loadRequirements(departmentId = '', force = false) {
    return cached(requirementLists, departmentId, LIST_TTL_MS, force,
        async () => (await adminListGraduationRequirements(departmentId)).data ?? []);
}

export function loadAuditPage(page, force = false) {
    return cached(auditPages, page, AUDIT_TTL_MS, force,
        async () => toPage(await adminListAuditLogs(page, ADMIN_PAGE_SIZE)));
}

export function prefetchAdminData() {
    return Promise.allSettled([loadUsersDirectory(), loadRequirements(), loadAuditPage(1)]);
}

/** 寫入資料後清除受影響的快取；稽核紀錄一律更新。 */
export function invalidateAdminData({ users = false, requirements = false } = {}) {
    if (users) {
        directory = null;
        userPages.clear();
    }
    if (requirements) requirementLists.clear();
    auditPages.clear();
}

export function resetAdminData() {
    directory = null;
    directoryRequest = null;
    userPages.clear();
    requirementLists.clear();
    auditPages.clear();
}
