<script setup>
import { reactive, ref, watch } from 'vue';
import { useFormError } from '../../composables/dialog-form.js';
import { t } from '../../i18n/index.js';
import { adminCreateStudentAccount } from '../../services/admin-service.mjs';
import { departments } from '../../stores/catalog.js';
import { assertCsrfToken, issueCsrfToken } from '../../utils/csrf.js';
import BaseDialog from '../common/BaseDialog.vue';

const props = defineProps({ open: { type: Boolean, required: true } });
const emit = defineEmits(['close', 'created']);

const emptyForm = () => ({ accountId: '', fullName: '', password: '', departmentCode: '', year: '' });
const form = reactive(emptyForm());
const csrfToken = ref('');
const { error, attempt } = useFormError();

watch(() => props.open, open => {
    // 關閉時一併清除，初始密碼不留在記憶體與欄位中
    Object.assign(form, emptyForm());
    error.value = '';
    if (open) csrfToken.value = issueCsrfToken();
});

const submit = () => attempt(async () => {
    assertCsrfToken(csrfToken.value);
    await adminCreateStudentAccount({
        account_id: form.accountId.trim(),
        full_name: form.fullName.trim(),
        password: form.password,
        department_code: form.departmentCode || null,
        admission_year: form.year ? Number(form.year) : null,
    });
    emit('created');
});
</script>

<template>
    <BaseDialog id="admin-create-student-dialog" class="form-dialog" aria-labelledby="admin-create-student-title" :open="open" @close="emit('close')">
        <form id="admin-create-student-form" method="post" autocomplete="off" @submit.prevent="submit">
            <input type="hidden" name="csrf_token" :value="csrfToken">
            <div class="dialog-heading">
                <h2 id="admin-create-student-title">{{ t('admin.studentAccountTitle') }}</h2>
                <button type="button" data-close-dialog class="button small">{{ t('common.close') }}</button>
            </div>
            <div class="dialog-body">
                <label><span>{{ t('admin.thStudentId') }}</span><input v-model="form.accountId" name="account_id" required maxlength="32" pattern="[A-Za-z0-9_.\-]{4,32}"></label>
                <label><span>{{ t('admin.profileFullName') }}</span><input v-model="form.fullName" name="full_name" required maxlength="80"></label>
                <label><span>{{ t('admin.initialPassword') }}</span><input v-model="form.password" name="password" type="password" required minlength="8" maxlength="128" autocomplete="new-password"></label>
                <label><span>{{ t('admin.studentSearchDept') }}</span>
                    <select v-model="form.departmentCode" name="department_code">
                        <option value="">{{ t('admin.noDeptOption') }}</option>
                        <option v-for="dept in departments" :key="dept.id" :value="dept.department_code">{{ dept.department_code }} {{ dept.department_name }}</option>
                    </select>
                </label>
                <label><span>{{ t('admin.studentSearchYear') }}</span><input v-model="form.year" name="admission_year" type="number" min="90" max="200"></label>
                <p id="admin-create-student-error" class="notice danger" role="alert" :hidden="!error">{{ error }}</p>
            </div>
            <div class="dialog-actions">
                <button type="button" class="button" data-close-dialog>{{ t('common.cancel') }}</button>
                <button type="submit" class="button primary">{{ t('admin.createAccountBtn') }}</button>
            </div>
        </form>
    </BaseDialog>
</template>
