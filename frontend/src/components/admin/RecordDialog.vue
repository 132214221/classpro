<script setup>
import { reactive, watch } from 'vue';
import { useFormError } from '../../composables/dialog-form.js';
import { t } from '../../i18n/index.js';
import { adminAddCompletedCourse, adminUpdateCompletedCourse } from '../../services/admin-service.mjs';
import BaseDialog from '../common/BaseDialog.vue';

const props = defineProps({
    open: { type: Boolean, required: true },
    record: { type: Object, default: null },
    studentId: { type: String, required: true },
});
const emit = defineEmits(['close', 'saved']);

const CATEGORIES = [
    ['general_required', 'admin.catGeneralReq'],
    ['university_mandatory', 'admin.catUnivMand'],
    ['department_mandatory', 'admin.catDeptMand'],
    ['major_required', 'admin.catMajorReq'],
    ['general_elective', 'admin.catGeneralElec'],
    ['major_elective', 'admin.catMajorElec'],
    ['other', 'admin.catOther'],
];

const form = reactive({});
const { error, attempt } = useFormError();

watch(() => props.open, open => {
    if (!open) return;
    const { record } = props;
    Object.assign(form, {
        semester: record?.semester ?? '1142',
        course_code: record?.course_code ?? '',
        course_name: record?.course_name ?? '',
        credits: record?.credits ?? 2,
        course_type: record?.course_type ?? 'required',
        course_category: record?.course_category ?? 'major_required',
        grade: record?.grade ?? '',
        status: record?.status ?? 'passed',
    });
    error.value = '';
});

const submit = () => attempt(async () => {
    const payload = {
        ...form,
        course_code: form.course_code.trim().toUpperCase(),
        course_name: form.course_name.trim(),
        semester: String(form.semester).trim(),
        credits: Number(form.credits),
        grade: String(form.grade).trim(),
    };
    if (props.record) await adminUpdateCompletedCourse(props.record.id, { ...payload, version: props.record.version });
    else await adminAddCompletedCourse(props.studentId, payload);
    emit('saved');
});
</script>

<template>
    <BaseDialog id="admin-record-dialog" class="form-dialog" aria-labelledby="admin-record-dialog-title" :open="open" @close="emit('close')">
        <form id="admin-record-form" @submit.prevent="submit">
            <div class="dialog-heading">
                <h2 id="admin-record-dialog-title">{{ t(record ? 'admin.recordModalEdit' : 'admin.recordModalAdd') }}</h2>
                <button type="button" data-close-dialog class="button small">{{ t('common.close') }}</button>
            </div>
            <div class="dialog-body">
                <label><span>{{ t('admin.recordTerm') }}</span><input v-model="form.semester" name="semester" required maxlength="4" pattern="[0-9]{3}[12]"></label>
                <label><span>{{ t('search.code') }}</span><input v-model="form.course_code" name="course_code" required maxlength="24"></label>
                <label><span>{{ t('admin.thCourseName') }}</span><input v-model="form.course_name" name="course_name" required maxlength="120"></label>
                <label><span>{{ t('admin.recordCredits') }}</span><input v-model="form.credits" name="credits" type="number" min="0" max="30" step="0.01" required></label>
                <label><span>{{ t('admin.recordType') }}</span>
                    <select v-model="form.course_type" name="course_type">
                        <option value="required">{{ t('admin.typeRequired') }}</option>
                        <option value="elective">{{ t('admin.typeElective') }}</option>
                    </select>
                </label>
                <label><span>{{ t('admin.recordCategory') }}</span>
                    <select v-model="form.course_category" name="course_category">
                        <option v-for="[value, label] in CATEGORIES" :key="value" :value="value">{{ t(label) }}</option>
                    </select>
                </label>
                <label><span>{{ t('admin.recordGrade') }}</span><input v-model="form.grade" name="grade" maxlength="20"></label>
                <label><span>{{ t('admin.filterState') }}</span>
                    <select v-model="form.status" name="status">
                        <option value="passed">{{ t('admin.statusPassed') }}</option>
                        <option value="failed">{{ t('admin.statusFailed') }}</option>
                    </select>
                </label>
                <p id="admin-record-error" class="notice danger" role="alert" :hidden="!error">{{ error }}</p>
            </div>
            <div class="dialog-actions">
                <button type="button" class="button" data-close-dialog>{{ t('common.cancel') }}</button>
                <button type="submit" class="button primary">{{ t('common.save') }}</button>
            </div>
        </form>
    </BaseDialog>
</template>
