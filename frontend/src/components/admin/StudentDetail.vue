<script setup>
import { reactive, ref, shallowRef, watch } from 'vue';
import { askConfirm } from '../../composables/confirm.js';
import { notify, run } from '../../composables/notice.js';
import { formatNumber, termLabel } from '../../core/format.js';
import { t } from '../../i18n/index.js';
import {
    adminListStudentCompleted,
    adminUpdateStudentProfile,
    adminVoidCompletedCourse,
} from '../../services/admin-service.mjs';
import { departments } from '../../stores/catalog.js';
import RecordDialog from './RecordDialog.vue';
import TranscriptImportDialog from './TranscriptImportDialog.vue';

const props = defineProps({ student: { type: Object, default: null } });
const emit = defineEmits(['profile-saved']);

const profile = reactive({ fullName: '', departmentId: '', year: '', isActive: false });
const records = shallowRef([]);
const editingRecord = shallowRef(null);
const recordOpen = ref(false);
const importOpen = ref(false);

async function loadRecords() {
    const studentId = props.student.id;
    const { data } = await adminListStudentCompleted(studentId);
    if (props.student?.id === studentId) records.value = data ?? [];
}

watch(() => props.student, (student, previous) => {
    if (!student) return;
    Object.assign(profile, {
        fullName: student.full_name || '',
        departmentId: student.department_id || '',
        year: student.admission_year ?? '',
        isActive: Boolean(student.is_active),
    });
    if (student.id !== previous?.id) records.value = [];
    void run(loadRecords);
});

const saveProfile = () => run(async () => {
    const updated = await adminUpdateStudentProfile(props.student.id, {
        full_name: profile.fullName.trim(),
        department_id: profile.departmentId || null,
        clear_department: !profile.departmentId,
        admission_year: profile.year ? Number(profile.year) : null,
        clear_admission_year: !profile.year,
        is_active: profile.isActive,
        version: props.student.version,
    });
    emit('profile-saved', updated.data);
});

function openRecord(record = null) {
    editingRecord.value = record;
    recordOpen.value = true;
}

const onRecordSaved = () => run(async () => {
    const edited = Boolean(editingRecord.value);
    recordOpen.value = false;
    await loadRecords();
    notify(t(edited ? 'admin.recordSavedEdit' : 'admin.recordSavedNew'));
});

const onImported = count => run(async () => {
    importOpen.value = false;
    await loadRecords();
    notify(t('admin.csvImported', { count }));
});

const remove = record => run(async () => {
    const confirmed = await askConfirm(
        t('admin.recordDeleteTitle'),
        t('admin.recordDeleteMsg', { name: record.course_name, term: termLabel(record.semester) }),
        t('common.delete'),
    );
    if (!confirmed) return;
    await adminVoidCompletedCourse(record.id, t('admin.recordDeleteReason'), record.version);
    await loadRecords();
    notify(t('admin.recordDeleted'));
});
</script>

<template>
    <div id="admin-student-detail" :hidden="!student">
        <h3 id="admin-selected-student">
            <template v-if="student">{{ student.account_id ? `${student.account_id} · ` : '' }}{{ student.full_name || '' }}</template>
        </h3>
        <form id="admin-student-profile-form" class="demo-form" @submit.prevent="saveProfile">
            <label><span>{{ t('admin.profileFullName') }}</span><input v-model="profile.fullName" name="full_name" required maxlength="80"></label>
            <label><span>{{ t('admin.studentSearchDept') }}</span>
                <select v-model="profile.departmentId" name="department_id">
                    <option value="">{{ t('admin.noDeptOption') }}</option>
                    <option v-for="dept in departments" :key="dept.id" :value="dept.id">{{ dept.department_code }} {{ dept.department_name }}</option>
                </select>
            </label>
            <label><span>{{ t('admin.studentSearchYear') }}</span><input v-model="profile.year" name="admission_year" type="number" min="90" max="200"></label>
            <label class="check-option"><input v-model="profile.isActive" name="is_active" type="checkbox"><span>{{ t('admin.profileActive') }}</span></label>
            <div class="demo-actions">
                <button type="submit" class="button primary">{{ t('admin.saveProfile') }}</button>
                <button id="admin-add-completed-btn" type="button" class="button" @click="openRecord()">{{ t('admin.addRecord') }}</button>
                <button id="admin-import-transcript-btn" type="button" class="button" @click="importOpen = true">{{ t('admin.importCsv') }}</button>
            </div>
        </form>
        <div class="demo-table-wrap">
            <table class="demo-table">
                <thead>
                    <tr>
                        <th scope="col">{{ t('search.thSemester') }}</th>
                        <th scope="col">{{ t('admin.thCourseCode') }}</th>
                        <th scope="col">{{ t('admin.thTypeCredits') }}</th>
                        <th scope="col">{{ t('admin.recordGrade') }}</th>
                        <th scope="col">{{ t('admin.filterState') }}</th>
                        <th scope="col">{{ t('search.thActions') }}</th>
                    </tr>
                </thead>
                <tbody id="admin-completed-rows">
                    <tr v-if="!records.length"><td colspan="6">{{ t('admin.noRecords') }}</td></tr>
                    <tr v-for="record in records" :key="record.id">
                        <td>{{ termLabel(record.semester) }}</td>
                        <td><strong>{{ record.course_name }}</strong><span class="course-meta">{{ record.course_code }}</span></td>
                        <td>{{ t(record.course_type === 'required' ? 'admin.typeRequired' : 'admin.typeElective') }} · {{ formatNumber(record.credits) }} {{ t('schedule.creditUnit') }}</td>
                        <td>{{ record.grade || '—' }}</td>
                        <td><span class="status-pill" :class="record.status">{{ t(record.status === 'passed' ? 'admin.statusPassed' : 'admin.statusFailed') }}</span></td>
                        <td>
                            <div class="demo-actions">
                                <button class="button small" type="button" @click="openRecord(record)">{{ t('common.edit') }}</button>
                                <button class="button small danger-button" type="button" @click="remove(record)">{{ t('common.delete') }}</button>
                            </div>
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>
        <RecordDialog :open="recordOpen" :record="editingRecord" :student-id="student?.id ?? ''" @close="recordOpen = false" @saved="onRecordSaved" />
        <TranscriptImportDialog :open="importOpen" :student-id="student?.id ?? ''" @close="importOpen = false" @imported="onImported" />
    </div>
</template>
