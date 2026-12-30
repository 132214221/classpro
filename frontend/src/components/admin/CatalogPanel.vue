<script setup>
import { ref, shallowRef, watch } from 'vue';
import { useAdminCatalog } from '../../composables/admin-catalog.js';
import { askConfirm } from '../../composables/confirm.js';
import { filterFormHandlers } from '../../composables/filter-form.js';
import { notify, run } from '../../composables/notice.js';
import { formatNumber, termLabel } from '../../core/format.js';
import { courseTitleForLang, t } from '../../i18n/index.js';
import { adminExportCatalog } from '../../services/admin-service.mjs';
import { ADMIN_PAGE_SIZE, prefetchAdminData } from '../../stores/admin.js';
import { ensureOptions } from '../../stores/catalog.js';
import { downloadFile } from '../../utils/download.js';
import TablePager from '../common/TablePager.vue';
import CourseEditorDialog from './CourseEditorDialog.vue';

const props = defineProps({
    active: { type: Boolean, required: true },
    /** 批次匯入完成時遞增，通知清單重新載入。 */
    refreshKey: { type: Number, required: true },
});

const list = useAdminCatalog();
const { filters, page, rows, total, semesterOptions } = list;
const filterHandlers = filterFormHandlers(list.refilter);
const editorOpen = ref(false);
const editingCourse = shallowRef(null);

watch(() => props.active, active => {
    if (!active) return;
    void run(async () => {
        await ensureOptions();
        await list.reload();
        void prefetchAdminData();
    });
}, { immediate: true });

watch(() => props.refreshKey, () => void run(list.refreshAfterChange));

function statusLabel(course) {
    if (course.is_archived) return t('admin.stateArchived');
    return t(course.is_closed ? 'admin.stateClosed' : 'admin.stateListed');
}

function openEditor(course = null) {
    editingCourse.value = course;
    editorOpen.value = true;
}

const edit = course => run(async () => {
    const full = await list.loadFullCourse(course);
    if (full) openEditor(full);
});

const toggleArchived = course => run(async () => {
    const archived = !course.is_archived;
    if (archived) {
        const confirmed = await askConfirm(
            t('admin.archiveConfirmTitle'),
            t('admin.archiveConfirmMsg', { name: courseTitleForLang(course), code: course.full_code }),
            t('admin.archiveConfirmBtn'),
        );
        if (!confirmed) return;
    }
    await list.setArchived(course, archived);
    notify(t(archived ? 'admin.archivedNotice' : 'admin.restoredNotice'));
});

const onSaved = () => run(async () => {
    const edited = Boolean(editingCourse.value);
    editorOpen.value = false;
    await list.refreshAfterChange();
    notify(t(edited ? 'admin.courseSavedEdit' : 'admin.courseSavedNew'));
});

const exportJson = () => run(async () => {
    const { data } = await adminExportCatalog();
    const bytes = new TextEncoder().encode(`${JSON.stringify(data, null, 2)}\n`);
    downloadFile(bytes, 'course-catalog-export.json', 'application/json');
    notify(t('admin.exportedCatalog'));
});
</script>

<template>
    <section id="catalog-management" class="demo-panel" aria-labelledby="catalog-title">
        <div class="demo-heading">
            <h2 id="catalog-title">{{ t('admin.catalogTitle') }}</h2>
            <div class="demo-actions">
                <button id="catalog-new" type="button" class="button primary" @click="openEditor()">{{ t('admin.newCourse') }}</button>
                <button id="catalog-export" type="button" class="button" @click="exportJson">{{ t('admin.exportJson') }}</button>
            </div>
        </div>
        <form
            id="catalog-filters" class="demo-form admin-search-grid" role="search" :aria-label="t('admin.filterCoursesAria')"
            v-on="filterHandlers" @submit.prevent="list.refilter()"
        >
            <label><span>{{ t('admin.filterKeyword') }}</span><input v-model="filters.q" type="search" name="q" maxlength="120"></label>
            <label><span>{{ t('admin.filterSemester') }}</span>
                <select v-model="filters.semester" name="semester">
                    <option value="">{{ t('admin.allSemesters') }}</option>
                    <option v-for="semester in semesterOptions" :key="semester" :value="semester">{{ termLabel(semester) }}</option>
                </select>
            </label>
            <label><span>{{ t('admin.filterState') }}</span>
                <select v-model="filters.state" name="state">
                    <option value="">{{ t('common.all') }}</option>
                    <option value="listed">{{ t('admin.stateListed') }}</option>
                    <option value="archived">{{ t('admin.stateArchived') }}</option>
                </select>
            </label>
        </form>
        <div class="demo-table-wrap" tabindex="0" role="region" :aria-label="t('admin.coursesListAria')">
            <table class="demo-table">
                <thead>
                    <tr>
                        <th scope="col">{{ t('admin.thCourseFull') }}</th>
                        <th scope="col">{{ t('search.thSemester') }}</th>
                        <th scope="col">{{ t('admin.thGroup') }}</th>
                        <th scope="col">{{ t('search.thCredits') }}</th>
                        <th scope="col">{{ t('admin.filterState') }}</th>
                        <th scope="col">{{ t('search.thActions') }}</th>
                    </tr>
                </thead>
                <tbody id="catalog-rows">
                    <tr v-if="!rows.length"><td colspan="6">{{ t('admin.noCourses') }}</td></tr>
                    <tr v-for="course in rows" :key="course.id">
                        <td><strong>{{ courseTitleForLang(course) }}</strong><span class="course-meta">{{ course.full_code }}</span></td>
                        <td>{{ termLabel(course.semester) }}</td>
                        <td>{{ course.class_group }}</td>
                        <td>{{ formatNumber(course.credits) }}</td>
                        <td>{{ statusLabel(course) }}</td>
                        <td>
                            <div class="demo-actions">
                                <button class="button small" type="button" @click="edit(course)">{{ t('common.edit') }}</button>
                                <button class="button small" :class="{ 'danger-button': !course.is_archived }" type="button" @click="toggleArchived(course)">
                                    {{ t(course.is_archived ? 'admin.restore' : 'admin.archive') }}
                                </button>
                            </div>
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>
        <TablePager
            id-prefix="catalog" :page="page" :page-size="ADMIN_PAGE_SIZE" :total="total" :count="rows.length"
            empty-key="admin.pagerZero" @update:page="list.goToPage"
        />
        <CourseEditorDialog :open="editorOpen" :course="editingCourse" @close="editorOpen = false" @saved="onSaved" />
    </section>
</template>
