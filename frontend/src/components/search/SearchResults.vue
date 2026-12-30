<script setup>
import { computed, inject, nextTick } from 'vue';
import { PAGE_SIZE, SEARCH_KEY } from '../../composables/course-search.js';
import { run } from '../../composables/notice.js';
import { formatNumber, termLabel } from '../../core/format.js';
import { courseTypeLabel, t } from '../../i18n/index.js';
import { isPlannableSemester, plansFor, selectPlan, targetPlan } from '../../stores/planner.js';
import { isStudent } from '../../stores/session.js';
import SvgIcon from '../common/SvgIcon.vue';
import CourseActions from './CourseActions.vue';
import CourseTimes from './CourseTimes.vue';
import CourseTitle from './CourseTitle.vue';

const search = inject(SEARCH_KEY);
const { applied, results, page } = search;

const total = computed(() => results.value.length);
const totalPages = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)));
const currentPage = computed(() => Math.min(page.value, totalPages.value));
const start = computed(() => (currentPage.value - 1) * PAGE_SIZE);
const pageItems = computed(() => results.value.slice(start.value, start.value + PAGE_SIZE));

const semester = computed(() => applied.value.semesters[0] ?? '');
const planChoices = computed(() => (isStudent.value && isPlannableSemester(semester.value) ? plansFor(semester.value) : []));
const selectedPlanId = computed(() => targetPlan(semester.value)?.id ?? '');

async function goToPage(next) {
    page.value = next;
    await nextTick();
    document.getElementById('result-heading')?.focus();
}
</script>

<template>
    <div class="results-heading">
        <h2 id="result-heading" tabindex="-1">
            {{ t('search.results') }}<span class="result-count">{{ t('search.totalCount', { total }) }}</span>
        </h2>
        <div class="result-target">
            <label v-if="planChoices.length">{{ t('search.targetPlan') }}
                <select id="result-plan-select" :value="selectedPlanId" :aria-label="t('search.targetPlan')" @change="run(() => selectPlan($event.target.value))">
                    <option v-for="plan in planChoices" :key="plan.id" :value="plan.id">{{ plan.name }}</option>
                </select>
            </label>
            <button id="export-results" class="button small" type="button" :disabled="!total" @click="run(search.exportResults)">
                <SvgIcon name="download" />{{ t('search.exportXls') }}
            </button>
        </div>
    </div>

    <div v-if="!pageItems.length" class="empty-state bordered"><h3>{{ t('search.empty') }}</h3></div>
    <template v-else>
        <div class="result-table-wrap">
            <table class="course-table">
                <thead>
                    <tr>
                        <th class="course-column" scope="col">{{ t('search.thCourse') }}</th>
                        <th scope="col">{{ t('search.thCredits') }}</th>
                        <th scope="col">{{ t('search.thType') }}</th>
                        <th scope="col">{{ t('search.thSemester') }}</th>
                        <th scope="col">{{ t('search.thTime') }}</th>
                        <th v-if="isStudent" scope="col">{{ t('search.thActions') }}</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="course in pageItems" :key="course.id" :data-course-row="course.id">
                        <td class="course-column"><CourseTitle :course="course" /></td>
                        <td class="number">{{ formatNumber(course.credits) }}</td>
                        <td><span class="type-badge" :class="`type-${course.course_type_code}`">{{ courseTypeLabel(course) }}</span></td>
                        <td>{{ termLabel(course.semester) }}</td>
                        <td><CourseTimes :meetings="course.meetings" /></td>
                        <td v-if="isStudent" class="operations"><CourseActions :course="course" /></td>
                    </tr>
                </tbody>
            </table>
        </div>
        <div class="result-cards">
            <article v-for="course in pageItems" :key="course.id" class="course-card" :data-course-row="course.id">
                <CourseTitle :course="course" include-term />
                <p>{{ formatNumber(course.credits) }} {{ t('schedule.creditUnit') }} · {{ courseTypeLabel(course) }}</p>
                <p><CourseTimes :meetings="course.meetings" /></p>
                <div v-if="isStudent" class="card-actions"><CourseActions :course="course" /></div>
            </article>
        </div>
        <div class="results-pager">
            <span>{{ t('search.pager', { start: start + 1, end: Math.min(start + PAGE_SIZE, total), total, page: currentPage, totalPages }) }}</span>
            <div>
                <button class="button small" type="button" :disabled="currentPage <= 1" @click="goToPage(currentPage - 1)">{{ t('common.prev') }}</button>
                <button class="button small" type="button" :disabled="currentPage >= totalPages" @click="goToPage(currentPage + 1)">{{ t('common.next') }}</button>
            </div>
        </div>
    </template>
</template>
