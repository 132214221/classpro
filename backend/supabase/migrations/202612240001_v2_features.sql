-- =============================================================================
-- 北護課程查詢系統 v2 增量資料庫結構與 RPC
-- 包含：
--   1. timetable_courses 新增 color_key（課表自訂色塊）與 note（課表自訂筆記）
--   2. auth_captchas 一次性登入驗證碼表（嚴格 RLS，僅 service_role 存取）
--   3. rpc_add_timetable_course 擴充色塊／筆記支援，新增 rpc_update_timetable_course_meta
-- =============================================================================

ALTER TABLE public.timetable_courses
    ADD COLUMN IF NOT EXISTS color_key text NOT NULL DEFAULT 'default';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_tc_color_key'
          AND conrelid = 'public.timetable_courses'::regclass
    ) THEN
        ALTER TABLE public.timetable_courses
            ADD CONSTRAINT chk_tc_color_key
            CHECK (color_key IN ('default', 'sky', 'indigo', 'teal', 'emerald', 'amber', 'rose', 'plum', 'slate'));
    END IF;
END;
$$;

ALTER TABLE public.timetable_courses
    ADD COLUMN IF NOT EXISTS note text NOT NULL DEFAULT '';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_tc_note_len'
          AND conrelid = 'public.timetable_courses'::regclass
    ) THEN
        ALTER TABLE public.timetable_courses
            ADD CONSTRAINT chk_tc_note_len
            CHECK (length(note) <= 200);
    END IF;
END;
$$;

GRANT UPDATE (color_key, note) ON public.timetable_courses TO authenticated;

