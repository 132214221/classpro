import { createClient } from '@supabase/supabase-js';
import { createEdgeHandler, extractSubPath, getEnv, serveIfDeno, getSupabaseKey } from '../_shared/edge-runner.ts';
import { HttpError, jsonOk, readJsonBody } from '../_shared/http.ts';
import { getServiceClient } from '../_shared/supabase-adapter.ts';
import { assertNoUnknownKeys, escapeLikePattern, requireText, requireUuid } from '../_shared/validation.ts';

export interface LoginResult {
    session: {
        access_token: string;
        refresh_token: string;
        expires_in: number;
        token_type: string;
    };
    user: {
        id: string;
        account_id: string | null;
        email: string;
        full_name: string;
        role: 'student' | 'admin';
        department_id?: string | null;
        admission_year?: number | null;
        is_active?: boolean;
        version?: number;
        department?: { id: string; department_code: string; department_name: string } | null;
    };
}

export interface CaptchaChallenge {
    captchaId: string;
    imageDataUrl: string;
    expiresIn: number;
}

export interface AuthLoginService {
    issueCaptcha?(): Promise<CaptchaChallenge>;
    verifyCaptcha?(captchaId: string, captchaCode: string): Promise<boolean>;
    loginWithIdentifier(identifier: string, password: string): Promise<LoginResult | null>;
}

const LOGIN_KEYS = new Set(['identifier', 'password', 'captchaId', 'captchaCode']);
const ACCOUNT_ID_PATTERN = /^[A-Za-z0-9_.-]{4,32}$/u;
const CAPTCHA_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const CAPTCHA_LENGTH = 4;
const CAPTCHA_TTL_SECONDS = 300;
const CAPTCHA_PALETTE = ['#075985', '#0e4d7a', '#144f96', '#00628f', '#1e3a5f'];

function randomInt(maxExclusive: number): number {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] % maxExclusive;
}

function generateCaptchaCode(): string {
    let out = '';
    for (let i = 0; i < CAPTCHA_LENGTH; i++) {
        out += CAPTCHA_ALPHABET[randomInt(CAPTCHA_ALPHABET.length)];
    }
    return out;
}

