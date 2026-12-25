import { normalizeText } from '../core/course-schema.mjs';
import {
    askConfirm,
    el,
    formatNumber,
    issueFormCsrfToken,
    node,
    openDialog,
    optionEl,
    termLabel,
    verifyFormCsrfToken,
} from '../core/dom.mjs';
import { t } from '../core/i18n.mjs';
import {
    adminAddCompletedCourse,
    adminCreateGraduationRequirement,
    adminCreateStudentAccount,
    adminListAuditLogs,
    adminListGraduationRequirements,
    adminListStudentCompleted,
    adminListUsers,
    adminUpdateCompletedCourse,
    adminUpdateGraduationRequirement,
    adminUpdateStudentProfile,
    adminVoidCompletedCourse,
    parseTranscriptCsv,
} from '../services/admin-service.mjs';

const PAGE_SIZE = 20;
const TAB_CACHE_TTL_MS = 60_000;
const AUDIT_CACHE_TTL_MS = 20_000;
const FULL_DIRECTORY_LIMIT = 1000;

function updatePagerUI(prefix, page, total, countOnPage) {
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const start = (page - 1) * PAGE_SIZE;
    const countEl = el(`${prefix}-count`);
    if (countEl) {
        countEl.textContent = countOnPage
            ? t('admin.pager', { start: start + 1, end: start + countOnPage, total, page, totalPages })
            : t('admin.pagerZeroSimple');
    }
    const prevBtn = el(`${prefix}-prev`);
    const nextBtn = el(`${prefix}-next`);
    if (prevBtn) prevBtn.disabled = page <= 1;
    if (nextBtn) nextBtn.disabled = page >= totalPages;
}

function filterUsersList(items, { q = '', role = '', departmentId = '', admissionYear = null, isActive = '' }) {
    const qNorm = normalizeText(q);
    return items.filter(u => {
        if (role && u.role !== role) return false;
        if (departmentId && u.department_id !== departmentId) return false;
        if (admissionYear !== null && admissionYear !== undefined && Number(u.admission_year) !== admissionYear) return false;
        if (isActive === 'true' && !u.is_active) return false;
        if (isActive === 'false' && u.is_active) return false;
        if (qNorm) {
            const hay = `${normalizeText(u.account_id)} ${normalizeText(u.full_name)} ${normalizeText(u.email)}`;
            if (!hay.includes(qNorm)) return false;
        }
        return true;
    });
}

function translateAuditOutcome(outcome) {
    if (outcome === 'success') return t('admin.outcomeSuccess');
    if (outcome === 'denied') return t('admin.outcomeDenied');
    if (outcome === 'error') return t('admin.outcomeError');
    return String(outcome ?? '');
}

