<script setup>
import { reactive, ref, watch } from 'vue';
import { notify } from '../../composables/notice.js';
import { t } from '../../i18n/index.js';
import { changeOwnPassword } from '../../services/auth-service.mjs';
import { session } from '../../stores/session.js';
import { assertCsrfToken, issueCsrfToken } from '../../utils/csrf.js';
import BaseDialog from '../common/BaseDialog.vue';

const props = defineProps({ open: { type: Boolean, default: false } });
const emit = defineEmits(['close']);

const emptyForm = () => ({ current: '', next: '', confirm: '' });
const form = reactive(emptyForm());
const csrfToken = ref('');
const error = ref('');
const saving = ref(false);
const currentInput = ref(null);

watch(() => props.open, open => {
    if (!open) return;
    Object.assign(form, emptyForm());
    csrfToken.value = issueCsrfToken();
    error.value = '';
    currentInput.value?.focus();
}, { flush: 'post' });

async function submit() {
    error.value = '';
    saving.value = true;
    try {
        assertCsrfToken(csrfToken.value);
        if (form.next !== form.confirm) throw new Error(t('password.mismatch'));
        await changeOwnPassword({
            email: session.profile?.email,
            currentPassword: form.current,
            newPassword: form.next,
        });
        emit('close');
        notify(t('password.updated'));
    } catch (failure) {
        error.value = failure.message || t('password.failed');
    } finally {
        saving.value = false;
    }
}
</script>

<template>
    <BaseDialog id="password-dialog" class="form-dialog" aria-labelledby="password-dialog-title" :open="open" @close="emit('close')">
        <form id="password-form" method="post" autocomplete="off" @submit.prevent="submit">
            <input type="hidden" name="csrf_token" :value="csrfToken">
            <div class="dialog-heading">
                <h2 id="password-dialog-title">{{ t('password.title') }}</h2>
                <button type="button" data-close-dialog class="button small">{{ t('common.close') }}</button>
            </div>
            <div class="dialog-body">
                <label><span>{{ t('password.current') }}</span>
                    <input ref="currentInput" v-model="form.current" name="current_password" type="password" required autocomplete="current-password" minlength="8" maxlength="128">
                </label>
                <label><span>{{ t('password.next') }}</span>
                    <input v-model="form.next" name="new_password" type="password" required autocomplete="new-password" minlength="8" maxlength="128">
                </label>
                <label><span>{{ t('password.confirm') }}</span>
                    <input v-model="form.confirm" name="confirm_password" type="password" required autocomplete="new-password" minlength="8" maxlength="128">
                </label>
                <p id="password-form-error" class="notice danger" role="alert" :hidden="!error">{{ error }}</p>
            </div>
            <div class="dialog-actions">
                <button type="button" class="button" data-close-dialog>{{ t('common.cancel') }}</button>
                <button id="password-save-btn" type="submit" class="button primary" :disabled="saving">
                    {{ t(saving ? 'password.saving' : 'password.save') }}
                </button>
            </div>
        </form>
    </BaseDialog>
</template>
