import { requireStudent, type AuthContext } from '../_shared/auth.ts';
import { detectTimetableConflicts } from '../_shared/conflict-check.ts';
import { createEdgeHandler, extractSubPath, serveIfDeno } from '../_shared/edge-runner.ts';
import { HttpError, jsonOk, readJsonBody } from '../_shared/http.ts';
import { createSupabaseAuthContext, getServiceClient } from '../_shared/supabase-adapter.ts';
import {
    assertNoUnknownKeys,
    optionalText,
    parseOptionalVersion,
    requireTerm,
    requireText,
    requireUuid,
} from '../_shared/validation.ts';

export const VALID_TIMETABLE_COLOR_KEYS = new Set([
    'default', 'sky', 'indigo', 'teal', 'emerald', 'amber', 'rose', 'plum', 'slate',
]);

export interface TimetableSummary {
    id: string;
    user_id: string;
    name: string;
    semester: string;
    version: number;
    course_ids: string[];
    created_at: string;
    updated_at: string;
}

export interface ImportTimetableItemInput {
    full_code?: string;
    course_code?: string;
    color_key: string;
    note: string;
}

export interface TimetablesStore {
    listTimetables(userId: string): Promise<TimetableSummary[]>;
    getTimetableDetail(userId: string, timetableId: string): Promise<Record<string, unknown> | null>;
    getLatestActiveSemester?(): Promise<string | null>;
    getTimetableSemester?(userId: string, timetableId: string): Promise<string | null>;
    createTimetable(userId: string, input: { name: string; semester: string; courseId?: string }): Promise<TimetableSummary>;
    renameTimetable(userId: string, timetableId: string, name: string, expectedVersion: number | null): Promise<TimetableSummary>;
    deleteTimetable(userId: string, timetableId: string): Promise<boolean>;
    addCourse(userId: string, timetableId: string, courseId: string, colorKey?: string, note?: string): Promise<Record<string, unknown>>;
    updateCourseMeta?(userId: string, timetableId: string, courseId: string, input: { color_key?: string; note?: string }): Promise<Record<string, unknown>>;
    importTimetable?(userId: string, input: { name: string; semester: string; items: ImportTimetableItemInput[] }): Promise<Record<string, unknown>>;
    removeCourse(userId: string, timetableId: string, courseId: string): Promise<boolean>;
}

const CREATE_KEYS = new Set(['name', 'semester', 'courseId']);
const RENAME_KEYS = new Set(['name', 'version']);
const COURSE_META_KEYS = new Set(['color_key', 'note']);
const IMPORT_KEYS = new Set(['name', 'semester', 'items']);
const IMPORT_ITEM_KEYS = new Set(['full_code', 'course_code', 'course_name', 'color_key', 'note']);
const MAX_IMPORT_ITEMS = 30;

function parseColorKey(value: unknown, required = false): string | undefined {
    if (value === undefined || value === null) {
        if (required) throw new HttpError(422, 'INVALID_COLOR_KEY', '請提供有效的色塊代碼');
        return undefined;
    }
    const key = String(value).trim();
    if (!VALID_TIMETABLE_COLOR_KEYS.has(key)) {
        throw new HttpError(422, 'INVALID_COLOR_KEY', `不支援的色塊代碼：${key}`);
    }
    return key;
}

