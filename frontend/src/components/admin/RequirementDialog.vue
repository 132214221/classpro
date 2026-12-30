<script setup>
import { reactive, watch } from 'vue';
import { useFormError } from '../../composables/dialog-form.js';
import { t } from '../../i18n/index.js';
import {
    adminCreateGraduationRequirement,
    adminUpdateGraduationRequirement,
} from '../../services/admin-service.mjs';
import { departments } from '../../stores/catalog.js';
import BaseDialog from '../common/BaseDialog.vue';

const props = defineProps({
    open: { type: Boolean, required: true },
    requirement: { type: Object, default: null },
});
const emit = defineEmits(['close', 'saved']);

const NUMBER_FIELDS = [
    ['required_total', 'admin.reqTotal', 1, true],
    ['required_mandatory', 'admin.reqMand', 0, true],
    ['required_elective', 'admin.reqElec', 0, true],
    ['required_general', 'admin.reqGeneral', 0, false],
];
const POLICIES = [
    ['highest_credits_latest', 'admin.reqPolicyHighest'],
    ['latest_passed', 'admin.reqPolicyLatest'],
    ['first_passed', 'admin.reqPolicyFirst'],
];

const form = reactive({});
const { error, attempt } = useFormError();

watch(() => props.open, open => {
    if (!open) return;
    const { requirement } = props;
    Object.assign(form, {
        department_id: requirement?.department_id ?? departments.value[0]?.id ?? '',
        admission_year: requirement?.admission_year ?? 114,
        required_total: requirement?.required_total ?? 128,
        required_mandatory: requirement?.required_mandatory ?? 76,
        required_elective: requirement?.required_elective ?? 52,
        required_general: requirement?.required_general ?? '',
        retake_policy: requirement?.retake_policy ?? 'highest_credits_latest',
        rule_note: requirement?.rule_note ?? '',
    });
    error.value = '';
});

const submit = () => attempt(async () => {
    const payload = {
        required_total: Number(form.required_total),
        required_mandatory: Number(form.required_mandatory),
        required_elective: Number(form.required_elective),
        required_general: form.required_general === '' ? null : Number(form.required_general),
        retake_policy: form.retake_policy,
        rule_note: form.rule_note.trim(),
    };
    if (props.requirement) {
        await adminUpdateGraduationRequirement(props.requirement.id, { ...payload, version: props.requirement.version });
    } else {
        await adminCreateGraduationRequirement({
            ...payload,
            department_id: form.department_id,
            admission_year: Number(form.admission_year),
        });
    }
    emit('saved');
});
</script>

<template>
    <BaseDialog id="admin-req-dialog" class="form-dialog" aria-labelledby="admin-req-dialog-title" :open="open" @close="emit('close')">
        <form id="admin-req-form" @submit.prevent="submit">
            <div class="dialog-heading">
                <h2 id="admin-req-dialog-title">{{ t(requirement ? 'admin.editReq' : 'admin.newReq') }}</h2>
                <button type="button" data-close-dialog class="button small">{{ t('common.close') }}</button>
            </div>
            <div class="dialog-body">
                <label><span>{{ t('admin.studentSearchDept') }}</span>
                    <select v-model="form.department_id" name="department_id" required :disabled="Boolean(requirement)">
                        <option v-for="dept in departments" :key="dept.id" :value="dept.id">{{ dept.department_code }} {{ dept.department_name }}</option>
                    </select>
                </label>
                <label><span>{{ t('admin.studentSearchYear') }}</span><input v-model="form.admission_year" name="admission_year" type="number" min="90" max="200" required :readonly="Boolean(requirement)"></label>
                <label v-for="[name, label, min, required] in NUMBER_FIELDS" :key="name">
                    <span>{{ t(label) }}</span><input v-model="form[name]" :name="name" type="number" :min="min" max="300" step="0.01" :required="required">
                </label>
                <label><span>{{ t('admin.reqPolicy') }}</span>
                    <select v-model="form.retake_policy" name="retake_policy">
                        <option v-for="[value, label] in POLICIES" :key="value" :value="value">{{ t(label) }}</option>
                    </select>
                </label>
                <label><span>{{ t('admin.thNote') }}</span><input v-model="form.rule_note" name="rule_note" maxlength="500"></label>
                <p id="admin-req-error" class="notice danger" role="alert" tabindex="-1" :hidden="!error">{{ error }}</p>
            </div>
            <div class="dialog-actions">
                <button type="button" class="button" data-close-dialog>{{ t('common.cancel') }}</button>
                <button type="submit" class="button primary">{{ t('common.save') }}</button>
            </div>
        </form>
    </BaseDialog>
</template>
