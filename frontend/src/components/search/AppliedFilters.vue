<script setup>
import { inject } from 'vue';
import { SEARCH_KEY } from '../../composables/course-search.js';
import { run } from '../../composables/notice.js';
import { t } from '../../i18n/index.js';
import SvgIcon from '../common/SvgIcon.vue';

const search = inject(SEARCH_KEY);
const { chips } = search;
</script>

<template>
    <div id="applied-region" class="applied-region" :hidden="!chips.length">
        <span class="applied-label">{{ t('search.applied') }}</span>
        <div id="applied-chips" class="chips">
            <span v-for="chip in chips" :key="`${chip.key}:${chip.value}`" class="chip">
                <span class="chip-text">{{ chip.text }}</span>
                <button
                    v-if="chip.removable" type="button" :aria-label="`${t('common.delete')} ${chip.text}`"
                    @click="run(() => search.removeFilter(chip))"
                >
                    <SvgIcon name="x" />
                </button>
            </span>
        </div>
    </div>
</template>