function createSupabaseTimetablesStore(): TimetablesStore {
    return {
        async listTimetables(userId) {
            const client = getServiceClient();
            const { data, error } = await client
                .from('timetables')
                .select('id, user_id, name, semester, version, created_at, updated_at, timetable_courses(course_id)')
                .eq('user_id', userId)
                .order('updated_at', { ascending: false });
            if (error) throw error;
            return (data ?? []).map(row => ({
                id: String(row.id),
                user_id: String(row.user_id),
                name: String(row.name),
                semester: String(row.semester),
                version: Number(row.version),
                course_ids: Array.isArray(row.timetable_courses)
                    ? row.timetable_courses.map((item: { course_id: string }) => item.course_id)
                    : [],
                created_at: String(row.created_at),
                updated_at: String(row.updated_at),
            }));
        },
        async getTimetableDetail(userId, timetableId) {
            const client = getServiceClient();
            const { data: plan, error } = await client
                .from('timetables')
                .select(`
                    id, user_id, name, semester, version, created_at, updated_at,
                    timetable_courses(
                        course_id, color_key, note, created_at,
                        courses(id, course_key, semester, full_code, course_code, section, course_name, english_name,
                                credits, hours, course_type_code, course_type, grade, class_group, is_closed, is_archived,
                                source_serial, main_teacher, teachers, enrollment_total, enrollment_male, enrollment_female, remarks,
                                departments(department_code, department_name),
                                course_meetings(weekday, periods, periods_text, weeks, weeks_text, classroom))
                    )
                `)
                .eq('id', timetableId)
                .eq('user_id', userId)
                .maybeSingle();
            if (error) throw error;
            if (!plan) return null;

            const tcRows = Array.isArray(plan.timetable_courses) ? plan.timetable_courses : [];
            const activeCourses: Array<Record<string, unknown>> = [];
            const unavailableCourseIds: string[] = [];

            for (const item of tcRows) {
                const row = item as Record<string, unknown>;
                const c = row.courses as Record<string, unknown> | null;
                if (!c || c.is_archived) {
                    unavailableCourseIds.push(String(row.course_id));
                    continue;
                }
                const dept = c.departments as { department_code?: string; department_name?: string } | null;
                const meetings = Array.isArray(c.course_meetings)
                    ? c.course_meetings.map((m: Record<string, unknown>) => ({
                        weekday: Number(m.weekday),
                        periods: Array.isArray(m.periods) ? m.periods.map(Number) : [],
                        periods_text: String(m.periods_text ?? ''),
                        weeks: Array.isArray(m.weeks) ? m.weeks.map(Number) : null,
                        weeks_text: String(m.weeks_text ?? ''),
                        classroom: String(m.classroom ?? ''),
                    }))
                    : [];
                activeCourses.push({
                    ...c,
                    credits: Number(c.credits),
                    hours: Number(c.hours),
                    main_teacher: String(c.main_teacher ?? ''),
                    teachers: String(c.teachers ?? ''),
                    enrollment_total: Number(c.enrollment_total ?? 0),
                    enrollment_male: Number(c.enrollment_male ?? 0),
                    enrollment_female: Number(c.enrollment_female ?? 0),
                    remarks: String(c.remarks ?? ''),
                    department_code: dept?.department_code ?? '',
                    department_name: dept?.department_name ?? '',
                    color_key: String(row.color_key ?? 'default'),
                    note: String(row.note ?? ''),
                    meetings,
                });
            }

            const conflicts = detectTimetableConflicts(
                activeCourses.map(c => ({
                    id: String(c.id),
                    course_name: String(c.course_name),
                    meetings: c.meetings as Array<{ weekday: number; periods: number[]; weeks: number[] | null }>,
                })),
            );

            const totalCredits = Math.round(
                activeCourses.reduce((sum, c) => sum + Number(c.credits), 0) * 100,
            ) / 100;

            return {
                id: plan.id,
                user_id: plan.user_id,
                name: plan.name,
                semester: plan.semester,
                version: plan.version,
                created_at: plan.created_at,
                updated_at: plan.updated_at,
                courses: activeCourses,
                unavailable_course_ids: unavailableCourseIds,
                total_credits: totalCredits,
                conflicts,
            };
        },
        async getLatestActiveSemester() {
            const client = getServiceClient();
            const { data, error } = await client
                .from('courses')
                .select('semester')
                .eq('is_archived', false)
                .order('semester', { ascending: false })
                .limit(1)
                .maybeSingle();
            if (error) throw error;
            return data?.semester ? String(data.semester) : null;
        },
        async getTimetableSemester(userId, timetableId) {
            const client = getServiceClient();
            const { data, error } = await client
                .from('timetables')
                .select('semester')
                .eq('id', timetableId)
                .eq('user_id', userId)
                .maybeSingle();
            if (error) throw error;
            return data?.semester ? String(data.semester) : null;
        },
        async createTimetable(userId, { name, semester, courseId }) {
            const client = getServiceClient();
            const { data: created, error } = await client
                .from('timetables')
                .insert({ user_id: userId, name, semester })
                .select('id, user_id, name, semester, version, created_at, updated_at')
                .single();
            if (error) throw error;

            if (courseId) {
                const { error: addErr } = await client.rpc('rpc_add_timetable_course', {
                    p_user_id: userId,
                    p_timetable_id: created.id,
                    p_course_id: courseId,
                    p_color_key: 'default',
                    p_note: '',
                });
                if (addErr) {
                    await client.from('timetables').delete().eq('id', created.id).eq('user_id', userId);
                    throw addErr;
                }
            }

            return {
                ...created,
                course_ids: courseId ? [courseId] : [],
            } as TimetableSummary;
        },
        async renameTimetable(userId, timetableId, name, expectedVersion) {
            const client = getServiceClient();
            let query = client
                .from('timetables')
                .update({ name })
                .eq('id', timetableId)
                .eq('user_id', userId);
            if (expectedVersion !== null) query = query.eq('version', expectedVersion);
            const { data, error } = await query
                .select('id, user_id, name, semester, version, created_at, updated_at')
                .maybeSingle();
            if (error) throw error;
            if (!data) {
                throw new HttpError(409, 'TIMETABLE_UPDATE_CONFLICT', '課表不存在、無權限或版本已過期');
            }
            return { ...data, course_ids: [] } as TimetableSummary;
        },
        async deleteTimetable(userId, timetableId) {
            const client = getServiceClient();
            const { data, error } = await client
                .from('timetables')
                .delete()
                .eq('id', timetableId)
                .eq('user_id', userId)
                .select('id');
            if (error) throw error;
            return (data ?? []).length > 0;
        },
        async addCourse(userId, timetableId, courseId, colorKey = 'default', note = '') {
            const client = getServiceClient();
            const { data, error } = await client.rpc('rpc_add_timetable_course', {
                p_user_id: userId,
                p_timetable_id: timetableId,
                p_course_id: courseId,
                p_color_key: colorKey,
                p_note: note,
            });
            if (error) throw error;
            return (data ?? {}) as Record<string, unknown>;
        },
        async updateCourseMeta(userId, timetableId, courseId, { color_key, note }) {
            const client = getServiceClient();
            const { data, error } = await client.rpc('rpc_update_timetable_course_meta', {
                p_user_id: userId,
                p_timetable_id: timetableId,
                p_course_id: courseId,
                p_color_key: color_key ?? null,
                p_note: note ?? null,
            });
            if (error) throw error;
            return (data ?? {}) as Record<string, unknown>;
        },
        async importTimetable(userId, { name, semester, items }) {
            const client = getServiceClient();
            const fullCodes = [...new Set(items.map(i => i.full_code).filter(Boolean) as string[])];
            const courseCodes = [...new Set(items.map(i => i.course_code).filter(Boolean) as string[])];

            const byFull = new Map<string, { id: string; is_closed: boolean }>();
            const byCode = new Map<string, { id: string; is_closed: boolean }>();

            if (fullCodes.length) {
                const { data, error } = await client
                    .from('courses')
                    .select('id, full_code, course_code, is_closed')
                    .eq('semester', semester)
                    .eq('is_archived', false)
                    .in('full_code', fullCodes);
                if (error) throw error;
                for (const row of data ?? []) {
                    byFull.set(String(row.full_code).toUpperCase(), { id: String(row.id), is_closed: Boolean(row.is_closed) });
                }
            }
            if (courseCodes.length) {
                const { data, error } = await client
                    .from('courses')
                    .select('id, full_code, course_code, is_closed')
                    .eq('semester', semester)
                    .eq('is_archived', false)
                    .in('course_code', courseCodes);
                if (error) throw error;
                for (const row of data ?? []) {
                    const code = String(row.course_code).toUpperCase();
                    if (!byCode.has(code)) {
                        byCode.set(code, { id: String(row.id), is_closed: Boolean(row.is_closed) });
                    }
                }
            }

            const created = await this.createTimetable(userId, { name, semester });
            let importedCount = 0;
            const skipped: Array<{ identifier: string; reason: string }> = [];

            for (const item of items) {
                const fullKey = item.full_code?.toUpperCase() ?? '';
                const codeKey = item.course_code?.toUpperCase() ?? '';
                const identifier = fullKey || codeKey || 'unknown';
                const match = (fullKey ? byFull.get(fullKey) : undefined) ?? (codeKey ? byCode.get(codeKey) : undefined);

                if (!match) {
                    skipped.push({ identifier, reason: 'not_found' });
                    continue;
                }
                if (match.is_closed) {
                    skipped.push({ identifier, reason: 'closed' });
                    continue;
                }

                try {
                    await this.addCourse(userId, created.id, match.id, item.color_key, item.note);
                    importedCount += 1;
                } catch (err) {
                    const msg = err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : '';
                    if (msg.includes('TIMETABLE_CONFLICT')) skipped.push({ identifier, reason: 'conflict' });
                    else if (msg.includes('DUPLICATE_COURSE')) skipped.push({ identifier, reason: 'duplicate' });
                    else skipped.push({ identifier, reason: 'rejected' });
                }
            }

            const detail = await this.getTimetableDetail(userId, created.id);
            return {
                timetable: detail ?? created,
                importedCount,
                skipped,
            };
        },
        async removeCourse(userId, timetableId, courseId) {
            const client = getServiceClient();
            const { data: ownerCheck, error: ownerErr } = await client
                .from('timetables')
                .select('id')
                .eq('id', timetableId)
                .eq('user_id', userId)
                .maybeSingle();
            if (ownerErr) throw ownerErr;
            if (!ownerCheck) {
                throw new HttpError(404, 'TIMETABLE_NOT_FOUND', '找不到課表或無存取權限');
            }
            const { data, error } = await client
                .from('timetable_courses')
                .delete()
                .eq('timetable_id', timetableId)
                .eq('course_id', courseId)
                .select('id');
            if (error) throw error;
            return (data ?? []).length > 0;
        },
    };
}

