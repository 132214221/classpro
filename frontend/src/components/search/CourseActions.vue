<script setup>
import { computed, ref } from 'vue';
import { notify, run } from '../../composables/notice.js';
import { t } from '../../i18n/index.js';
import { closeCourseDetail, courseDetail } from '../../stores/course-detail.js';
import { isFavorited, toggleFavorite } from '../../stores/favorites.js';
import { addCourseToPlan, isCourseInTargetPlan, isPlannableSemester } from '../../stores/planner.js';

const props = defineProps({ course: { type: Object, required: true } });

const adding = ref(false);
const favorite = computed(() => isFavorited(props.course.id));
const plannable = computed(() => isPlannableSemester(props.course.semester));
const inPlan = computed(() => isCourseInTargetPlan(props.course.semester, props.course.id));
const addLabel = computed(() => {
    if (adding.value) return t('search.adding');
    if (props.course.is_closed) return t('search.closed');
    return t(inPlan.value ? 'search.addedPlan' : 'search.addPlan');
});

/** 由詳情視窗操作時，錯誤顯示在視窗內；其餘交給全站例外處理。 */
function perform(action) {
    void run(async () => {
        try {
            await action();
        } catch (error) {
            if (!courseDetail.open || error.status === 401) throw error;
            courseDetail.error = error.message;
        }
    });
}

const onFavorite = () => perform(async () => {
    const added = await toggleFavorite(props.course.id);
    notify(t(added ? 'search.favAdded' : 'search.favRemoved'));
});

const onAdd = () => perform(async () => {
    adding.value = true;
    try {
        await addCourseToPlan(props.course);
        closeCourseDetail();
    } finally {
        adding.value = false;
    }
});
</script>

<template>
    <button v-if="plannable" class="button small" type="button" :data-course-add="course.id" :disabled="course.is_closed || inPlan || adding" @click="onAdd">
        {{ addLabel }}
    </button>
    <button class="button small" :class="{ favorited: favorite }" type="button" :aria-pressed="favorite" :data-course-favorite="course.id" @click="onFavorite">
        {{ t(favorite ? 'search.faved' : 'search.fav') }}
    </button>
</template>