export function bindAdminAcademicView({ getDepartments, run, notice }) {
    let selectedStudent = null;
    let studentRecords = [];
    let editingRecord = null;
    let editingRequirement = null;
    let studentPage = 1;
    let userPage = 1;
    let auditPage = 1;
    let studentSearchTimer = null;
    let userSearchTimer = null;
    let allUsersDirectory = null;
    let allUsersInFlight = null;
    let lastStudentsState = { list: [], total: 0 };
    let lastUsersState = { users: [], total: 0 };
    let lastReqs = [];
    let lastAuditState = { logs: [], total: 0 };
    const studentsCache = new Map();
    const reqCache = new Map();
    const usersCache = new Map();
    const auditCache = new Map();

    function resetCache() {
        allUsersDirectory = null;
        allUsersInFlight = null;
        studentsCache.clear();
        reqCache.clear();
        usersCache.clear();
        auditCache.clear();
        selectedStudent = null;
        studentRecords = [];
        lastStudentsState = { list: [], total: 0 };
        lastUsersState = { users: [], total: 0 };
        lastReqs = [];
        lastAuditState = { logs: [], total: 0 };
        const detailEl = el('admin-student-detail');
        if (detailEl) detailEl.hidden = true;
    }

    function invalidateMutationCaches({ students = false, requirements = false, users = false } = {}) {
        if (students || users) allUsersDirectory = null;
        if (students) studentsCache.clear();
        if (requirements) reqCache.clear();
        if (users) usersCache.clear();
        auditCache.clear();
    }

    function fillDeptOptions(selectEl, includeBlank = false, useCodeValue = false) {
        if (!selectEl) return;
        const cur = selectEl.value;
        const opts = getDepartments().map(d => optionEl(
            useCodeValue ? d.department_code : d.id,
            `${d.department_code} ${d.department_name}`,
        ));
        selectEl.replaceChildren(...(includeBlank ? [optionEl('', t('admin.noDeptOption')), ...opts] : opts));
        if (cur) selectEl.value = cur;
    }

    function renderStudentRecordsTable() {
        const tbody = el('admin-completed-rows');
        if (!tbody) return;
        if (!studentRecords.length) {
            tbody.replaceChildren(node('tr', {}, node('td', { attrs: { colspan: '6' }, text: t('admin.noRecords') })));
            return;
        }
        tbody.replaceChildren(...studentRecords.map(rec => {
            const typeText = rec.course_type === 'required' ? t('admin.typeRequired') : t('admin.typeElective');
            const statusText = rec.status === 'passed' ? t('admin.statusPassed') : t('admin.statusFailed');
            return node('tr', {},
                node('td', { text: termLabel(rec.semester) }),
                node('td', {}, node('strong', { text: rec.course_name }), node('span', { className: 'course-meta', text: rec.course_code })),
                node('td', { text: `${typeText} · ${formatNumber(rec.credits)} ${t('schedule.creditUnit')}` }),
                node('td', { text: rec.grade || '—' }),
                node('td', {}, node('span', { className: `status-pill ${rec.status}`, text: statusText })),
                node('td', {}, node('div', { className: 'demo-actions' },
                    node('button', {
                        className: 'button small', attrs: { type: 'button' }, text: t('common.edit'),
                        on: { click: () => openRecordDialog(rec) },
                    }),
                    node('button', {
                        className: 'button small danger-button', attrs: { type: 'button' }, text: t('common.delete'),
                        on: {
                            click: () => void run(async () => {
                                const ok = await askConfirm(
                                    t('admin.recordDeleteTitle'),
                                    t('admin.recordDeleteMsg', { name: rec.course_name, term: termLabel(rec.semester) }),
                                    t('common.delete'),
                                );
                                if (!ok) return;
                                await adminVoidCompletedCourse(rec.id, t('admin.recordDeleteReason'), rec.version);
                                await loadStudentRecords(selectedStudent);
                                notice(t('admin.recordDeleted'));
                            }),
                        },
                    }),
                )),
            );
        }));
    }

    async function loadStudentRecords(student) {
        selectedStudent = student;
        const idPart = student.account_id ? `${student.account_id} · ` : '';
        el('admin-selected-student').textContent = `${idPart}${student.full_name || ''}`;
        el('admin-student-detail').hidden = false;
        const form = el('admin-student-profile-form');
        fillDeptOptions(form.elements.department_id, true);
        form.elements.full_name.value = student.full_name || '';
        form.elements.department_id.value = student.department_id || '';
        form.elements.admission_year.value = student.admission_year ?? '';
        form.elements.is_active.checked = Boolean(student.is_active);

        const { data } = await adminListStudentCompleted(student.id);
        studentRecords = data ?? [];
        renderStudentRecordsTable();
    }

    function openRecordDialog(rec = null) {
        editingRecord = rec;
        const f = el('admin-record-form').elements;
        el('admin-record-dialog-title').textContent = t(rec ? 'admin.recordModalEdit' : 'admin.recordModalAdd');
        f.course_code.value = rec?.course_code ?? '';
        f.course_name.value = rec?.course_name ?? '';
        f.semester.value = rec?.semester ?? '1142';
        f.credits.value = rec?.credits ?? 2;
        f.course_type.value = rec?.course_type ?? 'required';
        f.course_category.value = rec?.course_category ?? 'major_required';
        f.grade.value = rec?.grade ?? '';
        f.status.value = rec?.status ?? 'passed';
        el('admin-record-error').hidden = true;
        openDialog('admin-record-dialog');
    }

    async function ensureUsersDirectory(force = false) {
        if (allUsersDirectory && !force) return allUsersDirectory;
        if (allUsersInFlight && !force) return allUsersInFlight;
        allUsersInFlight = (async () => {
            const res = await adminListUsers({ page: 1, pageSize: FULL_DIRECTORY_LIMIT });
            const items = res.data ?? [];
            const total = Number(res.meta?.total ?? items.length);
            allUsersDirectory = total <= items.length ? items : null;
            return allUsersDirectory;
        })();
        try {
            return await allUsersInFlight;
        } finally {
            allUsersInFlight = null;
        }
    }

    function readStudentSearchParams() {
        const q = el('admin-student-search-q')?.value.trim() ?? '';
        const departmentId = el('admin-student-search-dept')?.value ?? '';
        const yearText = el('admin-student-search-year')?.value.trim() ?? '';
        const admissionYear = yearText ? Number(yearText) : null;
        const isActive = el('admin-student-search-active')?.value ?? '';
        return { q, departmentId, admissionYear, isActive };
    }

    function renderStudentsRows(list, total) {
        lastStudentsState = { list, total };
        const tbody = el('admin-student-rows');
        tbody.replaceChildren(...(list.length ? list.map(u => {
            const dept = u.departments ? `${u.departments.department_code} ${u.departments.department_name}` : t('admin.deptUnset');
            const yearTxt = u.admission_year ? `${u.admission_year}${t('admin.yearSuffix')}` : t('admin.yearUnset');
            const statusCls = u.is_active ? 'passed' : 'failed';
            const statusTxt = u.is_active ? t('common.active') : t('common.inactive');
            return node('tr', {},
                node('td', { text: u.account_id || '—' }),
                node('td', { text: u.full_name || '—' }),
                node('td', { text: `${dept} / ${yearTxt}` }),
                node('td', {}, node('span', { className: `status-pill ${statusCls}`, text: statusTxt })),
                node('td', {}, node('button', {
                    className: 'button small primary',
                    attrs: { type: 'button' },
                    text: t('admin.manageRecords'),
                    on: { click: () => void run(() => loadStudentRecords(u)) },
                })),
            );
        }) : [node('tr', {}, node('td', { attrs: { colspan: '5' }, text: t('admin.noStudents') }))]));
        updatePagerUI('admin-student', studentPage, total, list.length);
    }

    function applyLocalStudentFilter() {
        const params = readStudentSearchParams();
        const filtered = filterUsersList(allUsersDirectory ?? [], { ...params, role: 'student' });
        const total = filtered.length;
        const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
        if (studentPage > totalPages) studentPage = totalPages;
        const start = (studentPage - 1) * PAGE_SIZE;
        renderStudentsRows(filtered.slice(start, start + PAGE_SIZE), total);
    }

    async function reloadStudents({ force = false } = {}) {
        const dir = await ensureUsersDirectory(force);
        if (dir) {
            applyLocalStudentFilter();
            return;
        }
        const { q, departmentId, admissionYear, isActive } = readStudentSearchParams();
        const cacheKey = `${q}\0${departmentId}\0${admissionYear ?? ''}\0${isActive}\0${studentPage}`;
        const cached = !force ? studentsCache.get(cacheKey) : null;
        let list;
        let total;
        if (cached && (Date.now() - cached.at) <= TAB_CACHE_TTL_MS) {
            ({ list, total } = cached);
        } else {
            const res = await adminListUsers({
                q,
                role: 'student',
                departmentId,
                admissionYear,
                isActive,
                page: studentPage,
                pageSize: PAGE_SIZE,
            });
            list = res.data ?? [];
            total = res.meta?.total ?? list.length;
            studentsCache.set(cacheKey, { list, total, at: Date.now() });
        }
        renderStudentsRows(list, total);
    }

    function renderRequirementsRows(rows) {
        lastReqs = rows;
        const tbody = el('admin-req-rows');
        tbody.replaceChildren(...(rows.length ? rows.map(r => {
            const dept = r.departments ? `${r.departments.department_code} ${r.departments.department_name}` : r.department_id;
            return node('tr', {},
                node('td', { text: dept }),
                node('td', { text: `${r.admission_year}${t('admin.acadYearSuffix')}` }),
                node('td', { text: formatNumber(r.required_total) }),
                node('td', { text: `${formatNumber(r.required_mandatory)} / ${formatNumber(r.required_elective)}` }),
                node('td', { text: r.rule_note || '—' }),
                node('td', {}, node('button', {
                    className: 'button small', attrs: { type: 'button' }, text: t('common.edit'),
                    on: { click: () => openRequirementDialog(r) },
                })),
            );
        }) : [node('tr', {}, node('td', { attrs: { colspan: '6' }, text: t('admin.noReqs') }))]));
    }

    async function reloadRequirements({ force = false } = {}) {
        const deptId = el('admin-req-dept-filter')?.value ?? '';
        const cached = !force ? reqCache.get(deptId) : null;
        let rows;
        if (cached && (Date.now() - cached.at) <= TAB_CACHE_TTL_MS) {
            rows = cached.rows;
        } else {
            const { data } = await adminListGraduationRequirements(deptId);
            rows = data ?? [];
            reqCache.set(deptId, { rows, at: Date.now() });
        }
        renderRequirementsRows(rows);
    }

    function openRequirementDialog(req = null) {
        editingRequirement = req;
        const f = el('admin-req-form').elements;
        fillDeptOptions(f.department_id, false);
        el('admin-req-dialog-title').textContent = t(req ? 'admin.editReq' : 'admin.newReq');
        f.department_id.value = req?.department_id ?? (getDepartments()[0]?.id || '');
        f.department_id.disabled = Boolean(req);
        f.admission_year.value = req?.admission_year ?? 114;
        f.admission_year.readOnly = Boolean(req);
        f.required_total.value = req?.required_total ?? 128;
        f.required_mandatory.value = req?.required_mandatory ?? 76;
        f.required_elective.value = req?.required_elective ?? 52;
        f.required_general.value = req?.required_general ?? '';
        f.retake_policy.value = req?.retake_policy ?? 'highest_credits_latest';
        f.rule_note.value = req?.rule_note ?? '';
        el('admin-req-error').hidden = true;
        openDialog('admin-req-dialog');
    }

    function readUserSearchParams() {
        const q = el('admin-user-search-q')?.value.trim() ?? '';
        const role = el('admin-user-search-role')?.value ?? '';
        const isActive = el('admin-user-search-active')?.value ?? '';
        return { q, role, isActive };
    }

    function renderUsersRows(users, total) {
        lastUsersState = { users, total };
        el('admin-all-users-rows').replaceChildren(...(users.length ? users.map(u => {
            const roleKey = u.role === 'admin' ? 'role.admin' : 'role.student';
            return node('tr', {},
                node('td', { text: u.account_id || '—' }),
                node('td', { text: u.full_name || '—' }),
                node('td', {}, node('span', { className: `role-tag ${u.role === 'admin' ? 'admin' : ''}`, text: t(roleKey) })),
                node('td', { text: u.is_active ? t('common.active') : t('common.inactive') }),
            );
        }) : [node('tr', {}, node('td', { attrs: { colspan: '4' }, text: t('admin.noUsers') }))]));
        updatePagerUI('admin-user', userPage, total, users.length);
    }

    function applyLocalUserFilter() {
        const params = readUserSearchParams();
        const filtered = filterUsersList(allUsersDirectory ?? [], params);
        const total = filtered.length;
        const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
        if (userPage > totalPages) userPage = totalPages;
        const start = (userPage - 1) * PAGE_SIZE;
        renderUsersRows(filtered.slice(start, start + PAGE_SIZE), total);
    }

    async function reloadUsersOnly({ force = false } = {}) {
        const dir = await ensureUsersDirectory(force);
        if (dir) {
            applyLocalUserFilter();
            return;
        }
        const { q, role, isActive } = readUserSearchParams();
        const cacheKey = `${q}\0${role}\0${isActive}\0${userPage}`;
        const cached = !force ? usersCache.get(cacheKey) : null;
        let users;
        let total;
        if (cached && (Date.now() - cached.at) <= TAB_CACHE_TTL_MS) {
            ({ users, total } = cached);
        } else {
            const res = await adminListUsers({ q, role, isActive, page: userPage, pageSize: PAGE_SIZE });
            users = res.data ?? [];
            total = res.meta?.total ?? users.length;
            usersCache.set(cacheKey, { users, total, at: Date.now() });
        }
        renderUsersRows(users, total);
    }

    function renderAuditRows(logs, total) {
        lastAuditState = { logs, total };
        el('admin-audit-rows').replaceChildren(...(logs.length ? logs.map(l => node('tr', {},
            node('td', { text: String(l.created_at ?? '').replace('T', ' ').slice(0, 19) }),
            node('td', { text: l.action }),
            node('td', { text: `${l.target_table}:${l.target_id}` }),
            node('td', { text: translateAuditOutcome(l.outcome) }),
        )) : [node('tr', {}, node('td', { attrs: { colspan: '4' }, text: t('admin.noAudit') }))]));
        updatePagerUI('admin-audit', auditPage, total, logs.length);
    }

    async function reloadAuditLogsOnly({ force = false } = {}) {
        const cached = !force ? auditCache.get(auditPage) : null;
        let logs;
        let total;
        if (cached && (Date.now() - cached.at) <= AUDIT_CACHE_TTL_MS) {
            ({ logs, total } = cached);
        } else {
            const res = await adminListAuditLogs(auditPage, PAGE_SIZE);
            logs = res.data ?? [];
            total = res.meta?.total ?? logs.length;
            auditCache.set(auditPage, { logs, total, at: Date.now() });
        }
        renderAuditRows(logs, total);
    }

    async function reloadUsersAndAudit(options) {
        await Promise.all([reloadUsersOnly(options), reloadAuditLogsOnly(options)]);
    }

    async function prefetchWorkspace() {
        await Promise.allSettled([
            ensureUsersDirectory(),
            reloadRequirements(),
            reloadAuditLogsOnly(),
        ]);
    }

    function initDepartmentFilter() {
        fillDeptOptions(el('admin-req-dept-filter'), true);
        const stuDept = el('admin-student-search-dept');
        if (stuDept) {
            const cur = stuDept.value;
            const depts = getDepartments();
            stuDept.replaceChildren(
                optionEl('', t('search.allDepartments')),
                ...depts.map(d => optionEl(d.id, `${d.department_code} ${d.department_name}`)),
            );
            if (cur) stuDept.value = cur;
        }
        const profileDept = el('admin-student-profile-form')?.elements?.department_id;
        if (profileDept) fillDeptOptions(profileDept, true);
    }

    function refreshLanguage() {
        initDepartmentFilter();
        if (allUsersDirectory) {
            applyLocalStudentFilter();
            applyLocalUserFilter();
        } else {
            renderStudentsRows(lastStudentsState.list, lastStudentsState.total);
            renderUsersRows(lastUsersState.users, lastUsersState.total);
        }
        renderRequirementsRows(lastReqs);
        renderAuditRows(lastAuditState.logs, lastAuditState.total);
        if (selectedStudent) renderStudentRecordsTable();
        if (el('admin-record-dialog')?.open) {
            el('admin-record-dialog-title').textContent = t(editingRecord ? 'admin.recordModalEdit' : 'admin.recordModalAdd');
        }
        if (el('admin-req-dialog')?.open) {
            el('admin-req-dialog-title').textContent = t(editingRequirement ? 'admin.editReq' : 'admin.newReq');
        }
    }

    const studentSearchForm = el('admin-student-search-form');
    studentSearchForm?.addEventListener('submit', e => {
        e.preventDefault();
        studentPage = 1;
        if (allUsersDirectory) applyLocalStudentFilter();
        else void run(() => reloadStudents({ force: true }));
    });
    studentSearchForm?.addEventListener('input', e => {
        studentPage = 1;
        if (allUsersDirectory) {
            applyLocalStudentFilter();
            return;
        }
        if (e.target.tagName === 'SELECT') {
            void run(() => reloadStudents({ force: true }));
            return;
        }
        clearTimeout(studentSearchTimer);
        studentSearchTimer = setTimeout(() => void run(reloadStudents), 250);
    });
    el('admin-student-search-reset')?.addEventListener('click', () => {
        studentSearchForm?.reset();
        studentPage = 1;
        if (allUsersDirectory) applyLocalStudentFilter();
        else void run(() => reloadStudents({ force: true }));
    });

    const userSearchForm = el('admin-user-search-form');
    userSearchForm?.addEventListener('submit', e => {
        e.preventDefault();
        userPage = 1;
        if (allUsersDirectory) applyLocalUserFilter();
        else void run(() => reloadUsersOnly({ force: true }));
    });
    userSearchForm?.addEventListener('input', e => {
        userPage = 1;
        if (allUsersDirectory) {
            applyLocalUserFilter();
            return;
        }
        if (e.target.tagName === 'SELECT') {
            void run(() => reloadUsersOnly({ force: true }));
            return;
        }
        clearTimeout(userSearchTimer);
        userSearchTimer = setTimeout(() => void run(reloadUsersOnly), 250);
    });
    el('admin-user-search-reset')?.addEventListener('click', () => {
        userSearchForm?.reset();
        userPage = 1;
        if (allUsersDirectory) applyLocalUserFilter();
        else void run(() => reloadUsersOnly({ force: true }));
    });

    el('admin-student-prev')?.addEventListener('click', () => {
        if (studentPage > 1) {
            studentPage -= 1;
            if (allUsersDirectory) applyLocalStudentFilter();
            else void run(reloadStudents);
        }
    });
    el('admin-student-next')?.addEventListener('click', () => {
        studentPage += 1;
        if (allUsersDirectory) applyLocalStudentFilter();
        else void run(reloadStudents);
    });
    el('admin-user-prev')?.addEventListener('click', () => {
        if (userPage > 1) {
            userPage -= 1;
            if (allUsersDirectory) applyLocalUserFilter();
            else void run(reloadUsersOnly);
        }
    });
    el('admin-user-next')?.addEventListener('click', () => {
        userPage += 1;
        if (allUsersDirectory) applyLocalUserFilter();
        else void run(reloadUsersOnly);
    });
    el('admin-audit-prev')?.addEventListener('click', () => {
        if (auditPage > 1) { auditPage -= 1; void run(reloadAuditLogsOnly); }
    });
    el('admin-audit-next')?.addEventListener('click', () => {
        auditPage += 1;
        void run(reloadAuditLogsOnly);
    });

    const createStudentForm = el('admin-create-student-form');
    if (createStudentForm) issueFormCsrfToken(createStudentForm);
    el('admin-create-student-btn')?.addEventListener('click', () => {
        const form = el('admin-create-student-form');
        form.reset();
        issueFormCsrfToken(form);
        fillDeptOptions(form.elements.department_code, true, true);
        el('admin-create-student-error').hidden = true;
        openDialog('admin-create-student-dialog');
    });
    createStudentForm?.addEventListener('submit', e => {
        e.preventDefault();
        const form = e.currentTarget;
        void (async () => {
            try {
                verifyFormCsrfToken(form);
                const f = form.elements;
                await adminCreateStudentAccount({
                    account_id: f.account_id.value.trim(),
                    full_name: f.full_name.value.trim(),
                    password: f.password.value,
                    department_code: f.department_code.value || null,
                    admission_year: f.admission_year.value ? Number(f.admission_year.value) : null,
                });
                el('admin-create-student-dialog').close();
                invalidateMutationCaches({ students: true, users: true });
                await reloadStudents({ force: true });
                notice(t('admin.studentCreated'));
            } catch (error) {
                el('admin-create-student-error').textContent = error.message;
                el('admin-create-student-error').hidden = false;
            }
        })();
    });

    el('admin-student-profile-form')?.addEventListener('submit', e => {
        e.preventDefault();
        if (!selectedStudent) return;
        const f = e.currentTarget.elements;
        void run(async () => {
            const updated = await adminUpdateStudentProfile(selectedStudent.id, {
                full_name: f.full_name.value.trim(),
                department_id: f.department_id.value || null,
                clear_department: !f.department_id.value,
                admission_year: f.admission_year.value ? Number(f.admission_year.value) : null,
                clear_admission_year: !f.admission_year.value,
                is_active: f.is_active.checked,
                version: selectedStudent.version,
            });
            selectedStudent = { ...selectedStudent, ...updated.data };
            invalidateMutationCaches({ students: true, users: true });
            await reloadStudents({ force: true });
            notice(t('admin.profileUpdated'));
        });
    });

    el('admin-add-completed-btn')?.addEventListener('click', () => openRecordDialog(null));
    el('admin-import-transcript-btn')?.addEventListener('click', () => {
        if (!selectedStudent) return;
        el('admin-transcript-csv-form')?.reset();
        el('admin-transcript-csv-error').hidden = true;
        openDialog('admin-import-transcript-dialog');
    });
    el('admin-transcript-csv-form')?.addEventListener('submit', e => {
        e.preventDefault();
        if (!selectedStudent) return;
        void (async () => {
            const errBox = el('admin-transcript-csv-error');
            errBox.hidden = true;
            try {
                const rows = parseTranscriptCsv(el('admin-transcript-csv-text').value);
                for (const row of rows) {
                    await adminAddCompletedCourse(selectedStudent.id, row);
                }
                el('admin-import-transcript-dialog').close();
                await loadStudentRecords(selectedStudent);
                notice(t('admin.csvImported', { count: rows.length }));
            } catch (error) {
                errBox.textContent = error.message;
                errBox.hidden = false;
            }
        })();
    });

    el('admin-record-form')?.addEventListener('submit', e => {
        e.preventDefault();
        if (!selectedStudent) return;
        void (async () => {
            try {
                const f = e.currentTarget.elements;
                const payload = {
                    course_code: f.course_code.value.trim().toUpperCase(),
                    course_name: f.course_name.value.trim(),
                    semester: f.semester.value.trim(),
                    credits: Number(f.credits.value),
                    course_type: f.course_type.value,
                    course_category: f.course_category.value,
                    grade: f.grade.value.trim(),
                    status: f.status.value,
                };
                if (editingRecord) {
                    payload.version = editingRecord.version;
                    await adminUpdateCompletedCourse(editingRecord.id, payload);
                } else {
                    await adminAddCompletedCourse(selectedStudent.id, payload);
                }
                el('admin-record-dialog').close();
                await loadStudentRecords(selectedStudent);
                notice(t(editingRecord ? 'admin.recordSavedEdit' : 'admin.recordSavedNew'));
            } catch (error) {
                el('admin-record-error').textContent = error.message;
                el('admin-record-error').hidden = false;
            }
        })();
    });

    el('admin-new-req-btn')?.addEventListener('click', () => openRequirementDialog(null));
    el('admin-req-dept-filter')?.addEventListener('change', () => void run(reloadRequirements));
    el('admin-req-form')?.addEventListener('submit', e => {
        e.preventDefault();
        void (async () => {
            try {
                const f = e.currentTarget.elements;
                const payload = {
                    required_total: Number(f.required_total.value),
                    required_mandatory: Number(f.required_mandatory.value),
                    required_elective: Number(f.required_elective.value),
                    required_general: f.required_general.value ? Number(f.required_general.value) : null,
                    retake_policy: f.retake_policy.value,
                    rule_note: f.rule_note.value.trim(),
                };
                if (editingRequirement) {
                    payload.version = editingRequirement.version;
                    await adminUpdateGraduationRequirement(editingRequirement.id, payload);
                } else {
                    payload.department_id = f.department_id.value;
                    payload.admission_year = Number(f.admission_year.value);
                    await adminCreateGraduationRequirement(payload);
                }
                el('admin-req-dialog').close();
                invalidateMutationCaches({ requirements: true });
                await reloadRequirements({ force: true });
                notice(t('admin.reqSaved'));
            } catch (error) {
                el('admin-req-error').textContent = error.message;
                el('admin-req-error').hidden = false;
            }
        })();
    });

    return {
        initDepartmentFilter,
        reloadStudents,
        reloadRequirements,
        reloadUsersAndAudit,
        prefetchWorkspace,
        refreshLanguage,
        resetCache,
    };
}
