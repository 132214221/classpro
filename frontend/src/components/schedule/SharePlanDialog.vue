<script setup>
import { notify, run } from '../../composables/notice.js';
import { t } from '../../i18n/index.js';
import { downloadFile } from '../../utils/download.js';
import BaseDialog from '../common/BaseDialog.vue';

const props = defineProps({ shared: { type: Object, default: null } });
defineEmits(['close']);

const copy = () => run(async () => {
    await navigator.clipboard.writeText(props.shared.json);
    notify(t('schedule.copiedShare'));
});

function download() {
    const { semester, name, json } = props.shared;
    downloadFile(json, `${semester}-${name}.classpro.json`, 'application/json;charset=utf-8');
    notify(t('schedule.downloadedShare'));
}
</script>

<template>
    <BaseDialog id="share-plan-dialog" class="form-dialog" aria-labelledby="share-plan-dialog-title" :open="Boolean(shared)" @close="$emit('close')">
        <div class="dialog-heading">
            <h2 id="share-plan-dialog-title">{{ t('schedule.shareTitle') }}</h2>
            <button type="button" data-close-dialog class="button small">{{ t('common.close') }}</button>
        </div>
        <div class="dialog-body">
            <label><span>{{ t('schedule.shareJsonLabel') }}</span><textarea id="share-plan-json" rows="9" readonly :value="shared?.json ?? ''" /></label>
        </div>
        <div class="dialog-actions">
            <button id="share-plan-copy" type="button" class="button" @click="copy">{{ t('schedule.copyShare') }}</button>
            <button id="share-plan-download" type="button" class="button primary" @click="download">{{ t('schedule.downloadShare') }}</button>
        </div>
    </BaseDialog>
</template>
