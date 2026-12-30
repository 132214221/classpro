<script setup>
import { provide } from 'vue';
import AppliedFilters from '../components/search/AppliedFilters.vue';
import SearchFilters from '../components/search/SearchFilters.vue';
import SearchResults from '../components/search/SearchResults.vue';
import { SEARCH_KEY, useCourseSearch } from '../composables/course-search.js';
import { useRouteActivation } from '../composables/route-activation.js';
import { t } from '../i18n/index.js';

const search = useCourseSearch();
provide(SEARCH_KEY, search);
const { applied, noSemesters } = search;
useRouteActivation('student', search.init);
</script>

<template>
    <section id="search-page" aria-labelledby="search-title">
        <SearchFilters />
        <AppliedFilters />
        <section id="results-region" class="results-region" aria-live="polite">
            <div id="initial-state" class="empty-state initial" :hidden="!noSemesters">{{ t('search.noSemesters') }}</div>
            <div id="results-content"><SearchResults v-if="applied" /></div>
        </section>
    </section>
</template>