CREATE TABLE IF NOT EXISTS public.auth_captchas (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    answer_hash text NOT NULL CHECK (length(answer_hash) BETWEEN 32 AND 128),
    expires_at timestamptz NOT NULL,
    used_at timestamptz NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_auth_captchas_expires ON public.auth_captchas (expires_at);

ALTER TABLE public.auth_captchas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_captchas FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.auth_captchas FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.auth_captchas TO service_role;

DROP FUNCTION IF EXISTS public.rpc_add_timetable_course(uuid, uuid, uuid);
CREATE OR REPLACE FUNCTION public.rpc_add_timetable_course(
    p_user_id uuid,
    p_timetable_id uuid,
    p_course_id uuid,
    p_color_key text DEFAULT 'default',
    p_note text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user_active boolean;
    v_user_role text;
    v_timetable public.timetables%ROWTYPE;
    v_course public.courses%ROWTYPE;
    v_conflict_name text;
    v_conflict_day smallint;
    v_conflict_periods smallint[];
    v_conflict_weeks smallint[];
    v_color text := coalesce(nullif(trim(p_color_key), ''), 'default');
    v_note text := left(trim(coalesce(p_note, '')), 200);
BEGIN
    IF v_color NOT IN ('default', 'sky', 'indigo', 'teal', 'emerald', 'amber', 'rose', 'plum', 'slate') THEN
        RAISE EXCEPTION 'INVALID_COLOR_KEY: 不支援的課表色塊代碼' USING ERRCODE = 'P0001';
    END IF;

    SELECT is_active, role INTO v_user_active, v_user_role
    FROM public.profiles
    WHERE id = p_user_id;

    IF v_user_active IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'AUTH_INACTIVE: 帳號未啟用或不存在' USING ERRCODE = 'P0001';
    END IF;

    IF v_user_role IS DISTINCT FROM 'student' THEN
        RAISE EXCEPTION 'STUDENT_REQUIRED: 預排課表功能僅限學生帳號使用' USING ERRCODE = 'P0001';
    END IF;

    SELECT * INTO v_course
    FROM public.courses
    WHERE id = p_course_id
    FOR SHARE;

    IF NOT FOUND OR v_course.is_archived THEN
        RAISE EXCEPTION 'COURSE_NOT_FOUND: 找不到可加入的課程' USING ERRCODE = 'P0001';
    END IF;

    IF v_course.is_closed THEN
        RAISE EXCEPTION 'COURSE_CLOSED: 科目已關課，不能加入預排' USING ERRCODE = 'P0001';
    END IF;

    SELECT * INTO v_timetable
    FROM public.timetables
    WHERE id = p_timetable_id AND user_id = p_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'TIMETABLE_NOT_FOUND: 找不到預排課表或無存取權限' USING ERRCODE = 'P0001';
    END IF;

    IF v_timetable.semester <> v_course.semester THEN
        RAISE EXCEPTION 'SEMESTER_MISMATCH: 只能加入相同學期的課程' USING ERRCODE = 'P0001';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.timetable_courses tc
        WHERE tc.timetable_id = p_timetable_id AND tc.course_id = p_course_id
    ) THEN
        RAISE EXCEPTION 'DUPLICATE_COURSE: 這門課已在目前預排課表中' USING ERRCODE = 'P0001';
    END IF;

    SELECT
        other_c.course_name,
        m_new.weekday,
        ARRAY(SELECT unnest(m_new.periods) INTERSECT SELECT unnest(m_old.periods) ORDER BY 1),
        CASE
            WHEN m_new.weeks IS NULL OR m_old.weeks IS NULL THEN NULL
            ELSE ARRAY(SELECT unnest(m_new.weeks) INTERSECT SELECT unnest(m_old.weeks) ORDER BY 1)
        END
    INTO v_conflict_name, v_conflict_day, v_conflict_periods, v_conflict_weeks
    FROM public.timetable_courses tc
    JOIN public.courses other_c ON other_c.id = tc.course_id
    JOIN public.course_meetings m_old ON m_old.course_id = other_c.id
    JOIN public.course_meetings m_new ON m_new.course_id = p_course_id
    WHERE tc.timetable_id = p_timetable_id
      AND m_new.weekday = m_old.weekday
      AND m_new.periods && m_old.periods
      AND (
          m_new.weeks IS NULL
          OR m_old.weeks IS NULL
          OR m_new.weeks && m_old.weeks
      )
    LIMIT 1;

    IF v_conflict_name IS NOT NULL THEN
        RAISE EXCEPTION 'TIMETABLE_CONFLICT: 時段重疊：「%」與「%」無法加入同一課表', v_course.course_name, v_conflict_name
            USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO public.timetable_courses (timetable_id, course_id, semester, color_key, note)
    VALUES (p_timetable_id, p_course_id, v_timetable.semester, v_color, v_note);

    UPDATE public.timetables
    SET updated_at = now()
    WHERE id = p_timetable_id;

    RETURN jsonb_build_object(
        'timetable_id', p_timetable_id,
        'course_id', p_course_id,
        'semester', v_timetable.semester,
        'color_key', v_color,
        'note', v_note
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_update_timetable_course_meta(
    p_user_id uuid,
    p_timetable_id uuid,
    p_course_id uuid,
    p_color_key text DEFAULT NULL,
    p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user_active boolean;
    v_user_role text;
    v_row public.timetable_courses%ROWTYPE;
    v_color text;
    v_note text;
BEGIN
    SELECT is_active, role INTO v_user_active, v_user_role
    FROM public.profiles
    WHERE id = p_user_id;

    IF v_user_active IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'AUTH_INACTIVE: 帳號未啟用或不存在' USING ERRCODE = 'P0001';
    END IF;
    IF v_user_role IS DISTINCT FROM 'student' THEN
        RAISE EXCEPTION 'STUDENT_REQUIRED: 預排課表功能僅限學生帳號使用' USING ERRCODE = 'P0001';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.timetables t
        WHERE t.id = p_timetable_id AND t.user_id = p_user_id
    ) THEN
        RAISE EXCEPTION 'TIMETABLE_NOT_FOUND: 找不到預排課表或無存取權限' USING ERRCODE = 'P0001';
    END IF;

    SELECT * INTO v_row
    FROM public.timetable_courses tc
    WHERE tc.timetable_id = p_timetable_id AND tc.course_id = p_course_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'COURSE_NOT_FOUND: 該課程不在課表中' USING ERRCODE = 'P0001';
    END IF;

    v_color := CASE
        WHEN p_color_key IS NULL THEN v_row.color_key
        ELSE coalesce(nullif(trim(p_color_key), ''), 'default')
    END;
    IF v_color NOT IN ('default', 'sky', 'indigo', 'teal', 'emerald', 'amber', 'rose', 'plum', 'slate') THEN
        RAISE EXCEPTION 'INVALID_COLOR_KEY: 不支援的課表色塊代碼' USING ERRCODE = 'P0001';
    END IF;

    v_note := CASE
        WHEN p_note IS NULL THEN v_row.note
        ELSE trim(p_note)
    END;
    IF length(v_note) > 200 THEN
        RAISE EXCEPTION 'INVALID_NOTE_LENGTH: 課程筆記不可超過 200 字' USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.timetable_courses
    SET color_key = v_color,
        note = v_note
    WHERE id = v_row.id
    RETURNING * INTO v_row;

    UPDATE public.timetables
    SET updated_at = now()
    WHERE id = p_timetable_id;

    RETURN jsonb_build_object(
        'timetable_id', v_row.timetable_id,
        'course_id', v_row.course_id,
        'color_key', v_row.color_key,
        'note', v_row.note
    );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_add_timetable_course(uuid, uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rpc_update_timetable_course_meta(uuid, uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_add_timetable_course(uuid, uuid, uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.rpc_update_timetable_course_meta(uuid, uuid, uuid, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.rpc_get_admin_courses_compact()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT jsonb_build_object(
        'catalogRevision', coalesce((SELECT revision FROM public.catalog_state WHERE id = 1), 1),
        'items', coalesce((
            SELECT jsonb_agg(row_json ORDER BY semester DESC, full_code ASC)
            FROM (
                SELECT
                    c.semester,
                    c.full_code,
                    jsonb_build_object(
                        'id', c.id,
                        'course_key', c.course_key,
                        'semester', c.semester,
                        'full_code', c.full_code,
                        'course_code', c.course_code,
                        'section', c.section,
                        'course_name', c.course_name,
                        'english_name', c.english_name,
                        'department_id', c.department_id,
                        'credits', c.credits,
                        'hours', c.hours,
                        'course_type_code', c.course_type_code,
                        'course_type', c.course_type,
                        'grade', c.grade,
                        'class_group', c.class_group,
                        'is_closed', c.is_closed,
                        'is_archived', c.is_archived,
                        'version', c.version,
                        'main_teacher', c.main_teacher,
                        'teachers', c.teachers,
                        'departments', jsonb_build_object(
                            'department_code', d.department_code,
                            'department_name', d.department_name
                        )
                    ) AS row_json
                FROM public.courses c
                JOIN public.departments d ON d.id = c.department_id
            ) sub
        ), '[]'::jsonb)
    );
$$;

REVOKE ALL ON FUNCTION public.rpc_get_admin_courses_compact() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_get_admin_courses_compact() TO service_role;