function parseImportItems(rawItems: unknown): ImportTimetableItemInput[] {
    if (!Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > MAX_IMPORT_ITEMS) {
        throw new HttpError(422, 'INVALID_IMPORT_ITEMS', `匯入課程筆數須介於 1 至 ${MAX_IMPORT_ITEMS} 筆`);
    }
    return rawItems.map((raw, idx) => {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            throw new HttpError(422, 'INVALID_IMPORT_ITEM', `第 ${idx + 1} 筆課程格式不正確`);
        }
        const obj = raw as Record<string, unknown>;
        assertNoUnknownKeys(obj, IMPORT_ITEM_KEYS, `第 ${idx + 1} 筆匯入課程`);
        const full_code = optionalText(obj.full_code, 'full_code', 24).toUpperCase();
        const course_code = optionalText(obj.course_code, 'course_code', 24).toUpperCase();
        if (!full_code && !course_code) {
            throw new HttpError(422, 'MISSING_COURSE_CODE', `第 ${idx + 1} 筆匯入課程缺少科目代碼`);
        }
        const color_key = parseColorKey(obj.color_key ?? 'default', true) ?? 'default';
        const note = optionalText(obj.note, '課表筆記', 200);
        return { full_code: full_code || undefined, course_code: course_code || undefined, color_key, note };
    });
}