export function renderCaptchaSvgDataUrl(code: string): string {
    const width = 148;
    const height = 46;
    const lines: string[] = [];
    for (let i = 0; i < 4; i++) {
        const x1 = randomInt(20);
        const y1 = 6 + randomInt(height - 12);
        const cx = 45 + randomInt(58);
        const cy = 4 + randomInt(height - 8);
        const x2 = width - randomInt(20);
        const y2 = 6 + randomInt(height - 12);
        lines.push(`<path d="M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}" fill="none" stroke="#8cb6cc" stroke-width="1.3" opacity="0.75"/>`);
    }
    for (let i = 0; i < 16; i++) {
        const cx = 6 + randomInt(width - 12);
        const cy = 6 + randomInt(height - 12);
        const r = (1 + randomInt(2)) * 0.7;
        lines.push(`<circle cx="${cx}" cy="${cy}" r="${r.toFixed(1)}" fill="#7aa6bd" opacity="0.55"/>`);
    }
    const chars = [...code].map((ch, idx) => {
        const x = 22 + idx * 30 + randomInt(7) - 3;
        const y = 31 + randomInt(7) - 3;
        const angle = randomInt(29) - 14;
        const color = CAPTCHA_PALETTE[randomInt(CAPTCHA_PALETTE.length)];
        return `<text x="${x}" y="${y}" font-family="Arial,Helvetica,sans-serif" font-size="25" font-weight="700" fill="${color}" transform="rotate(${angle} ${x} ${y})">${ch}</text>`;
    });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`
        + `<rect width="${width}" height="${height}" rx="3" fill="#f1f7fb" stroke="#c8cdd1"/>`
        + `${lines.join('')}${chars.join('')}</svg>`;
    return `data:image/svg+xml;base64,${btoa(svg)}`;
}

async function hashCaptchaCode(code: string): Promise<string> {
    const salt = getSupabaseKey('SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEYS')?.slice(0, 32) || getEnv('CAPTCHA_SALT') || 'classpro-local-captcha';
    const normalized = code.normalize('NFKC').trim().toUpperCase();
    const bytes = new TextEncoder().encode(`${salt}:${normalized}`);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function constantTimeEqual(a: string, b: string): boolean {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
        diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }
    return diff === 0;
}

function createSupabaseAuthLoginService(): AuthLoginService {
    return {
        async issueCaptcha() {
            const serviceClient = getServiceClient();
            const code = generateCaptchaCode();
            const answerHash = await hashCaptchaCode(code);
            const now = Date.now();
            const expiresAt = new Date(now + CAPTCHA_TTL_SECONDS * 1000).toISOString();
            const purgeBefore = new Date(now - 30 * 60_000).toISOString();

            void serviceClient.from('auth_captchas').delete().lt('expires_at', purgeBefore).then(() => undefined, () => undefined);

            const { data, error } = await serviceClient
                .from('auth_captchas')
                .insert({ answer_hash: answerHash, expires_at: expiresAt })
                .select('id')
                .single();
            if (error) throw error;

            return {
                captchaId: String(data.id),
                imageDataUrl: renderCaptchaSvgDataUrl(code),
                expiresIn: CAPTCHA_TTL_SECONDS,
            };
        },

        async verifyCaptcha(captchaId, captchaCode) {
            const serviceClient = getServiceClient();
            const nowIso = new Date().toISOString();
            const { data, error } = await serviceClient
                .from('auth_captchas')
                .update({ used_at: nowIso })
                .eq('id', captchaId)
                .is('used_at', null)
                .gt('expires_at', nowIso)
                .select('answer_hash')
                .maybeSingle();
            if (error) throw error;
            if (!data?.answer_hash) return false;
            const candidateHash = await hashCaptchaCode(captchaCode);
            return constantTimeEqual(String(data.answer_hash), candidateHash);
        },

        async loginWithIdentifier(identifier, password) {
            const serviceClient = getServiceClient();
            const clean = identifier.trim();
            if (clean.includes('@') || !ACCOUNT_ID_PATTERN.test(clean)) {
                return null;
            }

            const escaped = escapeLikePattern(clean);
            const { data: profile, error: profErr } = await serviceClient
                .from('profiles')
                .select('id, email, account_id, full_name, role, department_id, admission_year, is_active, version, departments(id, department_code, department_name)')
                .ilike('account_id', escaped)
                .maybeSingle();
            if (profErr) throw profErr;
            if (!profile || !profile.is_active || !profile.email) {
                return null;
            }

            const url = getEnv('SUPABASE_URL')?.trim();
            const anonKey = (getSupabaseKey('SUPABASE_ANON_KEY', 'SUPABASE_PUBLISHABLE_KEYS') || getEnv('SUPABASE_PUBLISHABLE_KEY'))?.trim();
            if (!url || !anonKey) {
                throw new HttpError(500, 'SERVER_CONFIG_MISSING', '後端尚未設定 SUPABASE_URL 或公開驗證金鑰');
            }

            const authClient = createClient(url, anonKey, {
                auth: { autoRefreshToken: false, persistSession: false },
            });
            const { data, error } = await authClient.auth.signInWithPassword({
                email: String(profile.email),
                password,
            });
            if (error || !data?.session) {
                return null;
            }

            const dept = profile.departments as { id: string; department_code: string; department_name: string } | null;
            return {
                session: {
                    access_token: data.session.access_token,
                    refresh_token: data.session.refresh_token,
                    expires_in: data.session.expires_in,
                    token_type: data.session.token_type,
                },
                user: {
                    id: String(profile.id),
                    account_id: profile.account_id ? String(profile.account_id) : null,
                    email: String(profile.email),
                    full_name: String(profile.full_name ?? ''),
                    role: profile.role === 'admin' ? 'admin' : 'student',
                    department_id: profile.department_id ? String(profile.department_id) : null,
                    admission_year: profile.admission_year != null ? Number(profile.admission_year) : null,
                    is_active: Boolean(profile.is_active),
                    version: Number(profile.version ?? 1),
                    department: dept ?? null,
                },
            };
        },
    };
}

export function createAuthLoginHandler(service: AuthLoginService = createSupabaseAuthLoginService()) {
    return createEdgeHandler(async (req, requestId, corsHeaders) => {
        const path = extractSubPath(req, 'auth-login');

        if (path === '/captcha' && req.method === 'GET') {
            if (!service.issueCaptcha) {
                throw new HttpError(501, 'CAPTCHA_NOT_CONFIGURED', '驗證碼服務尚未啟用');
            }
            const challenge = await service.issueCaptcha();
            return jsonOk(challenge, requestId, corsHeaders);
        }

        if (req.method !== 'POST') {
            throw new HttpError(405, 'METHOD_NOT_ALLOWED', '登入端點僅支援 POST 請求');
        }
        const body = await readJsonBody(req);
        assertNoUnknownKeys(body, LOGIN_KEYS, '登入請求');

        if (service.verifyCaptcha) {
            const captchaId = requireUuid(body.captchaId, 'captchaId');
            const captchaCode = requireText(body.captchaCode, '驗證碼', 4, 8);
            const ok = await service.verifyCaptcha(captchaId, captchaCode);
            if (!ok) {
                throw new HttpError(422, 'INVALID_CAPTCHA', '驗證碼錯誤或已過期');
            }
        }

        const identifier = requireText(body.identifier, '學號／帳號', 3, 254);
        const password = typeof body.password === 'string' ? body.password : '';
        if (!password || password.length > 128) {
            throw new HttpError(422, 'INVALID_PASSWORD', '請輸入有效密碼');
        }

        const result = await service.loginWithIdentifier(identifier, password);
        if (!result) {
            throw new HttpError(401, 'INVALID_CREDENTIALS', '學號／帳號或密碼錯誤');
        }

        return jsonOk(result, requestId, corsHeaders);
    }, { rateLimitScope: 'auth-login', maxRequestsPerMinute: 60 });
}

serveIfDeno(createAuthLoginHandler());
