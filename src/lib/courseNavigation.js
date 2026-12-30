/**
 * Core library module: courseNavigation.js. Exports: resolveCourseHierarchy, renderHierarchyGuard.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
import { getCourseBySlug } from './repositories/contentRepository.js';
import {
  getCourseEnrollments,
  getLessonProgress,
  getActivityProgress,
  enrollInCourse,
  setCourseEnrollmentStatus,
} from './repositories/progressRepository.js';
import { getQuizAttempts } from './repositories/quizRepository.js';
import { getUserSubmissions } from './repositories/submissionRepository.js';
import {
  getCourseLessonAssignments,
  getLearnerCourseAssignmentSubmissions,
  canAccessLesson,
} from './repositories/lessonAssignmentRepository.js';
import { computeCourseProgress, computeLessonLockState } from './progressionEngine.js';
import { escapeHtml } from './formatters.js';
import { renderErrorState } from '../components/Common.js';
import { showToast } from '../components/Toast.js';

/**
 * @typedef {{
 *   lesson: import('../types/kord.d.ts').Lesson;
 *   phase: import('../types/kord.d.ts').Phase;
 *   phaseIdx: number;
 *   lessonIdx: number;
 *   globalIdx: number;
 *   url: string;
 * }} FlattenedLessonEntry
 */

/**
 * Resolves and validates Course -> Phase -> Lesson hierarchy using explicit numeric position ordering.
 * Enforces explicit enrollment for phase/lesson/assessment deep links and verifies parent-child ownership.
 * @param {{
 *   courseSlug: string;
 *   phaseId?: string | null;
 *   lessonId?: string | null;
 *   userId?: string | null;
 *   requireEnrollment?: boolean;
 *   includeDrafts?: boolean;
 *   client?: import('../types/kord.d.ts').AppSupabaseClient | null;
 * }} params
 */
