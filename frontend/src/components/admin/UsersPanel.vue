<script setup>
import { reactive, ref, shallowRef, watch } from 'vue';
import { useUserList } from '../../composables/admin-user-list.js';
import { filterFormHandlers } from '../../composables/filter-form.js';
import { run } from '../../composables/notice.js';
import { t } from '../../i18n/index.js';
import { ADMIN_PAGE_SIZE, loadAuditPage } from '../../stores/admin.js';
import TablePager from '../common/TablePager.vue';
import AuditLog from './AuditLog.vue';

const props = defineProps({ active: { type: Boolean, required: true } });

const emptyFilters = () => ({ q: '', role: '', isActive: '' });
const filters = reactive(emptyFilters());
const list = useUserList(() => ({ q: filters.q.trim(), role: filters.role, isActive: filters.isActive }));
const { page, rows, total } = list;
const filterHandlers = filterFormHandlers(list.search);

const auditPage = ref(1);
const audit = shallowRef({ items: [], total: 0 });

async function loadAudit() {
    audit.value = await loadAuditPage(auditPage.value);
}

function goToAuditPage(next) {
    auditPage.value = next;
    void run(loadAudit);
}

watch(() => props.active, active => {
    if (active) void run(() => Promise.all([list.load(), loadAudit()]));
}, { immediate: true });

function reset() {
    Object.assign(filters, emptyFilters());
    list.search();
}
</script>

<template>
    <section id="admin-users-panel" class="demo-panel">
        <div class="demo-heading"><h2>{{ t('admin.usersTitle') }}</h2></div>
        <form id="admin-user-search-form" class="demo-form admin-search-grid" role="search" v-on="filterHandlers" @submit.prevent="list.search()">
            <label><span>{{ t('admin.userSearchQ') }}</span><input id="admin-user-search-q" v-model="filters.q" type="search" maxlength="120"></label>
            <label><span>{{ t('admin.userSearchRole') }}</span>
                <select id="admin-user-search-role" v-model="filters.role">
                    <option value="">{{ t('common.all') }}</option>
                    <option value="student">{{ t('role.student') }}</option>
                    <option value="admin">{{ t('role.admin') }}</option>
                </select>
            </label>
            <label><span>{{ t('admin.studentSearchStatus') }}</span>
                <select id="admin-user-search-active" v-model="filters.isActive">
                    <option value="">{{ t('common.all') }}</option>
                    <option value="true">{{ t('common.active') }}</option>
                    <option value="false">{{ t('common.inactive') }}</option>
                </select>
            </label>
            <div class="demo-actions">
                <button type="submit" class="button primary">{{ t('common.search') }}</button>
                <button id="admin-user-search-reset" type="button" class="button" @click="reset">{{ t('common.reset') }}</button>
            </div>
        </form>
        <div class="demo-table-wrap">
            <table class="demo-table">
                <thead>
                    <tr>
                        <th scope="col">{{ t('admin.thAccount') }}</th>
                        <th scope="col">{{ t('admin.thName') }}</th>
                        <th scope="col">{{ t('admin.thRole') }}</th>
                        <th scope="col">{{ t('admin.filterState') }}</th>
                    </tr>
                </thead>
                <tbody id="admin-all-users-rows">
                    <tr v-if="!rows.length"><td colspan="4">{{ t('admin.noUsers') }}</td></tr>
                    <tr v-for="user in rows" :key="user.id">
                        <td>{{ user.account_id || '—' }}</td>
                        <td>{{ user.full_name || '—' }}</td>
                        <td><span class="role-tag" :class="{ admin: user.role === 'admin' }">{{ t(user.role === 'admin' ? 'role.admin' : 'role.student') }}</span></td>
                        <td>{{ t(user.is_active ? 'common.active' : 'common.inactive') }}</td>
                    </tr>
                </tbody>
            </table>
        </div>
        <TablePager id-prefix="admin-user" :page="page" :page-size="ADMIN_PAGE_SIZE" :total="total" :count="rows.length" @update:page="list.goToPage" />
        <AuditLog :page="auditPage" :logs="audit.items" :total="audit.total" @update:page="goToAuditPage" />
    </section>
</template>
