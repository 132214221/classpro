<script setup>
import { nextTick, reactive, ref, watch } from 'vue';
import SvgIcon from '../components/common/SvgIcon.vue';
import { run } from '../composables/notice.js';
import { activeRoute } from '../composables/route-activation.js';
import { t } from '../i18n/index.js';
import { fetchLoginCaptcha } from '../services/auth-service.mjs';
import { isConfigured, login, session } from '../stores/session.js';
import { assertCsrfToken, issueCsrfToken } from '../utils/csrf.js';

const form = reactive({ identifier: '', password: '', captchaCode: '' });
const csrfToken = ref(issueCsrfToken({ rotate: true }));
const captcha = reactive({ id: '', image: '' });
const submitting = ref(false);
const refreshButton = ref(null);
const spinning = ref(false);
let inFlight = null;

async function spin() {
    spinning.value = false;
    await nextTick();
    void refreshButton.value?.offsetWidth; // 強制重排以重新播放動畫
    spinning.value = true;
}

function refreshCaptcha({ animate = false } = {}) {
    if (!isConfigured) return Promise.resolve();
    if (inFlight) return inFlight;
    if (animate) void spin();
    inFlight = fetchLoginCaptcha()
        .then(challenge => {
            Object.assign(captcha, { id: challenge.captchaId, image: challenge.imageDataUrl });
            form.captchaCode = '';
        })
        .catch(() => Object.assign(captcha, { id: '', image: '' }))
        .finally(() => { inFlight = null; });
    return inFlight;
}

function submit() {
    void run(async () => {
        assertCsrfToken(csrfToken.value);
        submitting.value = true;
        try {
            await login({ ...form, captchaId: captcha.id });
            Object.assign(form, { identifier: '', password: '', captchaCode: '' });
            csrfToken.value = issueCsrfToken({ rotate: true });
        } catch (error) {
            await refreshCaptcha({ animate: true });
            throw error;
        } finally {
            submitting.value = false;
        }
    });
}

watch(
    () => session.ready && activeRoute.value === 'login',
    showing => { if (showing) void refreshCaptcha(); },
    { immediate: true },
);
</script>

<template>
    <section id="login-page" class="auth-card" aria-labelledby="inline-login-title">
        <h1 id="inline-login-title" tabindex="-1">{{ t('login.title') }}</h1>
        <form id="inline-login-form" class="auth-form" method="post" @submit.prevent="submit">
            <input type="hidden" name="csrf_token" :value="csrfToken">
            <input type="hidden" name="captchaId" :value="captcha.id">
            <label><span>{{ t('login.identifier') }}</span>
                <input v-model="form.identifier" name="identifier" type="text" required autocomplete="username" maxlength="32" pattern="[A-Za-z0-9_.\-]{4,32}">
            </label>
            <label><span>{{ t('login.password') }}</span>
                <input v-model="form.password" name="password" type="password" required autocomplete="current-password" minlength="8">
            </label>
            <div class="captcha-field">
                <label><span>{{ t('login.captcha') }}</span>
                    <input v-model="form.captchaCode" name="captchaCode" type="text" required autocomplete="off" minlength="4" maxlength="8">
                </label>
                <div class="captcha-visual">
                    <img id="login-captcha-img" class="captcha-img" :src="captcha.image || undefined" :alt="t('login.captchaAlt')" :hidden="!captcha.image">
                    <button
                        id="refresh-captcha-btn" ref="refreshButton" type="button" class="icon-button"
                        :class="{ 'is-spinning': spinning }" :aria-label="t('login.refreshCaptcha')"
                        @click="refreshCaptcha({ animate: true })"
                    >
                        <SvgIcon name="refresh" />
                    </button>
                </div>
            </div>
            <div class="auth-actions">
                <button type="submit" class="button primary" :disabled="submitting">
                    {{ t(submitting ? 'login.submitting' : 'login.submit') }}
                </button>
            </div>
        </form>
    </section>
</template>