export async function resolveCourseHierarchy({
  courseSlug,
  phaseId = null,
  lessonId = null,
  userId,
  requireEnrollment = true,
  includeDrafts = false,
  client,
}) {
  const course = await getCourseBySlug(courseSlug, { includeDrafts, client });
  if (!course) {
    return { status: /** @type {const} */ ('not_found') };
  }

  const orderedPhases = (course.phases || [])
    .slice()
    .sort((a, b) => Number(a.position || 0) - Number(b.position || 0) || String(a.id).localeCompare(String(b.id)))
    .map((p) => ({
      ...p,
      activities: (p.activities || [])
        .slice()
        .sort((a, b) => Number(a.position || 0) - Number(b.position || 0)),
      lessons: (p.lessons || [])
        .slice()
        .sort((a, b) => Number(a.position || 0) - Number(b.position || 0) || String(a.id).localeCompare(String(b.id))),
    }));

  const allLessonIds = orderedPhases.flatMap((p) => (p.lessons || []).map((l) => l.id));

  // SEC-03: decide enrolment before fetching gated content/progress, so a
  // non-enrolled or paused learner gets the enrol/reactivate guard rather
  // than empty content that looks like "not found". Paused enrolments have
  // no substantive content access in the DB (mirrors can_access_lesson);
  // archived-course history remains readable, so paused is allowed there.
  const enrollments = userId ? await getCourseEnrollments(userId, client) : [];
  const enrollment = enrollments.find((e) => e.courseId === course.id) || null;
  if (requireEnrollment && !enrollment) {
    return { status: /** @type {const} */ ('enrollment_required'), course };
  }
  if (
    requireEnrollment &&
    enrollment?.status === 'paused' &&
    course.publicationStatus !== 'archived'
  ) {
    return { status: /** @type {const} */ ('enrollment_paused'), course, enrollment };
  }

  const [lessonProgress, activityProgress, submissions, lessonAssignments, lessonAssignmentSubmissions] =
    await Promise.all([
      userId ? getLessonProgress(userId, course.id, client) : Promise.resolve([]),
      userId ? getActivityProgress(userId, course.id, client) : Promise.resolve([]),
      userId ? getUserSubmissions(userId, null, client) : Promise.resolve([]),
      getCourseLessonAssignments(allLessonIds, { includeDrafts, client }),
      userId ? getLearnerCourseAssignmentSubmissions(course.id, userId, client) : Promise.resolve([]),
    ]);

  const assessments = course.assessments || [];
  const challenges = course.challenges || [];
  const attemptsNested = userId
    ? await Promise.all(assessments.map((q) => getQuizAttempts(userId, q.id, client)))
    : [];
  const quizAttempts = attemptsNested.flat();

  const normalizedCourse = /** @type {import('../types/kord.d.ts').Course} */ ({
    ...course,
    phases: orderedPhases,
  });
  const courseProgress = computeCourseProgress({
    course: normalizedCourse,
    lessonProgress,
    activityProgress,
    assessments,
    quizAttempts,
    challenges,
    submissions,
    lessonAssignments,
    lessonAssignmentSubmissions,
    enrollment,
  });

  const { lessonLockById, unapprovedAssignmentsByLessonId } = computeLessonLockState({
    orderedPhases,
    lessonAssignments,
    lessonAssignmentSubmissions,
    enrollment,
  });

  const progressByLesson = new Map(lessonProgress.map((lp) => [lp.lessonId, lp]));
  const progressByActivity = new Map(activityProgress.map((ap) => [ap.activityId, ap]));

  // Flattened ordered lesson index across all phases (respecting explicit position order)
  /** @type {FlattenedLessonEntry[]} */
  const flattenedLessons = [];
  orderedPhases.forEach((p, phaseIdx) => {
    p.lessons.forEach((l, lessonIdx) => {
      flattenedLessons.push({
        lesson: l,
        phase: p,
        phaseIdx,
        lessonIdx,
        globalIdx: flattenedLessons.length,
        url: `/courses/${course.slug}/phases/${p.id}/lessons/${l.id}`,
      });
    });
  });

  let phase = null;
  let phaseIdx = -1;
  let prevPhase = null;
  let nextPhase = null;

  if (phaseId !== null) {
    phaseIdx = orderedPhases.findIndex((p) => p.id === phaseId);
    if (phaseIdx < 0) {
      return {
        status: /** @type {const} */ ('invalid_phase'),
        course: normalizedCourse,
        enrollment,
        courseProgress,
      };
    }
    phase = orderedPhases[phaseIdx];
    prevPhase = phaseIdx > 0 ? orderedPhases[phaseIdx - 1] : null;
    nextPhase = phaseIdx + 1 < orderedPhases.length ? orderedPhases[phaseIdx + 1] : null;
  }

  let lesson = null;
  let lessonEntry = null;
  let prevLesson = null;
  let nextLesson = null;

  /** @type {import('../types/kord.d.ts').LessonAccessResult | null} */
  let lessonAccess = null;

  if (lessonId !== null) {
    if (!phase) {
      return {
        status: /** @type {const} */ ('invalid_phase'),
        course: normalizedCourse,
        enrollment,
        courseProgress,
      };
    }
    const belongsToPhase = phase.lessons.some((l) => l.id === lessonId);
    if (userId && requireEnrollment) {
      // SEC-03: a locked lesson row is absent, not flagged. Ask the
      // authoritative gate before declaring the lesson invalid, so deep
      // links to locked lessons render the locked guard, not "not found".
      // Only a gate answer that says the lesson does not exist (or an
      // allowed lesson that still is not in this phase) is invalid_lesson.
      lessonAccess = await canAccessLesson(lessonId, client);
      if (!lessonAccess.allowed) {
        const reason = String(lessonAccess.reason || '');
        if (/not[_ ]?found|does not exist|invalid/i.test(reason) && !lessonAccess.blockingLessonId) {
          return {
            status: /** @type {const} */ ('invalid_lesson'),
            course: normalizedCourse,
            phase,
            enrollment,
            courseProgress,
          };
        }
        if (/paused/i.test(reason) && course.publicationStatus !== 'archived') {
          return {
            status: /** @type {const} */ ('enrollment_paused'),
            course: normalizedCourse,
            phase,
            enrollment,
            courseProgress,
          };
        }
        return {
          status: /** @type {const} */ ('lesson_locked'),
          course: normalizedCourse,
          orderedPhases,
          flattenedLessons,
          phase,
          enrollment,
          courseProgress,
          blockingLessonId: lessonAccess.blockingLessonId,
          blockingLessonTitle: lessonAccess.blockingLessonTitle,
          blockingPhaseId: lessonAccess.blockingPhaseId,
          blockingAssignmentIds: lessonAccess.blockingAssignmentIds || [],
          reason: lessonAccess.reason,
        };
      }
    }
    if (!belongsToPhase) {
      return {
        status: /** @type {const} */ ('invalid_lesson'),
        course: normalizedCourse,
        phase,
        enrollment,
        courseProgress,
      };
    }
    const gIdx = flattenedLessons.findIndex(
      (item) => item.phase.id === phase.id && item.lesson.id === lessonId
    );
    lessonEntry = flattenedLessons[gIdx] || null;
    lesson = lessonEntry?.lesson || null;
    // Cross-phase sequential navigation as confirmed
    prevLesson = gIdx > 0 ? flattenedLessons[gIdx - 1] : null;
    nextLesson = gIdx >= 0 && gIdx + 1 < flattenedLessons.length ? flattenedLessons[gIdx + 1] : null;
  }

  return {
    status: /** @type {const} */ ('ok'),
    course: normalizedCourse,
    orderedPhases,
    flattenedLessons,
    phase,
    phaseIdx,
    prevPhase,
    nextPhase,
    lesson,
    lessonEntry,
    prevLesson,
    nextLesson,
    enrollment,
    courseProgress,
    phaseProgressById: courseProgress.phaseProgressById || {},
    progressByLesson,
    activityProgress,
    progressByActivity,
    assessments,
    challenges,
    quizAttempts,
    submissions,
    lessonAssignments,
    lessonAssignmentSubmissions,
    lessonLockById,
    unapprovedAssignmentsByLessonId,
    lessonAccess,
    contentCounts: course.contentCounts || null,
  };
}

