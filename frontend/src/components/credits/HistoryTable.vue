<script setup>
import { formatNumber, termLabel } from '../../core/format.js';
import { courseTitleForLang, t } from '../../i18n/index.js';

defineProps({ records: { type: Array, required: true } });

const CATEGORIES = [
    'general_required', 'university_mandatory', 'department_mandatory', 'major_required',
    'general_elective', 'major_elective', 'other',
];
const COUNTING = {
    counted: { label: 'credits.counted', style: 'counted' },
    excluded_retake: { label: 'credits.retake', style: 'excluded_retake' },
    excluded_failed: { label: 'credits.failed', style: 'excluded_failed' },
};

const categoryLabel = key => (CATEGORIES.includes(key) ? t(`credits.cat.${key}`) : key);
const counting = status => COUNTING[status] ?? COUNTING.excluded_failed;
</script>

<template>
    <div class="credit-panel">
        <h2>{{ t('credits.historyTitle', { count: records.length }) }}</h2>
        <div class="demo-table-wrap">
            <table class="demo-table">
                <thead>
                    <tr>
                        <th scope="col">{{ t('detail.semester') }}</th>
                        <th scope="col">{{ t('credits.thCourse') }}</th>
                        <th scope="col">{{ t('credits.thType') }}</th>
                        <th scope="col">{{ t('search.thCredits') }}</th>
                        <th scope="col">{{ t('credits.thGrade') }}</th>
                        <th scope="col">{{ t('detail.status') }}</th>
                        <th scope="col">{{ t('credits.thCounted') }}</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-if="!records.length"><td colspan="7">{{ t('credits.noRecords') }}</td></tr>
                    <tr v-for="(record, index) in records" :key="record.id ?? index">
                        <td>{{ termLabel(record.semester) }}</td>
                        <td><strong>{{ courseTitleForLang(record) }}</strong><span class="course-meta">{{ record.course_code }}</span></td>
                        <td>{{ t(record.course_type === 'required' ? 'credits.required' : 'credits.elective') }} · {{ categoryLabel(record.course_category) }}</td>
                        <td>{{ formatNumber(record.numeric_credits) }}</td>
                        <td>{{ record.grade || '—' }}</td>
                        <td>
                            <span class="status-pill" :class="record.status === 'passed' ? 'passed' : 'failed'">
                                {{ t(record.status === 'passed' ? 'credits.passed' : 'credits.failed') }}
                            </span>
                        </td>
                        <td><span class="status-pill" :class="counting(record.counting_status).style">{{ t(counting(record.counting_status).label) }}</span></td>
                    </tr>
                </tbody>
            </table>
        </div>
    </div>
</template>
