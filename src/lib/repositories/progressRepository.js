/**
 * Repository (Supabase data access): progressRepository.js. Exports: getCourseEnrollments, enrollInCourse, setCourseEnrollmentStatus, getLessonProgress, getActivityProgress, saveLessonNotes.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
import { requireSupabaseClient, supabase } from '../supabase.js';
import { buildIdempotencyKey, runIdempotent } from '../idempotency.js';

/**
 * @param {string} userId
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<import('../../types/kord.d.ts').CourseEnrollment[]>}
 */
export async function getCourseEnrollments(userId, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client
    .from('course_enrollments')
    .select('*')
    .eq('user_id', userId);
  if (error) throw error;
  return (data || []).map((e) => ({
    id: e.id,
    userId: e.user_id,
    courseId: e.course_id,
    status: e.status,
    completionState: e.completion_state || 'in_progress',
    enrolledAt: e.enrolled_at,
    completedAt: e.completed_at,
    updatedAt: e.updated_at,
  }));
}

/**
 * @param {string} userId
 * @param {string} courseId
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function enrollInCourse(userId, courseId, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const key = buildIdempotencyKey('course-enroll', userId, courseId);
  return runIdempotent(key, async () => {
    const { data, error } = await client.rpc('enroll_in_course', {
      p_course_id: courseId,
    });
    if (error) throw new Error(error.message);
    return data;
  });
}

/**
 * @param {string} userId
 * @param {string} courseId
 * @param {'active' | 'paused'} status
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function setCourseEnrollmentStatus(userId, courseId, status, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const key = buildIdempotencyKey('course-enroll-status', userId, courseId, status);
  return runIdempotent(key, async () => {
    if (!['active', 'paused'].includes(status)) {
      throw new Error('Enrollment status can only be active or paused.');
    }
    const { data, error } = await client.rpc('set_course_enrollment_status', {
      p_course_id: courseId,
      p_status: status,
    });
    if (error) throw new Error(error.message);
    return data;
  });
}

/**
 * @param {string} userId
 * @param {string | null} [courseId]
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<import('../../types/kord.d.ts').LessonProgressEntry[]>}
 */
export async function getLessonProgress(userId, courseId = null, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  let query = client.from('lesson_progress').select('*').eq('user_id', userId);
  if (courseId) query = query.eq('course_id', courseId);
  const { data, error } = await query;
  if (error) throw error;
  return (data || []).map((lp) => ({
    id: lp.id,
    userId: lp.user_id,
    courseId: lp.course_id,
    lessonId: lp.lesson_id,
    notes: lp.notes || '',
    completed: Boolean(lp.completed),
    minutesSpent: lp.minutes_spent,
    completedAt: lp.completed_at,
    updatedAt: lp.updated_at,
  }));
}

/**
 * @param {string} userId
 * @param {string | null} [courseId]
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<import('../../types/kord.d.ts').ActivityProgressEntry[]>}
 */
export async function getActivityProgress(userId, courseId = null, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client
    .from('activity_progress')
    .select('*, activities(phase_id, phases(course_id))')
    .eq('user_id', userId);
  if (error) throw error;
  return (data || [])
    .map((ap) => ({
      id: ap.id,
      userId: ap.user_id,
      activityId: ap.activity_id,
      courseId: ap.activities?.phases?.course_id || '',
      notes: ap.notes || '',
      completed: Boolean(ap.completed),
      minutesSpent: ap.minutes_spent,
      completedAt: ap.completed_at,
      updatedAt: ap.updated_at,
    }))
    .filter((ap) => !courseId || ap.courseId === courseId);
}

/**
 * @param {string} userId
 * @param {string} lessonId
 * @param {string} _courseId
 * @param {string} notes
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function saveLessonNotes(userId, lessonId, _courseId, notes, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const key = buildIdempotencyKey('lesson-notes', userId, lessonId, notes);
  return runIdempotent(key, async () => {
    const { data, error } = await client.rpc('save_lesson_notes', {
      p_lesson_id: lessonId,
      p_notes: String(notes || ''),
    });
    if (error) throw new Error(error.message);
    return data;
  });
}

/**
 * @param {string} userId
 * @param {string} _courseId
 * @param {string} lessonId
 * @param {number} _estMinutes
 * @param {boolean} completed
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function toggleLessonComplete(
  userId,
  _courseId,
  lessonId,
  _estMinutes,
  completed,
  clientOverride = supabase
) {
  const client = requireSupabaseClient(clientOverride);
  const key = buildIdempotencyKey('lesson-complete', userId, lessonId, String(completed));
  return runIdempotent(key, async () => {
    const { data, error } = await client.rpc('set_lesson_completion', {
      p_lesson_id: lessonId,
      p_completed: Boolean(completed),
    });
    if (error) throw new Error(error.message);
    return data;
  });
}

/**
 * @param {string} userId
 * @param {string} _courseId
 * @param {string} activityId
 * @param {number} _estMinutes
 * @param {boolean} completed
 * @param {string | undefined} [notes]
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function togglePhaseActivityComplete(
  userId,
  _courseId,
  activityId,
  _estMinutes,
  completed,
  notes = undefined,
  clientOverride = supabase
) {
  const client = requireSupabaseClient(clientOverride);
  const key = buildIdempotencyKey(
    'activity-complete',
    userId,
    activityId,
    String(completed),
    notes || ''
  );
  return runIdempotent(key, async () => {
    const { data, error } = await client.rpc('set_activity_completion', {
      p_activity_id: activityId,
      p_completed: Boolean(completed),
      p_notes: notes === undefined ? null : String(notes),
    });
    if (error) throw new Error(error.message);
    return data;
  });
}
