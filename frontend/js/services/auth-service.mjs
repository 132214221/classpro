import { APP_CONFIG } from '../config.js';
import { t } from '../core/i18n.mjs';

let clientInstance = null;

export function isSupabaseConfigured() {
    return Boolean(APP_CONFIG.supabaseUrl && APP_CONFIG.supabasePublishableKey && APP_CONFIG.apiBaseUrl);
}

export function getSupabaseClient() {
    if (!isSupabaseConfigured()) {
        throw new Error(t('common.notConfigured'));
    }
    if (clientInstance) return clientInstance;
    const sdk = globalThis.supabase;
    if (!sdk?.createClient) {
        throw new Error(t('auth.noSdk'));
    }
    clientInstance = sdk.createClient(APP_CONFIG.supabaseUrl, APP_CONFIG.supabasePublishableKey, {
        auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
        },
    });
    return clientInstance;
}

export async function fetchLoginCaptcha() {
    if (!isSupabaseConfigured()) {
        throw new Error(t('common.notConfigured'));
    }
    const base = APP_CONFIG.apiBaseUrl.replace(/\/+$/u, '');
    const res = await fetch(`${base}/auth-login/captcha`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
    });
    const payload = await res.json().catch(() => null);
    if (!res.ok || !payload?.data?.captchaId || !payload?.data?.imageDataUrl) {
        throw new Error(payload?.error?.message || t('auth.captchaFetchFailed'));
    }
    return payload.data;
}

export async function signInWithAccountId({ identifier, password, captchaId, captchaCode }) {
    const accountId = String(identifier ?? '').trim();
    if (!accountId || accountId.includes('@')) {
        throw new Error(t('auth.noAccountEmail'));
    }
    if (!/^[A-Za-z0-9_.-]{4,32}$/u.test(accountId)) {
        throw new Error(t('auth.badAccountFormat'));
    }
    const cleanCode = String(captchaCode ?? '').normalize('NFKC').trim();
    if (!captchaId || cleanCode.length < 4) {
        throw new Error(t('auth.needCaptcha'));
    }

    const client = getSupabaseClient();
    const base = APP_CONFIG.apiBaseUrl.replace(/\/+$/u, '');
    const res = await fetch(`${base}/auth-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
            identifier: accountId,
            password: String(password),
            captchaId: String(captchaId),
            captchaCode: cleanCode,
        }),
    });
    let payload = null;
    try {
        payload = await res.json();
    } catch {
        payload = null;
    }
    if (!res.ok || !payload?.data?.session) {
        throw new Error(payload?.error?.message || t('auth.badCredentials'));
    }

    const { access_token, refresh_token } = payload.data.session;
    const { data, error } = await client.auth.setSession({ access_token, refresh_token });
    if (error) throw new Error(t('auth.sessionFailed'));
    return { ...data, userProfile: payload.data.user };
}

export async function signOutUser() {
    if (!isSupabaseConfigured()) return;
    const client = getSupabaseClient();
    const { error } = await client.auth.signOut();
    if (error) throw new Error(error.message || t('auth.logoutFailed'));
}

export async function changeOwnPassword({ email, currentPassword, newPassword }) {
    if (!isSupabaseConfigured()) {
        throw new Error(t('common.notConfigured'));
    }
    const cleanNew = String(newPassword ?? '');
    if (cleanNew.length < 8 || cleanNew.length > 128) {
        throw new Error(t('auth.badNewPassword'));
    }
    const client = getSupabaseClient();
    const targetEmail = email || (await client.auth.getUser()).data?.user?.email;
    if (targetEmail) {
        const { error: verifyErr } = await client.auth.signInWithPassword({
            email: String(targetEmail),
            password: String(currentPassword ?? ''),
        });
        if (verifyErr) throw new Error(t('auth.badCurrentPassword'));
    }
    const { error } = await client.auth.updateUser({ password: cleanNew });
    if (error) throw new Error(error.message || t('password.failed'));
}

export async function getAccessToken() {
    if (!isSupabaseConfigured()) return null;
    const client = getSupabaseClient();
    const { data } = await client.auth.getSession();
    return data?.session?.access_token ?? null;
}

export function subscribeAuthChanges(callback) {
    if (!isSupabaseConfigured()) return () => {};
    const client = getSupabaseClient();
    const { data } = client.auth.onAuthStateChange((event, session) => {
        callback(event, session);
    });
    return () => data.subscription.unsubscribe();
}
