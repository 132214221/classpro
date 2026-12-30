<script setup>
import { ref, watch } from 'vue';
import { useFormError } from '../../composables/dialog-form.js';
import { t } from '../../i18n/index.js';
import { adminAddCompletedCourse, parseTranscriptCsv } from '../../services/admin-service.mjs';
import BaseDialog from '../common/BaseDialog.vue';

const props = defineProps({
    open: { type: Boolean, required: true },
    studentId: { type: String, required: true },
});
const emit = defineEmits(['close', 'imported']);

const text = ref('');
const { error, attempt } = useFormError();

watch(() => props.open, open => {
    if (!open) return;
    text.value = '';
    error.value = '';
});

const submit = () => attempt(async () => {
    const rows = parseTranscriptCsv(text.value);
    for (const row of rows) {
        await adminAddCompletedCourse(props.studentId, row);
    }
    emit('imported', rows.length);
});
</script>

<template>
    <BaseDialog id="admin-import-transcript-dialog" class="form-dialog" aria-labelledby="admin-transcript-csv-title" :open="open" @close="emit('close')">
        <form id="admin-transcript-csv-form" @submit.prevent="submit">
            <div class="dialog-heading">
                <h2 id="admin-transcript-csv-title">{{ t('admin.csvTitle') }}</h2>
                <button type="button" data-close-dialog class="button small">{{ t('common.close') }}</button>
            </div>
            <div class="dialog-body">
                <p class="field-help">{{ t('admin.csvHint') }}</p>
                <label><span>{{ t('admin.csvContent') }}</span><textarea id="admin-transcript-csv-text" v-model="text" rows="8" required /></label>
                <p id="admin-transcript-csv-error" class="notice danger" role="alert" :hidden="!error">{{ error }}</p>
            </div>
            <div class="dialog-actions">
                <button type="button" class="button" data-close-dialog>{{ t('common.cancel') }}</button>
                <button type="submit" class="button primary">{{ t('admin.csvSubmit') }}</button>
            </div>
        </form>
    </BaseDialog>
</template>
