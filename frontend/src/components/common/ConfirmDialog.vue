<script setup>
import { confirmState, settleConfirm } from '../../composables/confirm.js';
import { t } from '../../i18n/index.js';
import BaseDialog from './BaseDialog.vue';

function onClose() {
    if (confirmState.open) settleConfirm(false);
}
</script>

<template>
    <BaseDialog id="confirm-dialog" class="form-dialog" aria-labelledby="confirm-dialog-title" :open="confirmState.open" @close="onClose">
        <div class="dialog-heading">
            <h2 id="confirm-dialog-title">{{ confirmState.title || t('common.confirmTitle') }}</h2>
            <button type="button" data-close-dialog class="button small">{{ t('common.close') }}</button>
        </div>
        <div class="dialog-body"><p id="confirm-dialog-message">{{ confirmState.message }}</p></div>
        <div class="dialog-actions">
            <button type="button" class="button" data-close-dialog>{{ t('common.cancel') }}</button>
            <button id="confirm-dialog-ok" type="button" class="button primary danger-button" @click="settleConfirm(true)">
                {{ confirmState.confirmLabel || t('common.confirm') }}
            </button>
        </div>
    </BaseDialog>
</template>