/**
 * @param {{
 *   ctx: Awaited<ReturnType<typeof resolveCourseHierarchy>> | {
 *     status: string;
 *     course?: Partial<import('../types/kord.d.ts').Course> | null;
 *     phase?: import('../types/kord.d.ts').Phase | null;
 *     blockingLessonId?: string | null;
 *     blockingLessonTitle?: string | null;
 *     blockingPhaseId?: string | null;
 *     blockingAssignmentIds?: string[];
 *     reason?: string;
 *   };
 *   userId: string;
 *   targetUrlAfterEnroll?: string;
 *   navigate: (path: string) => Promise<void>;
 * }} params
 * @returns {import('../types/kord.d.ts').PageView | null}
 */
export function renderHierarchyGuard({ ctx, userId, targetUrlAfterEnroll, navigate }) {
  if (ctx.status === 'not_found') {
    return {
      html:
        renderErrorState({
          title: 'Course not found',
          message: 'This course is unavailable, unpublished, or does not exist.',
        }) +
        `<div style="text-align:center; margin-top:16px;"><a href="/explore" data-link class="btn btn-primary btn-sm">Explore skills &amp; courses</a></div>`,
      bind() {},
    };
  }

  if (ctx.status === 'enrollment_required' && ctx.course?.id) {
    const course = ctx.course;
    const courseId = String(course.id);
    return {
      html: `
        <div style="margin-bottom:14px;">
          <a href="/courses/${escapeHtml(course.slug)}" data-link style="font-size:14px; font-weight:500;">← Back to course details</a>
        </div>
        <div class="card" style="max-width:640px; margin:24px auto; text-align:center; display:flex; flex-direction:column; gap:14px; align-items:center;">
          <h1 class="page-title" style="font-size:1.4rem;">Enroll to unlock this course</h1>
          <p style="font-size:14.5px; color:var(--color-text-secondary); max-width:50ch;">
            You need to enroll in <strong>${escapeHtml(course.title)}</strong> before opening individual phases, lessons, or graded course checks.
          </p>
          <div style="display:flex; gap:10px; flex-wrap:wrap; justify-content:center;">
            <button type="button" class="btn btn-primary" id="guard-enroll-btn">Enroll in course &amp; continue</button>
            <a href="/courses/${escapeHtml(course.slug)}" data-link class="btn btn-secondary">View course details</a>
          </div>
        </div>
      `,
      /** @param {HTMLElement} root */
      bind(root) {
        root.querySelector('#guard-enroll-btn')?.addEventListener('click', async (e) => {
          const btn = /** @type {HTMLButtonElement | null} */ (e.currentTarget);
          if (!btn || btn.disabled) return;
          btn.disabled = true;
          btn.textContent = 'Enrolling…';
          try {
            await enrollInCourse(userId, courseId);
            showToast(`Enrolled in ${course.title}!`, 'success');
            navigate(targetUrlAfterEnroll || `/courses/${course.slug}`);
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Enroll in course & continue';
            showToast(err instanceof Error ? err.message : 'Unable to enroll right now.', 'error');
          }
        });
      },
    };
  }

  if (ctx.status === 'enrollment_paused' && ctx.course?.id) {
    const course = ctx.course;
    const courseId = String(course.id);
    return {
      html: `
        <div style="margin-bottom:14px;">
          <a href="/courses/${escapeHtml(course.slug)}" data-link style="font-size:14px; font-weight:500;">← Back to course details</a>
        </div>
        <div class="card" style="max-width:640px; margin:24px auto; text-align:center; display:flex; flex-direction:column; gap:14px; align-items:center;">
          <span class="status-tag status-amber">Enrolment paused</span>
          <h1 class="page-title" style="font-size:1.4rem;">Resume this course to continue</h1>
          <p style="font-size:14.5px; color:var(--color-text-secondary); max-width:50ch;">
            Your enrolment in <strong>${escapeHtml(course.title)}</strong> is paused, so lessons, assessments and challenges are locked until you reactivate it. Your progress is preserved.
          </p>
          <div style="display:flex; gap:10px; flex-wrap:wrap; justify-content:center;">
            <button type="button" class="btn btn-primary" id="guard-resume-btn">Resume course &amp; continue</button>
            <a href="/courses/${escapeHtml(course.slug)}" data-link class="btn btn-secondary">View course details</a>
          </div>
        </div>
      `,
      /** @param {HTMLElement} root */
      bind(root) {
        root.querySelector('#guard-resume-btn')?.addEventListener('click', async (e) => {
          const btn = /** @type {HTMLButtonElement | null} */ (e.currentTarget);
          if (!btn || btn.disabled) return;
          btn.disabled = true;
          btn.textContent = 'Resuming…';
          try {
            await setCourseEnrollmentStatus(userId, courseId, 'active');
            showToast(`Resumed ${course.title}!`, 'success');
            navigate(targetUrlAfterEnroll || `/courses/${course.slug}`);
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Resume course & continue';
            showToast(err instanceof Error ? err.message : 'Unable to resume right now.', 'error');
          }
        });
      },
    };
  }

  if (ctx.status === 'invalid_phase' && ctx.course) {
    return {
      html:
        renderErrorState({
          title: 'Phase not found in this course',
          message: 'The requested phase does not exist or does not belong to this course.',
        }) +
        `<div style="text-align:center; margin-top:16px;"><a href="/courses/${escapeHtml(ctx.course.slug)}" data-link class="btn btn-primary btn-sm">Return to Course Overview</a></div>`,
      bind() {},
    };
  }

  if (ctx.status === 'invalid_lesson' && ctx.course && ctx.phase) {
    return {
      html:
        renderErrorState({
          title: 'Lesson not found in this phase',
          message: 'The requested lesson does not belong to the selected phase in this course.',
        }) +
        `<div style="text-align:center; margin-top:16px; display:flex; gap:10px; justify-content:center; flex-wrap:wrap;">
          <a href="/courses/${escapeHtml(ctx.course.slug)}/phases/${escapeHtml(ctx.phase.id)}" data-link class="btn btn-primary btn-sm">Return to Phase Overview</a>
          <a href="/courses/${escapeHtml(ctx.course.slug)}" data-link class="btn btn-secondary btn-sm">Course Details</a>
        </div>`,
      bind() {},
    };
  }

  if (ctx.status === 'lesson_locked' && ctx.course) {
    const blockingUrl =
      ctx.blockingPhaseId && ctx.blockingLessonId
        ? `/courses/${escapeHtml(ctx.course.slug)}/phases/${escapeHtml(ctx.blockingPhaseId)}/lessons/${escapeHtml(ctx.blockingLessonId)}`
        : `/courses/${escapeHtml(ctx.course.slug)}`;
    const blockingTitle = ctx.blockingLessonTitle || 'the previous lesson';
    return {
      html: `
        <div style="margin-bottom:14px;">
          <a href="/courses/${escapeHtml(ctx.course.slug)}" data-link style="font-size:14px; font-weight:500;">← Back to course overview</a>
        </div>
        <div class="card la-locked-guard" style="max-width:660px; margin:24px auto; display:flex; flex-direction:column; gap:14px;">
          <div>
            <span class="status-tag status-amber">Locked progression gate</span>
          </div>
          <h1 class="page-title" style="font-size:1.35rem;">${ctx.blockingLessonTitle ? `Complete the required assignment in ${escapeHtml(blockingTitle)} first` : 'This lesson is locked'}</h1>
          <p style="font-size:14.5px; color:var(--color-text-secondary); line-height:1.55;">
            ${
              ctx.blockingLessonTitle
                ? `This lesson is locked until your required assignment submission in <strong>${escapeHtml(blockingTitle)}</strong> has been reviewed and approved by an administrator.`
                : 'This lesson unlocks once the required assignments in the earlier lessons of this course have been reviewed and approved by an administrator.'
            }
          </p>
          <div style="display:flex; gap:10px; flex-wrap:wrap;">
            <a href="${blockingUrl}" data-link class="btn btn-primary">${ctx.blockingLessonTitle ? `Go to ${escapeHtml(blockingTitle)} →` : 'Go to course overview →'}</a>
            ${
              ctx.phase
                ? `<a href="/courses/${escapeHtml(ctx.course.slug)}/phases/${escapeHtml(ctx.phase.id)}" data-link class="btn btn-secondary">Back to Phase Overview</a>`
                : ''
            }
          </div>
        </div>
      `,
      bind() {},
    };
  }

  return null;
}
