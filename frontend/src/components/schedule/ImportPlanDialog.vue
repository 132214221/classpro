<script setup>
import { ref, watch } from 'vue';
import { notify } from '../../composables/notice.js';
import { termLabel } from '../../core/format.js';
import { validatePlanName } from '../../core/schedule-logic.mjs';
import { parseTimetableShare } from '../../core/timetable-share.mjs';
import { t } from '../../i18n/index.js';
import { importPlan } from '../../stores/planner.js';
import BaseDialog from '../common/BaseDialog.vue';

const props = defineProps({ open: { type: Boolean, default: false } });
const emit = defineEmits(['close']);

const json = ref('');
const name = ref('');
const preview = ref('');
const error = ref('');
const fileInput = ref(null);

watch(() => props.open, open => {
    if (!open) return;
    json.value = '';
    name.value = '';
    preview.value = '';
    error.value = '';
    if (fileInput.value) fileInput.value.value = '';
});

/** 解析分享代碼並顯示預覽；名稱空白時帶入原課表名稱。 */
function updatePreview() {
    preview.value = '';
    error.value = '';
    const raw = json.value.trim();
    if (!raw) return;
    try {
        const parsed = parseTimetableShare(raw);
        if (!name.value.trim()) name.value = parsed.name;
        preview.value = t('schedule.importPreview', { term: termLabel(parsed.semester), count: parsed.items.length });
    } catch (failure) {
        error.value = failure.message;
    }
}

async function onFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    json.value = await file.text();
    name.value = '';
    updatePreview();
}

function summarize(result, parsed) {
    if (!result?.skipped?.length) {
        return t('schedule.importSuccess', { count: result?.importedCount ?? parsed.items.length });
    }
    return t('schedule.importPartial', {
        count: result.importedCount ?? 0,
        skipped: result.skipped.length,
        reasons: result.skipped.map(item => `${item.identifier}(${item.reason})`).join('、'),
    });
}

async function submit() {
    error.value = '';
    try {
        const parsed = parseTimetableShare(json.value);
        const planName = validatePlanName(name.value || parsed.name);
        const result = await importPlan({ name: planName, semester: parsed.semester, items: parsed.items });
        emit('close');
        notify(summarize(result, parsed));
    } catch (failure) {
        error.value = failure.message;
    }
}
</script>

<template>
    <BaseDialog id="import-plan-dialog" class="form-dialog" aria-labelledby="import-plan-dialog-title" :open="open" @close="emit('close')">
        <form id="import-plan-form" @submit.prevent="submit">
            <div class="dialog-heading">
                <h2 id="import-plan-dialog-title">{{ t('schedule.importTitle') }}</h2>
                <button type="button" data-close-dialog class="button small">{{ t('common.close') }}</button>
            </div>
            <div class="dialog-body">
                <label><span>{{ t('schedule.importFile') }}</span><input id="import-plan-file" ref="fileInput" type="file" accept=".json,application/json" @change="onFile"></label>
                <label><span>{{ t('schedule.importText') }}</span><textarea id="import-plan-json" v-model="json" rows="6" required @input="updatePreview" /></label>
                <label><span>{{ t('schedule.importPlanName') }}</span><input id="import-plan-name" v-model="name" required maxlength="60" autocomplete="off"></label>
                <p id="import-plan-preview" class="notice" :hidden="!preview">{{ preview }}</p>
                <p id="import-plan-error" class="notice danger" role="alert" :hidden="!error">{{ error }}</p>
            </div>
            <div class="dialog-actions">
                <button type="button" class="button" data-close-dialog>{{ t('common.cancel') }}</button>
                <button id="import-plan-submit" type="submit" class="button primary">{{ t('schedule.importSubmit') }}</button>
            </div>
        </form>
    </BaseDialog>
</template>
