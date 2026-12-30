/**
 * Page module: CourseLessonPage.js. Exports: renderCourseLessonPage.
 * Full documentation: docs/codebase/01-PAGES-AND-ROUTES.md
 */
import { resolveCourseHierarchy, renderHierarchyGuard } from '../../lib/courseNavigation.js';
import { saveLessonNotes, toggleLessonComplete } from '../../lib/repositories/progressRepository.js';
import {
  renderSimplifiedLessonView,
  bindSimplifiedLessonAssessment,
} from '../../lib/lessonArticle.js';
import { computeAssessmentDurationSeconds, formatTimerSeconds } from '../../lib/assessmentEngine.js';
import { escapeHtml } from '../../lib/formatters.js';
import {
  renderCourseBreadcrumbs,
  renderCourseOutlineDrawer,
  bindCourseOutlineDrawer,
} from '../../components/CourseOutlineDrawer.js';
import {
  renderLessonAssignmentWorkspace,
  bindLessonAssignmentWorkspace,
} from '../../components/LessonAssignmentWorkspace.js';
import { renderProgressRail, renderStatusBadge } from '../../components/Common.js';
import { showToast } from '../../components/Toast.js';
import { getAttemptStatus } from '../../lib/repositories/attemptUnlockRepository.js';

/**
 * @param {import('../../types/kord.d.ts').RouteContext} ctx
 * @returns {Promise<import('../../types/kord.d.ts').PageView>}
 */
