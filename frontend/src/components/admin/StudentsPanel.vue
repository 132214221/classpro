<script setup>
import { reactive, ref, shallowRef, watch } from 'vue';
import { useUserList } from '../../composables/admin-user-list.js';
import { filterFormHandlers } from '../../composables/filter-form.js';
import { notify, run } from '../../composables/notice.js';
import { t } from '../../i18n/index.js';
import { ADMIN_PAGE_SIZE, invalidateAdminData } from '../../stores/admin.js';
import { departments } from '../../stores/catalog.js';
import TablePager from '../common/TablePager.vue';
import CreateStudentDialog from './CreateStudentDialog.vue';
import StudentDetail from './StudentDetail.vue';

const props = defineProps({ active: { type: Boolean, required: true } });

const emptyFilters = () => ({ q: '', departmentId: '', year: '', isActive: '' });
const filters = reactive(emptyFilters());
const list = useUserList(() => ({
    q: filters.q.trim(),
    role: 'student',
    departmentId: filters.departmentId,
    admissionYear: String(filters.year).trim() ? Number(filters.year) : null,
    isActive: filters.isActive,
}));
const { page, rows, total } = list;
const filterHandlers = filterFormHandlers(list.search);
const selected = shallowRef(null);
const createOpen = ref(false);

watch(() => props.active, active => { if (active) void run(list.load); }, { immediate: true });

function reset() {
    Object.assign(filters, emptyFilters());
    list.search();
}

async function refresh() {
    invalidateAdminData({ users: true });
    await list.load({ force: true });
}

const onCreated = () => run(async () => {
    createOpen.value = false;
    await refresh();
    notify(t('admin.studentCreated'));
});

const onProfileSaved = updated => run(async () => {
    selected.value = { ...selected.value, ...updated };
    await refresh();
    notify(t('admin.profileUpdated'));
});

const departmentText = user => (user.departments
    ? `${user.departments.department_code} ${user.departments.department_name}`
    : t('admin.deptUnset'));
const yearText = user => (user.admission_year ? `${user.admission_year}${t('admin.yearSuffix')}` : t('admin.yearUnset'));
</script>

<template>
    <section id="admin-students-panel" class="demo-panel">
        <div class="demo-heading">
            <h2>{{ t('admin.studentsTitle') }}</h2>
            <button id="admin-create-student-btn" type="button" class="button primary" @click="createOpen = true">{{ t('admin.createStudent') }}</button>
        </div>
        <form id="admin-student-search-form" class="demo-form admin-search-grid" role="search" v-on="filterHandlers" @submit.prevent="list.search()">
            <label><span>{{ t('admin.studentSearchQ') }}</span><input id="admin-student-search-q" v-model="filters.q" type="search" maxlength="120"></label>
            <label><span>{{ t('admin.studentSearchDept') }}</span>
                <select id="admin-student-search-dept" v-model="filters.departmentId">
                    <option value="">{{ t('search.allDepartments') }}</option>
                    <option v-for="dept in departments" :key="dept.id" :value="dept.id">{{ dept.department_code }} {{ dept.department_name }}</option>
                </select>
            </label>
            <label><span>{{ t('admin.studentSearchYear') }}</span><input id="admin-student-search-year" v-model="filters.year" type="number" min="90" max="200"></label>
            <label><span>{{ t('admin.studentSearchStatus') }}</span>
                <select id="admin-student-search-active" v-model="filters.isActive">
                    <option value="">{{ t('common.all') }}</option>
                    <option value="true">{{ t('common.active') }}</option>
                    <option value="false">{{ t('common.inactive') }}</option>
                </select>
            </label>
            <div class="demo-actions">
                <button type="submit" class="button primary">{{ t('common.search') }}</button>
                <button id="admin-student-search-reset" type="button" class="button" @click="reset">{{ t('common.reset') }}</button>
            </div>
        </form>
        <div class="demo-table-wrap">
            <table class="demo-table">
                <thead>
                    <tr>
                        <th scope="col">{{ t('admin.thStudentId') }}</th>
                        <th scope="col">{{ t('admin.thName') }}</th>
                        <th scope="col">{{ t('admin.thDeptYear') }}</th>
                        <th scope="col">{{ t('admin.filterState') }}</th>
                        <th scope="col">{{ t('search.thActions') }}</th>
                    </tr>
                </thead>
                <tbody id="admin-student-rows">
                    <tr v-if="!rows.length"><td colspan="5">{{ t('admin.noStudents') }}</td></tr>
                    <tr v-for="user in rows" :key="user.id">
                        <td>{{ user.account_id || '—' }}</td>
                        <td>{{ user.full_name || '—' }}</td>
                        <td>{{ departmentText(user) }} / {{ yearText(user) }}</td>
                        <td><span class="status-pill" :class="user.is_active ? 'passed' : 'failed'">{{ t(user.is_active ? 'common.active' : 'common.inactive') }}</span></td>
                        <td><button class="button small primary" type="button" @click="selected = { ...user }">{{ t('admin.manageRecords') }}</button></td>
                    </tr>
                </tbody>
            </table>
        </div>
        <TablePager id-prefix="admin-student" :page="page" :page-size="ADMIN_PAGE_SIZE" :total="total" :count="rows.length" @update:page="list.goToPage" />
        <StudentDetail :student="selected" @profile-saved="onProfileSaved" />
        <CreateStudentDialog :open="createOpen" @close="createOpen = false" @created="onCreated" />
    </section>
</template>
