import { computed, reactive } from 'vue';
import { navigate } from '../composables/hash-route.js';
import { notify, onUnauthorized } from '../composables/notice.js';
import { t } from '../i18n/index.js';
import {
    getAccessToken,
    isSupabaseConfigured,
    signInWithAccountId,
    signOutUser,
    subscribeAuthChanges,
} from '../services/auth-service.mjs';
import { hydrateCatalogPersistentCache, prefetchAllSemesters } from '../services/catalog-service.mjs';
import { fetchMyProfile } from '../services/student-service.mjs';
import { resetAdminData } from './admin.js';
import { ensureOptions, resetCatalog } from './catalog.js';
import { clearCourseDetail } from './course-detail.js';
import { clearCredits, loadCredits } from './credits.js';
import { clearFavorites, loadFavorites } from './favorites.js';
import { clearPlanner, reloadPlans } from './planner.js';

export const session = reactive({ profile: null, ready: false });
export const isConfigured = isSupabaseConfigured();
export const isStudent = computed(() => session.profile?.role === 'student');
export const isAdmin = computed(() => session.profile?.role === 'admin');

let signingOut = false;

function clearPrivateState() {
    session.profile = null;
    resetCatalog();
    clearFavorites();
    clearPlanner();
    clearCredits();
    clearCourseDetail();
    resetAdminData();
}

/** 登入後在背景預先載入常用資料，個別失敗時由各頁面進入時重試。 */
function prefetchWorkspace(profile) {
    if (profile.role === 'admin') {
        void ensureOptions();
        return;
    }
    void ensureOptions({ includeLatestBundle: true }).then(options => {
        if (!options?.semesters?.length) return undefined;
        return prefetchAllSemesters(options.semesters, options.catalogRevision);
    }).catch(() => undefined);
    void Promise.allSettled([loadFavorites(), reloadPlans(), loadCredits()]);
}

async function restoreSession(knownProfile = null) {
    if (!isConfigured) return clearPrivateState();
    let profile = knownProfile;
    if (!profile) {
        if (!(await getAccessToken())) return clearPrivateState();
        try {
            profile = await fetchMyProfile();
        } catch {
            return clearPrivateState();
        }
    }
    session.profile = profile;
    prefetchWorkspace(profile);
    return profile;
}

export async function login(credentials) {
    const result = await signInWithAccountId(credentials);
    const profile = await restoreSession(result.userProfile ?? null);
    navigate(profile?.role === 'admin' ? 'admin' : 'student');
}

export async function logout() {
    signingOut = true;
    clearPrivateState();
    navigate('login');
    notify(t('login.loggedOut'));
    try {
        await signOutUser();
    } finally {
        signingOut = false;
    }
}

export async function startSession() {
    onUnauthorized(() => {
        if (!session.profile) return;
        clearPrivateState();
        navigate('login');
        notify(t('login.expired'), true);
    });
    void hydrateCatalogPersistentCache();
    await restoreSession();
    session.ready = true;
    subscribeAuthChanges(event => {
        if (event === 'SIGNED_OUT' && !signingOut) clearPrivateState();
    });
}
