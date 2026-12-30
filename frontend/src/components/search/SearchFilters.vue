<script setup>
import { inject, ref } from 'vue';
import { SEARCH_KEY } from '../../composables/course-search.js';
import { run } from '../../composables/notice.js';
import { t } from '../../i18n/index.js';
import { isStudent } from '../../stores/session.js';
import SvgIcon from '../common/SvgIcon.vue';
import CheckGroup from './CheckGroup.vue';

const search = inject(SEARCH_KEY);
const { form, options, dirty, advancedOpen, labelFor } = search;
const advancedToggle = ref(null);

const SORT_OPTIONS = [
    ['default', 'search.sortDefault'],
    ['code_asc', 'search.sortCode'],
    ['name_asc', 'search.sortName'],
    ['credits_desc', 'search.sortCreditsDesc'],
    ['credits_asc', 'search.sortCreditsAsc'],
];
const CHECK_FILTERS = [
    { name: 'types', label: 'search.type', values: () => (options.value?.types ?? []).map(type => type.code) },
    { name: 'grades', label: 'search.grade', values: () => options.value?.grades ?? [] },
    { name: 'days', label: 'search.day', values: () => options.value?.weekdays ?? [] },
    { name: 'periods', label: 'search.period', values: () => options.value?.periods ?? [], wide: true },
];
const TEXT_FILTERS = [
    ['classGroup', 'search.classGroup', 24],
    ['room', 'search.room', 128],
    ['code', 'search.code', 24],
    ['teacher', 'search.teacher', 120],
];

const submit = () => void run(() => search.execute(1));
const rerun = () => void run(search.rerun);
const rerunIfSearched = () => { if (search.applied.value) rerun(); };

/** 文字欄位輸入時，若該學期資料已在本機則即時查詢。 */
function onInput(event) {
    if (event.target.tagName !== 'SELECT' && event.target.type !== 'checkbox') search.searchAsYouType();
}

function onAdvancedChange(event) {
    if (event.target.type === 'checkbox') search.searchAsYouType();
}

function cancelAdvanced() {
    search.setAdvanced(false);
    advancedToggle.value.focus();
}
</script>

<template>
    <div class="page-heading">
        <h1 id="search-title" tabindex="-1">{{ t('search.title') }}</h1>
        <div class="sort-bar">
            <label class="check-option inline-check" :hidden="!isStudent">
                <input id="filter-no-conflict" v-model="form.noConflict" type="checkbox" @change="rerunIfSearched">
                <span>{{ t('search.noConflictOnly') }}</span>
            </label>
            <label><span>{{ t('search.sort') }}</span>
                <select id="sort-select" v-model="form.sort" name="sort" form="search-form" @change="rerunIfSearched">
                    <option v-for="[value, label] in SORT_OPTIONS" :key="value" :value="value">{{ t(label) }}</option>
                </select>
            </label>
            <button id="clear-all-search" type="button" class="button small" @click="run(search.resetAll)">{{ t('search.resetAll') }}</button>
        </div>
    </div>
    <form id="search-form" @submit.prevent="submit" @input="onInput">
        <fieldset id="search-fields" class="search-fields" :disabled="!options">
            <legend class="sr-only">{{ t('search.title') }}</legend>
            <div class="basic-search">
                <label>
                    <span><span>{{ t('search.semester') }}</span> <span class="required">*</span></span>
                    <select id="query-semester" v-model="form.semester" name="semesters" required @change="rerun">
                        <option v-if="!options" value="">{{ t('common.loading') }}</option>
                        <option v-for="semester in options?.semesters ?? []" :key="semester" :value="semester">{{ labelFor('semesters', semester) }}</option>
                    </select>
                </label>
                <label><span>{{ t('search.courseName') }}</span><input id="course-query" v-model="form.q" type="search" name="q" maxlength="120"></label>
                <label><span>{{ t('search.department') }}</span>
                    <select id="query-department" v-model="form.department" name="departments" @change="rerun">
                        <option value="">{{ t('search.allDepartments') }}</option>
                        <option v-for="dept in options?.departments ?? []" :key="dept.department_code" :value="dept.department_code">
                            {{ dept.department_code }} {{ dept.department_name }}
                        </option>
                    </select>
                </label>
                <div class="search-actions">
                    <button class="button primary" type="submit"><SvgIcon name="search" /><span>{{ t('common.search') }}</span></button>
                    <button
                        id="advanced-toggle" ref="advancedToggle" class="button" type="button" aria-controls="advanced-panel"
                        :aria-expanded="advancedOpen" @click="search.setAdvanced(!advancedOpen)"
                    >
                        <SvgIcon name="sliders" /><span>{{ t('search.advanced') }}</span>
                    </button>
                </div>
            </div>
            <p id="filter-dirty" class="notice pending" :hidden="!dirty">{{ t('search.dirty') }}</p>
            <div id="advanced-panel" class="advanced-panel" :hidden="!advancedOpen" @change="onAdvancedChange">
                <div class="panel-heading"><h2>{{ t('search.advanced') }}</h2></div>
                <div class="advanced-grid">
                    <CheckGroup
                        v-for="filter in CHECK_FILTERS" :id="`filter-${filter.name}`" :key="filter.name" v-model="form[filter.name]"
                        :class="{ 'filter-group-wide': filter.wide }" :legend="t(filter.label)" :name="filter.name"
                        :values="filter.values()" :label-for="value => labelFor(filter.name, value)"
                    />
                    <label v-for="[name, label, limit] in TEXT_FILTERS" :key="name">
                        <span>{{ t(label) }}</span><input v-model="form[name]" :name="name" :maxlength="limit">
                    </label>
                </div>
                <div class="panel-actions">
                    <button id="clear-advanced" type="button" class="button" @click="run(search.clearAdvanced)">{{ t('search.clearAdvanced') }}</button>
                    <div>
                        <button id="cancel-advanced" type="button" class="button" @click="cancelAdvanced">{{ t('common.cancel') }}</button>
                        <button class="button primary" type="submit">{{ t('search.apply') }}</button>
                    </div>
                </div>
            </div>
        </fieldset>
    </form>
</template>