export function createTimetablesHandler(
    store: TimetablesStore = createSupabaseTimetablesStore(),
    authCtx: AuthContext = createSupabaseAuthContext(),
) {
    return createEdgeHandler(async (req, requestId, corsHeaders) => {
        const profile = await requireStudent(req, authCtx);
        const url = new URL(req.url);
        const path = extractSubPath(req, 'timetables');

        if (path === '/import' && req.method === 'POST') {
            if (!store.importTimetable) {
                throw new HttpError(501, 'IMPORT_NOT_SUPPORTED', '課表匯入功能尚未啟用');
            }
            const body = await readJsonBody(req);
            assertNoUnknownKeys(body, IMPORT_KEYS, '匯入課表');
            const name = requireText(body.name, '課表名稱', 1, 60);
            const semester = requireTerm(body.semester, 'semester');
            const latestSemester = await store.getLatestActiveSemester?.();
            if (latestSemester && semester !== latestSemester) {
                throw new HttpError(
                    422,
                    'PAST_SEMESTER_NOT_PLANNABLE',
                    `預排課表僅開放匯入最新學期課程（${latestSemester}）`,
                );
            }
            const items = parseImportItems(body.items);
            const result = await store.importTimetable(profile.id, { name, semester, items });
            return jsonOk(result, requestId, corsHeaders, { status: 201 });
        }

        if (path === '/' || path === '') {
            if (req.method === 'GET') {
                const plans = await store.listTimetables(profile.id);
                const includeFirst = url.searchParams.get('includeFirstDetail') === '1';
                if (includeFirst && plans.length > 0) {
                    const firstDetail = await store.getTimetableDetail(profile.id, plans[0].id);
                    return jsonOk(plans, requestId, corsHeaders, { meta: { firstDetail } });
                }
                return jsonOk(plans, requestId, corsHeaders);
            }
            if (req.method === 'POST') {
                const body = await readJsonBody(req);
                assertNoUnknownKeys(body, CREATE_KEYS, '建立課表');
                const name = requireText(body.name, '課表名稱', 1, 60);
                const semester = requireTerm(body.semester, 'semester');
                const latestSemester = await store.getLatestActiveSemester?.();
                if (latestSemester && semester !== latestSemester) {
                    throw new HttpError(
                        422,
                        'PAST_SEMESTER_NOT_PLANNABLE',
                        `預排課表僅開放規劃最新學期課程（${latestSemester}）`,
                    );
                }
                const courseId = body.courseId ? requireUuid(body.courseId, 'courseId') : undefined;
                const created = await store.createTimetable(profile.id, { name, semester, courseId });
                return jsonOk(created, requestId, corsHeaders, { status: 201 });
            }
        }

        const planMatch = /^\/([^/]+)$/u.exec(path);
        if (planMatch) {
            const timetableId = requireUuid(planMatch[1], 'timetableId');
            if (req.method === 'GET') {
                const detail = await store.getTimetableDetail(profile.id, timetableId);
                if (!detail) throw new HttpError(404, 'TIMETABLE_NOT_FOUND', '找不到指定預排課表');
                return jsonOk(detail, requestId, corsHeaders);
            }
            if (req.method === 'PATCH') {
                const body = await readJsonBody(req);
                assertNoUnknownKeys(body, RENAME_KEYS, '更新課表名稱');
                const name = requireText(body.name, '課表名稱', 1, 60);
                const version = parseOptionalVersion(body.version);
                const updated = await store.renameTimetable(profile.id, timetableId, name, version);
                return jsonOk(updated, requestId, corsHeaders);
            }
            if (req.method === 'DELETE') {
                const deleted = await store.deleteTimetable(profile.id, timetableId);
                if (!deleted) throw new HttpError(404, 'TIMETABLE_NOT_FOUND', '找不到指定預排課表');
                return jsonOk({ deleted: true }, requestId, corsHeaders);
            }
        }

        const courseMatch = /^\/([^/]+)\/courses\/([^/]+)$/u.exec(path);
        if (courseMatch) {
            const timetableId = requireUuid(courseMatch[1], 'timetableId');
            const courseId = requireUuid(courseMatch[2], 'courseId');
            if (req.method === 'PUT') {
                const [latestSemester, planSemester] = await Promise.all([
                    store.getLatestActiveSemester ? store.getLatestActiveSemester() : Promise.resolve(null),
                    store.getTimetableSemester ? store.getTimetableSemester(profile.id, timetableId) : Promise.resolve(null),
                ]);
                if (latestSemester && planSemester && planSemester !== latestSemester) {
                    throw new HttpError(
                        422,
                        'PAST_SEMESTER_NOT_PLANNABLE',
                        `預排課表僅開放規劃最新學期課程（${latestSemester}）`,
                    );
                }
                const result = await store.addCourse(profile.id, timetableId, courseId);
                return jsonOk(result, requestId, corsHeaders);
            }
            if (req.method === 'PATCH') {
                if (!store.updateCourseMeta) {
                    throw new HttpError(501, 'META_UPDATE_NOT_SUPPORTED', '色塊與筆記更新尚未啟用');
                }
                const body = await readJsonBody(req);
                assertNoUnknownKeys(body, COURSE_META_KEYS, '更新課程色塊與筆記');
                const color_key = Object.hasOwn(body, 'color_key') ? parseColorKey(body.color_key, true) : undefined;
                const note = Object.hasOwn(body, 'note') ? optionalText(body.note, '課表筆記', 200) : undefined;
                if (color_key === undefined && note === undefined) {
                    throw new HttpError(422, 'EMPTY_META_UPDATE', '請指定要更新的色塊或筆記');
                }
                const updated = await store.updateCourseMeta(profile.id, timetableId, courseId, { color_key, note });
                return jsonOk(updated, requestId, corsHeaders);
            }
            if (req.method === 'DELETE') {
                const removed = await store.removeCourse(profile.id, timetableId, courseId);
                if (!removed) throw new HttpError(404, 'TIMETABLE_COURSE_NOT_FOUND', '該課程不在課表中');
                return jsonOk({ removed: true }, requestId, corsHeaders);
            }
        }

        throw new HttpError(405, 'METHOD_OR_ROUTE_NOT_ALLOWED', '不支援的課表操作');
    }, { rateLimitScope: 'timetables', maxRequestsPerMinute: 120 });
}

serveIfDeno(createTimetablesHandler());