export async function renderCourseLessonPage({ params, session, navigate, rerender, supabaseClient }) {
  const userId = session?.user?.id || '';
  const targetUrl = `/courses/${params.slug}/phases/${params.phaseId}/lessons/${params.lessonId}`;

  const ctx = await resolveCourseHierarchy({
    courseSlug: params.slug,
    phaseId: params.phaseId,
    lessonId: params.lessonId,
    userId,
    requireEnrollment: true,
    client: supabaseClient,
  });

  if (ctx.status !== 'ok') {
    return (
      renderHierarchyGuard({ ctx, userId, targetUrlAfterEnroll: targetUrl, navigate }) || {
        html: '',
        bind() {},
      }
    );
  }

  const {
    course,
    orderedPhases,
    phase,
    lesson,
    lessonEntry,
    prevLesson,
    nextLesson,
    courseProgress,
    phaseProgressById,
    progressByLesson,
    assessments,
    challenges,
    quizAttempts,
    enrollment,
    lessonAssignments = [],
    lessonAssignmentSubmissions = [],
    lessonLockById = {},
    unapprovedAssignmentsByLessonId = {},
    flattenedLessons = [],
    contentCounts = null,
  } = ctx;

  if (!phase || !lesson) {
    return { html: '', bind() {} };
  }

  const lp = progressByLesson.get(lesson.id);
  const wordCount = (lp?.notes || '').trim().split(/\s+/).filter(Boolean).length;
  const lessonAssessments = assessments.filter(
    (a) =>
      a.lessonId === lesson.id &&
      a.publicationStatus !== 'draft' &&
      a.publicationStatus !== 'archived'
  );
  const currentLessonAssignments = lessonAssignments.filter(
    (a) => a.lessonId === lesson.id && a.publicationStatus === 'published'
  );
  /** @type {Record<string, { attemptsUsed?: number; allowance?: number; unlockPending?: boolean }>} */
  const attemptStatuses = {};
  await Promise.all(
    currentLessonAssignments.map(async (a) => {
      try {
        attemptStatuses[a.id] = await getAttemptStatus('lesson_assignment', a.id, supabaseClient);
      } catch {
        // Attempt status is advisory in the UI; the database enforces the cap.
      }
    })
  );
  const unapprovedRequired = unapprovedAssignmentsByLessonId?.[lesson.id] || [];
  const completionBlockedByAssignment = !lp?.completed && unapprovedRequired.length > 0;
  const nextLessonLock = nextLesson ? lessonLockById?.[nextLesson.lesson.id] : null;
  // SEC-03: locked lessons are absent rows; counts-only totals give the real
  // phase denominator and tell us a locked next lesson exists (no title).
  const phaseLessonTotal =
    phase.contentCounts?.lessons ??
    phaseProgressById[phase.id]?.totalLessons ??
    (phase.lessons || []).length;
  const courseLessonTotal = contentCounts?.lessons ?? courseProgress.totalLessons;
  const hasLockedNextLesson =
    !nextLesson && courseLessonTotal > flattenedLessons.length;

  const phaseUrl = `/courses/${course.slug}/phases/${phase.id}`;
  const courseUrl = `/courses/${course.slug}`;

  const breadcrumbItems = [
    { label: 'Explore', href: '/explore' },
    ...(course.skill ? [{ label: course.skill.title, href: `/skills/${course.skill.slug}` }] : []),
    { label: course.title, href: courseUrl },
    { label: `Phase ${phase.position}: ${phase.title}`, href: phaseUrl },
    { label: lesson.title },
  ];

  const nextLabel = nextLesson
    ? nextLesson.phase.id !== phase.id
      ? `Next (Phase ${nextLesson.phase.position}): ${nextLesson.lesson.title} →`
      : `Next lesson: ${nextLesson.lesson.title} →`
    : null;
  const prevLabel = prevLesson
    ? prevLesson.phase.id !== phase.id
      ? `← Previous (Phase ${prevLesson.phase.position})`
      : `← Previous lesson`
    : null;

  const linkedQuizzesHtml =
    lessonAssessments.length > 0
      ? `
        <div class="lesson-linked-assessments-list" style="display:flex; flex-direction:column; gap:12px;">
          ${lessonAssessments
            .map((q) => {
              const qCount = Number(q.questionCount ?? q.questions?.length ?? 0);
              const durationSecs = computeAssessmentDurationSeconds(qCount, q.secondsPerQuestion || 20);
              const attemptsForQuiz = quizAttempts.filter((a) => a.quizId === q.id);
              const latestAttempt = attemptsForQuiz[0] || null;
              const passed = attemptsForQuiz.some(
                (a) => a.passed === true && a.reviewStatus !== 'pending_review'
              );
              const hasPassThreshold = q.passPercent !== null && q.passPercent !== undefined;
              const assessmentHref = `/courses/${escapeHtml(course.slug)}/assessments/${escapeHtml(q.id)}`;

              return `
                <div class="card-workspace" style="padding:16px; display:flex; justify-content:space-between; align-items:center; gap:14px; flex-wrap:wrap;">
                  <div style="flex:1; min-width:220px;">
                    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:4px;">
                      <strong style="font-size:1rem; color:var(--color-navy);">${escapeHtml(q.title)}</strong>
                      ${
                        passed
                          ? renderStatusBadge('passed')
                          : latestAttempt
                            ? renderStatusBadge(
                                latestAttempt.reviewStatus === 'pending_review'
                                  ? 'pending_review'
                                  : latestAttempt.passed === false
                                    ? 'failed'
                                    : 'completed'
                              )
                            : ''
                      }
                    </div>
                    <div class="meta-line" style="font-size:13px;">
                      <span class="mono-num">${qCount} questions</span>
                      <span class="meta-sep" aria-hidden="true">·</span>
                      <span class="mono-num">${formatTimerSeconds(durationSecs)} timer (20s/question)</span>
                      ${hasPassThreshold ? `<span class="meta-sep" aria-hidden="true">·</span><span class="mono-num">Pass: ${q.passPercent}%</span>` : ''}
                      ${latestAttempt ? `<span class="meta-sep" aria-hidden="true">·</span><span class="mono-num">Latest: ${latestAttempt.percentage}%</span>` : ''}
                    </div>
                  </div>
                  <a href="${assessmentHref}" data-link class="btn ${passed ? 'btn-secondary' : 'btn-primary'} btn-sm">
                    ${passed ? 'Review / Retake Lesson Assessment →' : latestAttempt ? 'Retake Lesson Assessment →' : 'Begin Lesson Assessment →'}
                  </a>
                </div>
              `;
            })
            .join('')}
        </div>
      `
      : '';

  const assessmentScopeId = `les_${String(lesson.id || 'current').replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  const { html: lessonArticleHtml, assessmentQuestions } = renderSimplifiedLessonView(lesson, {
    phaseLabel: `Phase ${phase.position}: ${phase.title}`,
    statusBadgeHtml: renderStatusBadge(lp?.completed ? 'completed' : 'not_started'),
    showStatusBadge: true,
    assessmentScopeId,
    linkedQuizzesHtml,
  });

  return {
    html: `
      ${renderCourseBreadcrumbs({ items: breadcrumbItems, showOutlineToggle: true })}
      ${renderCourseOutlineDrawer({
        course,
        orderedPhases,
        phaseProgressById,
        progressByLesson,
        assessments,
        challenges,
        activePhaseId: phase.id,
        activeLessonId: lesson.id,
        courseProgress,
        lessonLockById,
      })}

      <section class="lesson-context-bar" aria-label="Course progress context">
        <div class="lesson-context-top">
          <div class="meta-line">
            <span>${escapeHtml(course.title)}</span>
            <span class="meta-sep" aria-hidden="true">·</span>
            <span>Phase ${phase.position}, Lesson ${(lessonEntry?.lessonIdx || 0) + 1} of ${phaseLessonTotal}</span>
          </div>
          <a href="${escapeHtml(phaseUrl)}" data-link class="btn btn-ghost btn-sm">← Phase overview</a>
        </div>
        ${renderProgressRail({
          label: `Course progress (${courseProgress.completedLessonsCount}/${courseProgress.requiredLessonsCount} lessons completed)`,
          value: courseProgress.progressPercent,
          max: 100,
          detail: `${courseProgress.progressPercent}%`,
        })}
      </section>

      <article class="card pop-in lesson-reader-shell">
        ${lessonArticleHtml}

        ${renderLessonAssignmentWorkspace({
          assignments: currentLessonAssignments,
          submissions: lessonAssignmentSubmissions,
          enrollment,
          attemptStatuses,
        })}

        <!-- Study Notes & Explicit Completion Controls -->
        <section class="lesson-study-footer" aria-label="Study notes and completion">
          <div class="field" style="margin-bottom:14px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
              <label class="field-label" for="lesson-notes">Your study notes (autosaved)</label>
              <span id="notes-save-status" style="font-size:12px; color:var(--color-text-muted);">
                ${wordCount} words · ${lp?.notes ? 'Saved' : 'Ready'}
              </span>
            </div>
            <textarea class="textarea" id="lesson-notes" style="min-height:88px;" placeholder="Summarize key concepts or capture notes for the practical application…">${escapeHtml(lp?.notes || '')}</textarea>
          </div>

          ${
            completionBlockedByAssignment
              ? `<div class="la-inline-error" id="lesson-complete-gate-notice" style="margin-bottom:12px;">
                  Complete and earn administrator approval for all required assignments above (${unapprovedRequired.length} remaining) before marking this lesson complete.
                </div>`
              : ''
          }

          <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
            <button type="button" class="btn ${lp?.completed ? 'btn-secondary' : 'btn-primary'}" id="toggle-lesson-complete" ${completionBlockedByAssignment ? 'disabled aria-disabled="true"' : ''}>
              ${lp?.completed ? 'Mark lesson incomplete' : 'Mark lesson complete'}
            </button>
          </div>
        </section>

        <nav class="lesson-nav-footer" aria-label="Lesson sequence navigation">
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            ${
              prevLesson
                ? `<a href="${escapeHtml(prevLesson.url)}" data-link class="btn btn-secondary btn-sm">${escapeHtml(prevLabel)}</a>`
                : `<a href="${escapeHtml(phaseUrl)}" data-link class="btn btn-secondary btn-sm">← Phase overview</a>`
            }
          </div>

          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <a href="${escapeHtml(phaseUrl)}" data-link class="btn btn-ghost btn-sm">Return to phase</a>
            <a href="${escapeHtml(courseUrl)}" data-link class="btn btn-ghost btn-sm">Back to course</a>
          </div>

          <div>
            ${
              nextLesson
                ? nextLessonLock?.locked
                  ? `<span class="btn btn-secondary btn-sm" id="next-lesson-locked-btn" aria-disabled="true" style="opacity:0.7; cursor:not-allowed;" title="Locked until required assignments are approved">
                      Locked · Next lesson unlocks after approval
                    </span>`
                  : `<a href="${escapeHtml(nextLesson.url)}" data-link class="btn btn-navy btn-sm">${escapeHtml(nextLabel)}</a>`
                : hasLockedNextLesson
                  ? `<span class="btn btn-secondary btn-sm" id="next-lesson-locked-btn" aria-disabled="true" style="opacity:0.7; cursor:not-allowed;" title="Locked until required assignments are approved">
                      Locked · Next lesson unlocks after approval
                    </span>`
                  : `<a href="${escapeHtml(phaseUrl)}" data-link class="btn btn-navy btn-sm">Finish &amp; return to phase →</a>`
            }
          </div>
        </nav>
      </article>
    `,
    /** @param {HTMLElement} root */
    bind(root) {
      bindCourseOutlineDrawer(root);
      bindSimplifiedLessonAssessment(root, assessmentQuestions, assessmentScopeId);
      bindLessonAssignmentWorkspace(root, {
        assignments: currentLessonAssignments,
        submissions: lessonAssignmentSubmissions,
        userId,
        supabaseClient,
        rerender,
      });

      const notesEl = /** @type {HTMLTextAreaElement | null} */ (root.querySelector('#lesson-notes'));
      const statusEl = /** @type {HTMLElement | null} */ (root.querySelector('#notes-save-status'));
      /** @type {number | undefined} */
      let saveTimer;
      notesEl?.addEventListener('input', () => {
        const words = notesEl.value.trim().split(/\s+/).filter(Boolean).length;
        if (statusEl) statusEl.textContent = `${words} words · Saving…`;
        if (saveTimer !== undefined) window.clearTimeout(saveTimer);
        saveTimer = window.setTimeout(async () => {
          try {
            await saveLessonNotes(userId, lesson.id, course.id, notesEl.value, supabaseClient);
            if (statusEl) statusEl.textContent = `${words} words · Saved`;
          } catch (err) {
            if (statusEl) statusEl.textContent = `${words} words · Save failed`;
            showToast(err instanceof Error ? err.message : 'Unable to save notes.', 'error');
          }
        }, 300);
      });

      root.querySelector('#toggle-lesson-complete')?.addEventListener('click', async (e) => {
        const btn = /** @type {HTMLButtonElement | null} */ (e.currentTarget);
        if (!btn || btn.disabled) return;
        btn.disabled = true;
        const nextDone = !lp?.completed;
        try {
          await toggleLessonComplete(
            userId,
            course.id,
            lesson.id,
            lesson.estMinutes || 0,
            nextDone,
            supabaseClient
          );
          showToast(nextDone ? 'Lesson marked complete!' : 'Lesson marked incomplete.', 'success');
          rerender({ silent: true });
        } catch (err) {
          btn.disabled = false;
          showToast(err instanceof Error ? err.message : 'Unable to update lesson status.', 'error');
        }
      });
    },
  };
}
