<script setup>
import { computed, ref, shallowRef } from 'vue';
import { notify, run } from '../../composables/notice.js';
import { isEn, t } from '../../i18n/index.js';
import {
    adminCommitImport,
    adminPreviewImport,
    createImportTemplateXls,
    parseAdminSpreadsheetFile,
} from '../../services/admin-service.mjs';
import { downloadFile } from '../../utils/download.js';
import { loadSpreadsheet } from '../../utils/spreadsheet.js';

const emit = defineEmits(['imported']);

const PREVIEW_LIMIT = 100;
const ACTION_KEYS = {
    insert: 'admin.importActionInsert',
    update: 'admin.importActionUpdate',
    skip: 'admin.importActionSkip',
    error: 'admin.importActionError',
};
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const fileInput = ref(null);
const preview = shallowRef(null);
const committed = ref(false);

const summary = computed(() => preview.value?.summary ?? { total: 0, insert: 0, update: 0, skip: 0, error: 0 });
const rows = computed(() => (preview.value?.rows ?? []).slice(0, PREVIEW_LIMIT));
/** 有錯誤列、沒有可寫入的資料或已匯入過時，不允許確認匯入。 */
const canCommit = computed(() => Boolean(preview.value?.batch?.id)
    && !committed.value
    && summary.value.error === 0
    && summary.value.insert + summary.value.update > 0);

const downloadTemplate = () => run(async () => {
    const bytes = createImportTemplateXls(await loadSpreadsheet());
    const filename = isEn() ? 'course-import-template-32cols.xlsx' : '課程匯入範本-32欄完整欄位.xlsx';
    downloadFile(bytes, filename, XLSX_TYPE);
    notify(t('admin.importTemplateDone'));
});

const runPreview = () => run(async () => {
    const file = fileInput.value.files?.[0];
    if (!file) throw new Error(t('admin.importChooseFirst'));
    const spreadsheet = await loadSpreadsheet();
    const parsed = parseAdminSpreadsheetFile(await file.arrayBuffer(), spreadsheet);
    const { data } = await adminPreviewImport(parsed);
    preview.value = data;
    committed.value = false;
    notify(t('admin.importPreviewDone'));
});

const commit = () => run(async () => {
    const { data } = await adminCommitImport(preview.value.batch.id);
    committed.value = true;
    emit('imported');
    notify(t('admin.importCommitDone', { count: data.applied_count ?? 0 }));
});
</script>

<template>
    <section id="admin-import-panel" class="demo-panel">
        <div class="demo-heading">
            <h2>{{ t('admin.importTitle') }}</h2>
            <button id="import-template-btn" type="button" class="button small" @click="downloadTemplate">{{ t('admin.downloadTemplate') }}</button>
        </div>
        <div class="demo-form">
            <label><span>{{ t('admin.chooseFile') }}</span><input id="import-file-input" ref="fileInput" type="file" accept=".xlsx"></label>
            <div class="demo-actions">
                <button id="import-preview-btn" type="button" class="button" @click="runPreview">{{ t('admin.previewImport') }}</button>
                <button id="import-commit-btn" type="button" class="button primary" :disabled="!canCommit" @click="commit">{{ t('admin.commitImport') }}</button>
            </div>
        </div>
        <p id="import-summary" class="notice" :hidden="!preview">{{ preview ? t('admin.importSummary', summary) : '' }}</p>
        <div id="import-preview-wrap" class="demo-table-wrap" :hidden="!preview">
            <table class="demo-table">
                <thead>
                    <tr>
                        <th scope="col">{{ t('admin.thRow') }}</th>
                        <th scope="col">{{ t('admin.thAction') }}</th>
                        <th scope="col">{{ t('admin.thIdentifier') }}</th>
                        <th scope="col">{{ t('admin.thCourseName') }}</th>
                        <th scope="col">{{ t('admin.thMessage') }}</th>
                    </tr>
                </thead>
                <tbody id="import-preview-rows">
                    <tr v-for="row in rows" :key="row.rowNo">
                        <td>{{ row.rowNo }}</td>
                        <td>
                            <span class="status-pill" :class="row.action === 'error' ? 'failed' : 'passed'">
                                {{ ACTION_KEYS[row.action] ? t(ACTION_KEYS[row.action]) : row.action }}
                            </span>
                        </td>
                        <td>{{ row.courseKey || '—' }}</td>
                        <td>{{ row.payload?.name ?? '—' }}</td>
                        <td>{{ row.errorMessage || t('admin.importValid') }}</td>
                    </tr>
                </tbody>
            </table>
        </div>
    </section>
</template>
