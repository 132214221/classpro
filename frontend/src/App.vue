<script setup>
import { nextTick, watch } from 'vue';
import ConfirmDialog from './components/common/ConfirmDialog.vue';
import AppFooter from './components/layout/AppFooter.vue';
import AppHeader from './components/layout/AppHeader.vue';
import NoticeToast from './components/layout/NoticeToast.vue';
import OperationError from './components/layout/OperationError.vue';
import PlanDialog from './components/schedule/PlanDialog.vue';
import CourseDetailDialog from './components/search/CourseDetailDialog.vue';
import { SCREEN_IDS, focusRequests } from './composables/hash-route.js';
import { clearError } from './composables/notice.js';
import { activeRoute } from './composables/route-activation.js';
import { t } from './i18n/index.js';
import { isAdmin, isConfigured, isStudent, session } from './stores/session.js';
import AdminView from './views/AdminView.vue';
import CreditsView from './views/CreditsView.vue';
import FavoritesView from './views/FavoritesView.vue';
import LoginView from './views/LoginView.vue';
import ScheduleView from './views/ScheduleView.vue';
import SearchView from './views/SearchView.vue';

watch(activeRoute, clearError);
watch(focusRequests, async () => {
    await nextTick();
    document.getElementById(SCREEN_IDS[activeRoute.value])?.querySelector('h1')?.focus();
});
</script>

<template>
    <a class="skip-link" href="#main">{{ t('app.skip') }}</a>
    <AppHeader />
    <main id="main" class="page-container" tabindex="-1">
        <div id="config-warning" class="notice pending" :hidden="isConfigured">{{ t('app.configWarning') }}</div>
        <OperationError />

        <LoginView :hidden="activeRoute !== 'login'" />
        <!-- key 以使用者區分：登出後各頁面元件重建，不殘留前一位使用者的資料 -->
        <SearchView :key="`search-${session.profile?.id}`" :hidden="activeRoute !== 'student'" />
        <FavoritesView :hidden="activeRoute !== 'favorites'" />
        <ScheduleView :key="`schedule-${session.profile?.id}`" :hidden="activeRoute !== 'schedule'" />
        <CreditsView :key="`credits-${session.profile?.id}`" :hidden="activeRoute !== 'credits'" />
        <AdminView :hidden="activeRoute !== 'admin'" :allowed="isAdmin" :forbidden="isStudent" />
    </main>
    <AppFooter />

    <CourseDetailDialog />
    <PlanDialog />
    <ConfirmDialog />
    <NoticeToast />
</template>
