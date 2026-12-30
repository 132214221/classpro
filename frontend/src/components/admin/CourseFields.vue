<script setup>
import { t } from '../../i18n/index.js';

/** 課程編輯表單的欄位區塊；form 為父元件的 reactive 物件。 */
defineProps({
    form: { type: Object, required: true },
    editing: { type: Boolean, required: true },
});

const OLD_CODE_FIELDS = [
    ['oldMainTeacherCode', 'detail.oldMainTeacher', 40],
    ['oldTeacherCodes', 'detail.oldTeachers', 1000],
    ['oldSubjectCode', 'detail.oldSubject', 40],
    ['oldScheduleCode', 'detail.oldScheduleCode', 40],
    ['oldScheduleName', 'detail.oldScheduleName', 80],
];
const LONG_FIELDS = [
    ['remarks', 'detail.remarks', 2000],
    ['chineseSummary', 'detail.zhSummary', 8000],
    ['englishSummary', 'detail.enSummary', 8000],
];
</script>

<template>
    <div class="demo-form">
        <label><span>{{ t('search.semester') }}</span><input v-model="form.semester" name="semester" required inputmode="numeric" maxlength="4" pattern="[0-9]{3}[12]" :readonly="editing"></label>
        <label><span>{{ t('admin.fieldFullCode') }}</span><input v-model="form.fullCode" name="fullCode" required maxlength="24" :readonly="editing"></label>
        <label><span>{{ t('search.code') }}</span><input v-model="form.code" name="code" required maxlength="24"></label>
        <label><span>{{ t('admin.fieldDeptCode') }}</span><input v-model="form.departmentCode" name="departmentCode" required maxlength="5" autocapitalize="characters" pattern="[0-9][0-9A-Z][0-9]{3}"></label>
        <label><span>{{ t('admin.fieldNameZh') }}</span><input v-model="form.name" name="name" required maxlength="120"></label>
        <label><span>{{ t('admin.fieldNameEn') }}</span><input v-model="form.englishName" name="englishName" maxlength="200"></label>
        <label><span>{{ t('search.classGroup') }}</span><input v-model="form.classGroup" name="classGroup" required maxlength="24"></label>
        <label><span>{{ t('search.grade') }}</span><input v-model="form.grade" name="grade" required maxlength="24"></label>
        <label><span>{{ t('admin.fieldSection') }}</span><input v-model="form.section" name="section" maxlength="24"></label>
        <label><span>{{ t('admin.fieldTypeCode') }}</span><input v-model="form.typeCode" name="typeCode" required maxlength="24"></label>
        <label><span>{{ t('admin.fieldTypeName') }}</span><input v-model="form.type" name="type" required maxlength="80"></label>
        <label><span>{{ t('search.thCredits') }}</span><input v-model="form.credits" name="credits" type="number" min="0" step="0.01" required></label>
        <label><span>{{ t('admin.fieldHours') }}</span><input v-model="form.hours" name="hours" type="number" min="0" step="0.01" required></label>
        <label><span>{{ t('detail.mainTeacher') }}</span><input v-model="form.mainTeacher" name="mainTeacher" maxlength="120"></label>
        <label><span>{{ t('detail.teachers') }}</span><input v-model="form.teachers" name="teachers" maxlength="1000"></label>
        <label><span>{{ t('admin.fieldTotalEnroll') }}</span><input v-model="form.enrollmentTotal" name="enrollmentTotal" type="number" min="0" max="10000" step="1"></label>
        <label><span>{{ t('admin.fieldMale') }}</span><input v-model="form.enrollmentMale" name="enrollmentMale" type="number" min="0" max="10000" step="1"></label>
        <label><span>{{ t('admin.fieldFemale') }}</span><input v-model="form.enrollmentFemale" name="enrollmentFemale" type="number" min="0" max="10000" step="1"></label>
        <label><span>{{ t('detail.serial') }}</span><input v-model="form.sourceSerial" name="sourceSerial" maxlength="24"></label>
        <label class="check-option"><input v-model="form.closed" name="closed" type="checkbox"><span>{{ t('admin.fieldClosed') }}</span></label>
    </div>
    <label v-for="[name, label, limit] in LONG_FIELDS" :key="name">
        <span>{{ t(label) }}</span><textarea v-model="form[name]" :name="name" rows="3" :maxlength="limit" />
    </label>
    <details class="detail-old-codes">
        <summary>{{ t('admin.fieldOldCodesOpt') }}</summary>
        <div class="demo-form">
            <label v-for="[name, label, limit] in OLD_CODE_FIELDS" :key="name">
                <span>{{ t(label) }}</span><input v-model="form[name]" :name="name" :maxlength="limit">
            </label>
        </div>
    </details>
</template>
