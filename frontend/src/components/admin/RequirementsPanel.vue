<script setup>
import { ref, shallowRef, watch } from 'vue';
import { notify, run } from '../../composables/notice.js';
import { formatNumber } from '../../core/format.js';
import { t } from '../../i18n/index.js';
import { invalidateAdminData, loadRequirements } from '../../stores/admin.js';
import { departments } from '../../stores/catalog.js';
import RequirementDialog from './RequirementDialog.vue';

const props = defineProps({ active: { type: Boolean, required: true } });

const departmentFilter = ref('');
const rows = shallowRef([]);
const editing = shallowRef(null);
const dialogOpen = ref(false);

async function load({ force = false } = {}) {
    const departmentId = departmentFilter.value;
    const data = await loadRequirements(departmentId, force);
    if (departmentId === departmentFilter.value) rows.value = data;
}

watch(() => props.active, active => { if (active) void run(load); }, { immediate: true });

function openDialog(requirement = null) {
    editing.value = requirement;
    dialogOpen.value = true;
}

const onSaved = () => run(async () => {
    dialogOpen.value = false;
    invalidateAdminData({ requirements: true });
    await load({ force: true });
    notify(t('admin.reqSaved'));
});

const departmentText = row => (row.departments
    ? `${row.departments.department_code} ${row.departments.department_name}`
    : row.department_id);
</script>

<template>
    <section id="admin-requirements-panel" class="demo-panel">
        <div class="demo-heading">
            <h2>{{ t('admin.reqTitle') }}</h2>
            <div class="demo-actions">
                <select id="admin-req-dept-filter" v-model="departmentFilter" :aria-label="t('admin.filterReqDeptAria')" @change="run(load)">
                    <option value="">{{ t('admin.noDeptOption') }}</option>
                    <option v-for="dept in departments" :key="dept.id" :value="dept.id">{{ dept.department_code }} {{ dept.department_name }}</option>
                </select>
                <button id="admin-new-req-btn" type="button" class="button primary" @click="openDialog()">{{ t('admin.newReq') }}</button>
            </div>
        </div>
        <div class="demo-table-wrap">
            <table class="demo-table">
                <thead>
                    <tr>
                        <th scope="col">{{ t('search.department') }}</th>
                        <th scope="col">{{ t('admin.thYear') }}</th>
                        <th scope="col">{{ t('admin.thTotalCredits') }}</th>
                        <th scope="col">{{ t('admin.thMandElec') }}</th>
                        <th scope="col">{{ t('admin.thNote') }}</th>
                        <th scope="col">{{ t('search.thActions') }}</th>
                    </tr>
                </thead>
                <tbody id="admin-req-rows">
                    <tr v-if="!rows.length"><td colspan="6">{{ t('admin.noReqs') }}</td></tr>
                    <tr v-for="row in rows" :key="row.id">
                        <td>{{ departmentText(row) }}</td>
                        <td>{{ row.admission_year }}{{ t('admin.acadYearSuffix') }}</td>
                        <td>{{ formatNumber(row.required_total) }}</td>
                        <td>{{ formatNumber(row.required_mandatory) }} / {{ formatNumber(row.required_elective) }}</td>
                        <td>{{ row.rule_note || '—' }}</td>
                        <td><button class="button small" type="button" @click="openDialog(row)">{{ t('common.edit') }}</button></td>
                    </tr>
                </tbody>
            </table>
        </div>
        <RequirementDialog :open="dialogOpen" :requirement="editing" @close="dialogOpen = false" @saved="onSaved" />
    </section>
</template>
