<script setup>
import { computed, ref } from 'vue';
import CatalogPanel from '../components/admin/CatalogPanel.vue';
import ImportPanel from '../components/admin/ImportPanel.vue';
import RequirementsPanel from '../components/admin/RequirementsPanel.vue';
import StudentsPanel from '../components/admin/StudentsPanel.vue';
import UsersPanel from '../components/admin/UsersPanel.vue';
import { notify } from '../composables/notice.js';
import { activeRoute, useRouteActivation } from '../composables/route-activation.js';
import { t } from '../i18n/index.js';
import { ensureOptions } from '../stores/catalog.js';
import { isAdmin, isStudent } from '../stores/session.js';

defineProps({
    allowed: { type: Boolean, required: true },
    forbidden: { type: Boolean, required: true },
});

const TABS = [
    ['courses', 'admin.tabCourses'],
    ['import', 'admin.tabImport'],
    ['students', 'admin.tabStudents'],
    ['requirements', 'admin.tabRequirements'],
    ['users', 'admin.tabUsers'],
];

const tab = ref('courses');
const catalogRevisionKey = ref(0);
const onRoute = computed(() => isAdmin.value && activeRoute.value === 'admin');
const isActive = name => onRoute.value && tab.value === name;

useRouteActivation('admin', async () => {
    if (isStudent.value) {
        notify(t('admin.forbidden'), true);
        return;
    }
    await ensureOptions();
});
</script>

<template>
    <section id="admin-page" aria-labelledby="admin-title">
        <div class="page-heading"><h1 id="admin-title" tabindex="-1">{{ t('admin.title') }}</h1></div>
        <p id="admin-forbidden" class="notice danger" :hidden="!forbidden">{{ t('admin.forbidden') }}</p>
        <p id="catalog-loading" class="notice" role="status" :hidden="allowed">{{ t('common.loading') }}</p>

        <div v-if="allowed" id="admin-workspace">
            <div id="admin-tabs" class="admin-tabs" role="tablist" :aria-label="t('admin.tabsAria')">
                <button
                    v-for="[name, label] in TABS" :key="name" type="button" class="button small" role="tab"
                    :data-admin-tab="name" :aria-selected="tab === name" @click="tab = name"
                >
                    {{ t(label) }}
                </button>
            </div>
            <CatalogPanel :hidden="tab !== 'courses'" :active="isActive('courses')" :refresh-key="catalogRevisionKey" />
            <ImportPanel :hidden="tab !== 'import'" @imported="catalogRevisionKey += 1" />
            <StudentsPanel :hidden="tab !== 'students'" :active="isActive('students')" />
            <RequirementsPanel :hidden="tab !== 'requirements'" :active="isActive('requirements')" />
            <UsersPanel :hidden="tab !== 'users'" :active="isActive('users')" />
        </div>
    </section>
</template>
