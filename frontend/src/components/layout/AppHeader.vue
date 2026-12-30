<script setup>
import { computed, ref } from 'vue';
import { activeRoute } from '../../composables/route-activation.js';
import { run } from '../../composables/notice.js';
import { isEn, t, toggleLang } from '../../i18n/index.js';
import { planner } from '../../stores/planner.js';
import { isAdmin, logout, session } from '../../stores/session.js';
import PasswordDialog from '../auth/PasswordDialog.vue';
import SvgIcon from '../common/SvgIcon.vue';

const STUDENT_LINKS = [
    { route: 'student', label: 'nav.search' },
    { route: 'favorites', label: 'nav.favorites' },
    { route: 'schedule', label: 'nav.schedule', showCount: true },
    { route: 'credits', label: 'nav.credits' },
];
const ADMIN_LINKS = [
    { route: 'admin', label: 'nav.admin' },
    { route: 'student', label: 'nav.search' },
];

const passwordOpen = ref(false);

const showStudentNav = computed(() => Boolean(session.profile) && !isAdmin.value
    && STUDENT_LINKS.some(link => link.route === activeRoute.value));

const userLabel = computed(() => {
    const profile = session.profile;
    if (!profile) return '';
    if (!profile.account_id) return profile.full_name || profile.email;
    return isEn()
        ? `${profile.full_name || ''} (${profile.account_id})`.trim()
        : `${profile.full_name || ''}（${profile.account_id}）`;
});

const linkState = route => ({
    class: ['nav-button', { active: activeRoute.value === route }],
    'aria-current': activeRoute.value === route ? 'page' : undefined,
    href: `#${route}`,
});
</script>

<template>
    <header class="site-header">
        <div class="header-inner">
            <a class="brand" href="#student"><span>{{ t('app.brand') }}</span></a>
            <span class="university">{{ t('app.university') }}</span>
            <nav id="student-nav" class="page-nav" :aria-label="t('nav.studentAria')" :hidden="!showStudentNav">
                <a v-for="link in STUDENT_LINKS" :key="link.route" v-bind="linkState(link.route)">
                    <span>{{ t(link.label) }}</span>
                    <template v-if="link.showCount">
                        {{ ' ' }}<span id="plan-count" class="nav-count">{{ planner.plans.length }}</span>
                    </template>
                </a>
            </nav>
            <nav id="admin-nav" class="page-nav" :aria-label="t('nav.adminAria')" :hidden="!isAdmin">
                <a v-for="link in ADMIN_LINKS" :key="link.route" v-bind="linkState(link.route)">{{ t(link.label) }}</a>
            </nav>
            <div class="header-controls">
                <button id="lang-toggle" class="nav-button lang-toggle" type="button" :aria-label="t('lang.aria')" @click="toggleLang">
                    <SvgIcon name="globe" /><span id="lang-toggle-label">{{ t('lang.button') }}</span>
                </button>
                <div id="auth-bar" class="auth-bar">
                    <template v-if="session.profile">
                        <span class="auth-user-badge">
                            <span class="role-tag" :class="{ admin: isAdmin }">{{ t(isAdmin ? 'role.admin' : 'role.student') }}</span>
                            <span>{{ userLabel }}</span>
                        </span>
                        <button id="change-password-button" class="nav-button" type="button" @click="passwordOpen = true">
                            {{ t('nav.changePassword') }}
                        </button>
                        <button id="logout-button" class="nav-button" type="button" @click="run(logout)">{{ t('nav.logout') }}</button>
                    </template>
                </div>
            </div>
        </div>
    </header>
    <PasswordDialog :open="passwordOpen" @close="passwordOpen = false" />
</template>
