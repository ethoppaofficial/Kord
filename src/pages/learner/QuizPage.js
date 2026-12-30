/**
 * Page module: QuizPage.js. Exports: renderQuizPage.
 * Full documentation: docs/codebase/01-PAGES-AND-ROUTES.md
 */
import {
  getQuizForLearner,
  getQuizAttempts,
  startQuizSession,
  saveQuizDraftAnswers,
  submitQuiz,
} from '../../lib/repositories/quizRepository.js';
import { resolveCourseHierarchy, renderHierarchyGuard } from '../../lib/courseNavigation.js';
import { canAccessLesson } from '../../lib/repositories/lessonAssignmentRepository.js';
import {
  isManualQuestionType,
  isAnswerProvided,
  computeAssessmentDurationSeconds,
  formatTimerSeconds,
} from '../../lib/assessmentEngine.js';
import { buildIdempotencyKey } from '../../lib/idempotency.js';
import { ASSESSMENT_TYPES } from '../../lib/constants.js';
import { escapeHtml, formatDateTime } from '../../lib/formatters.js';
import { registerSessionCleanup } from '../../lib/sessionLifecycle.js';
import { renderCourseBreadcrumbs, renderCourseOutlineDrawer, bindCourseOutlineDrawer } from '../../components/CourseOutlineDrawer.js';
import { renderProgressRail, renderStatusBadge, renderErrorState } from '../../components/Common.js';
import { showToast } from '../../components/Toast.js';

/** @type {Record<string, { result: import('../../types/kord.d.ts').QuizAttempt; questions: import('../../types/kord.d.ts').QuizQuestion[]; optionOrders?: Record<string, number[]> | null }>} */
let lastResultByQuiz = {};
/** @type {Record<string, number[]>} */
let activeOrderByQuizQuestion = {};
/** @type {Record<string, boolean>} */
let restartRequestedByQuiz = {};
/** @type {Record<string, boolean>} */
let newAttemptRequestedByQuiz = {};

registerSessionCleanup(() => {
  lastResultByQuiz = {};
  activeOrderByQuizQuestion = {};
  restartRequestedByQuiz = {};
  newAttemptRequestedByQuiz = {};
});

/**
 * Resolves the display-space index for a canonical answer key or submitted answer when options were shuffled.
 * @param {number | null | undefined} canonicalIdx
 * @param {number[] | null | undefined} optionOrder
 * @returns {number | null}
 */
function canonicalToDisplayIndex(canonicalIdx, optionOrder) {
  if (canonicalIdx === null || canonicalIdx === undefined) return null;
  if (!Array.isArray(optionOrder) || optionOrder.length === 0) return Number(canonicalIdx);
  const found = optionOrder.indexOf(Number(canonicalIdx));
  return found >= 0 ? found : Number(canonicalIdx);
}

/**
 * @param {import('../../types/kord.d.ts').QuizQuestion} q
 * @param {number} idx
 * @param {import('../../types/kord.d.ts').QuizAttemptResultItem | undefined} res
 * @param {string} quizId
 * @param {unknown} [draftValue]
 * @param {number[] | null} [optionOrder]
 */
function renderQuestionInput(q, idx, res, quizId, draftValue, optionOrder = null) {
  const type = q.questionType || 'multiple_choice';
  const contextHtml = q.contextText
    ? `<div style="padding:10px 12px; border-radius:var(--radius-sm); background:var(--color-bg); border:1px solid var(--color-border); font-size:13.5px; color:var(--color-text-secondary); white-space:pre-line;">
        <strong style="color:var(--color-navy);">Context:</strong> ${escapeHtml(q.contextText)}
      </div>`
    : '';

  let controlHtml;
  const effectiveDraft = res ? res.submittedAnswer : draftValue;

  if (type === 'multiple_select') {
    const selectedCanonArr = Array.isArray(res?.submittedAnswer) ? res.submittedAnswer.map(Number) : [];
    const selectedDisplayArr = res
      ? selectedCanonArr.map((ci) => canonicalToDisplayIndex(ci, optionOrder))
      : Array.isArray(draftValue)
        ? draftValue.map(Number)
        : [];
    const expectedCanonArr = Array.isArray(res?.answerConfig?.correctIndices) ? res.answerConfig.correctIndices : [];
    const expectedDisplayArr = expectedCanonArr.map((ci) => canonicalToDisplayIndex(ci, optionOrder));

    controlHtml = `
      <div style="font-size:12px; color:var(--color-text-muted);">Select all that apply</div>
      <div style="display:flex; flex-direction:column; gap:8px;">
        ${(q.options || [])
          .map((opt, optIdx) => {
            let optClass = '';
            if (res) {
              if (expectedDisplayArr.includes(optIdx)) optClass = 'is-correct';
              else if (selectedDisplayArr.includes(optIdx) && !expectedDisplayArr.includes(optIdx)) optClass = 'is-wrong';
            }
            const checked = selectedDisplayArr.includes(optIdx);
            return `
              <label class="quiz-option ${optClass} ${checked ? 'is-selected' : ''}">
                <input type="checkbox" name="q_${escapeHtml(q.id)}" value="${optIdx}" ${checked ? 'checked' : ''} ${res ? 'disabled' : ''} />
                <span style="font-size:14px;">${escapeHtml(opt)}</span>
              </label>
            `;
          })
          .join('')}
      </div>
    `;
  } else if (type === 'fill_blank') {
    const val = typeof effectiveDraft === 'string' ? effectiveDraft : '';
    controlHtml = `
      <div class="field">
        <input class="input" type="text" name="q_text_${escapeHtml(q.id)}" data-question-input="${escapeHtml(q.id)}" placeholder="Type your exact answer…" value="${escapeHtml(val)}" ${res ? 'readonly' : ''} />
      </div>
      ${
        res?.answerConfig?.acceptedAnswers?.length
          ? `<div style="font-size:12.5px; color:var(--color-text-muted);">Accepted answers: ${res.answerConfig.acceptedAnswers.map(escapeHtml).join(', ')}</div>`
          : ''
      }
    `;
  } else if (type === 'ordering') {
    const key = `${quizId}:${q.id}`;
    if (Array.isArray(draftValue) && draftValue.length === (q.options || []).length && !activeOrderByQuizQuestion[key]) {
      activeOrderByQuizQuestion[key] = draftValue.map(Number);
    } else if (!activeOrderByQuizQuestion[key]) {
      activeOrderByQuizQuestion[key] = (q.options || []).map((_, i) => i);
    }
    const order = activeOrderByQuizQuestion[key];
    controlHtml = `
      <div style="font-size:12px; color:var(--color-text-muted);">Arrange these steps in the correct sequence using Up / Down</div>
      <div style="display:flex; flex-direction:column; gap:6px;" data-order-list="${escapeHtml(q.id)}">
        ${order
          .map(
            (optIdx, pos) => `
          <div class="order-item-row" data-order-idx="${optIdx}">
            <span style="font-size:14px;"><strong class="mono-num">${pos + 1}.</strong> ${escapeHtml(q.options?.[optIdx] || '')}</span>
            ${
              res
                ? ''
                : `<div style="display:flex; gap:4px;">
                    <button type="button" class="btn btn-secondary btn-sm" data-move-order="${escapeHtml(q.id)}" data-pos="${pos}" data-dir="-1" ${pos === 0 ? 'disabled' : ''}>Up</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-move-order="${escapeHtml(q.id)}" data-pos="${pos}" data-dir="1" ${pos === order.length - 1 ? 'disabled' : ''}>Down</button>
                  </div>`
            }
          </div>
        `
          )
          .join('')}
      </div>
    `;
  } else if (type === 'short_answer' || type === 'long_form' || type === 'practical_submission') {
    const val = typeof effectiveDraft === 'string' ? effectiveDraft : '';
    const minH = type === 'long_form' ? '140px' : '82px';
    const placeholder =
      type === 'practical_submission'
        ? 'Paste your deliverable URL or explain your practical submission…'
        : type === 'long_form'
          ? 'Write a thorough, well-structured response covering all parts of the prompt…'
          : 'Write a concise 1–3 sentence response…';
    controlHtml = `
      <div style="font-size:12px; color:var(--color-amber); font-weight:600;">Manually graded by administrator after submission</div>
      <textarea class="textarea" name="q_text_${escapeHtml(q.id)}" data-question-input="${escapeHtml(q.id)}" style="min-height:${minH};" placeholder="${placeholder}" ${res ? 'readonly' : ''}>${escapeHtml(val)}</textarea>
    `;
  } else {
    // multiple_choice, true_false, scenario, case_study
    const options = type === 'true_false' && (!q.options || q.options.length === 0) ? ['True', 'False'] : q.options || [];
    const selectedDisplayIdx = res
      ? canonicalToDisplayIndex(res.selectedIndex, optionOrder)
      : draftValue !== undefined && draftValue !== null && draftValue !== ''
        ? Number(draftValue)
        : null;
    const correctDisplayIdx =
      res && !res.pendingReview && res.correctIndex !== null && res.correctIndex !== undefined
        ? canonicalToDisplayIndex(res.correctIndex, optionOrder)
        : null;

    controlHtml = `
      <div style="display:flex; flex-direction:column; gap:8px;">
        ${options
          .map((opt, optIdx) => {
            let optClass = '';
            if (res && !res.pendingReview && correctDisplayIdx !== null) {
              if (optIdx === correctDisplayIdx) optClass = 'is-correct';
              else if (optIdx === selectedDisplayIdx && !res.isCorrect) optClass = 'is-wrong';
            }
            const isChecked = selectedDisplayIdx === optIdx;
            return `
              <label class="quiz-option ${optClass} ${isChecked ? 'is-selected' : ''}">
                <input type="radio" name="q_${escapeHtml(q.id)}" value="${optIdx}" ${isChecked ? 'checked' : ''} ${res ? 'disabled' : ''} />
                <span style="font-size:14px;">${escapeHtml(opt)}</span>
              </label>
            `;
          })
          .join('')}
      </div>
    `;
  }

  return `
    <section class="card" id="q-card-${idx + 1}" style="display:flex; flex-direction:column; gap:12px;">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; flex-wrap:wrap;">
        <div style="font-weight:600; color:var(--color-navy);">
          <span class="mono-num">${idx + 1}.</span> ${escapeHtml(q.prompt)}
        </div>
        <span class="mono-num" style="font-size:12px; color:var(--color-text-muted);">${q.marks || 1} ${Number(q.marks || 1) === 1 ? 'mark' : 'marks'} · ${escapeHtml(type.replace('_', ' '))}</span>
      </div>
      ${contextHtml}
      ${controlHtml}
      ${
        res
          ? res.isUnanswered
            ? `<div class="pop-in" style="padding:10px 12px; border-radius:6px; font-size:13px; background:var(--color-amber-bg); color:var(--color-text);">
                <strong>Unanswered:</strong> ${res.explanation ? escapeHtml(res.explanation) : 'No response recorded before submission.'}
              </div>`
            : res.pendingReview
              ? `<div class="pop-in" style="padding:10px 12px; border-radius:6px; font-size:13px; background:var(--color-amber-bg); color:var(--color-navy);">
                  <strong>Submitted for review:</strong> ${escapeHtml(res.explanation || 'Your written response is queued for administrator grading.')}
                </div>`
              : res.explanation === null || res.explanation === undefined
                ? `<div class="pop-in" style="padding:10px 12px; border-radius:6px; font-size:13px; background:var(--color-bg); border:1px solid var(--color-border); color:var(--color-text-secondary);">
                    <strong>Answer key withheld:</strong> Pass this assessment or complete your remaining attempts to unlock detailed solutions and explanations.
                  </div>`
                : `<div class="pop-in" style="padding:10px 12px; border-radius:6px; font-size:13px; background:${res.isCorrect ? 'var(--color-green-bg)' : 'var(--color-amber-bg)'}; color:var(--color-text);">
                    <strong>${res.isCorrect ? 'Correct:' : 'Explanation:'}</strong> ${escapeHtml(res.explanation)}
                  </div>`
          : ''
      }
    </section>
  `;
}

/**
 * @param {import('../../types/kord.d.ts').RouteContext} ctx
 * @returns {Promise<import('../../types/kord.d.ts').PageView>}
 */
export async function renderQuizPage({ params, session, navigate, rerender, supabaseClient }) {
  const targetQuizId = params.assessmentId || params.quizId;
  const userId = session?.user?.id || '';

  /** @type {Awaited<ReturnType<typeof resolveCourseHierarchy>> | null} */
  let courseCtx = null;
  if (params.slug) {
    courseCtx = await resolveCourseHierarchy({
      courseSlug: params.slug,
      userId,
      requireEnrollment: true,
      client: supabaseClient,
    });
    if (courseCtx.status !== 'ok') {
      return (
        renderHierarchyGuard({
          ctx: courseCtx,
          userId,
          targetUrlAfterEnroll: `/courses/${params.slug}/assessments/${targetQuizId}`,
          navigate,
        }) || { html: '', bind() {} }
      );
    }
  }

  const quiz = await getQuizForLearner(targetQuizId, { userId, client: supabaseClient });
  if (!quiz) {
    // SEC-03: a gated quiz row is absent. That means locked / not enrolled /
    // paused / unpublished — never present it as simply "not found", and
    // never reveal its title or course from the gated row.
    return {
      html:
        renderErrorState({
          title: courseCtx ? 'Assessment locked' : 'Enroll to unlock this assessment',
          message: courseCtx
            ? 'This assessment unlocks as you progress through the course and earlier required assignments are approved. If you paused your enrolment, resume the course first.'
            : 'This assessment is part of a course. Sign in and enroll in its course, then progress through the lessons to unlock it.',
        }) +
        `<div style="margin-top:12px; text-align:center; display:flex; gap:10px; justify-content:center; flex-wrap:wrap;">
          ${
            courseCtx?.status === 'ok'
              ? `<a href="/courses/${escapeHtml(courseCtx.course.slug)}" data-link class="btn btn-primary btn-sm">Return to course</a>`
              : `<a href="/explore" data-link class="btn btn-primary btn-sm">Explore skills &amp; courses</a>
                 <a href="/login" data-link class="btn btn-secondary btn-sm">Sign in</a>`
          }
        </div>`,
      bind() {},
    };
  }
  if (courseCtx?.status === 'ok' && quiz.courseId !== courseCtx.course.id) {
    return {
      html: renderErrorState({
        title: 'Assessment not found',
        message: 'This assessment does not belong to the requested course or is currently unpublished.',
      }),
      bind() {},
    };
  }

  if (!courseCtx && quiz.course?.slug) {
    courseCtx = await resolveCourseHierarchy({
      courseSlug: quiz.course.slug,
      userId,
      requireEnrollment: true,
      client: supabaseClient,
    });
    if (courseCtx.status !== 'ok') {
      return (
        renderHierarchyGuard({
          ctx: courseCtx,
          userId,
          targetUrlAfterEnroll: `/courses/${quiz.course.slug}/assessments/${targetQuizId}`,
          navigate,
        }) || { html: '', bind() {} }
      );
    }
  }

  if (quiz.lessonId && userId) {
    const access = await canAccessLesson(quiz.lessonId, supabaseClient);
    if (!access.allowed) {
      return (
        renderHierarchyGuard({
          ctx: {
            status: 'lesson_locked',
            course: courseCtx?.status === 'ok' ? courseCtx.course : quiz.course,
            blockingLessonId: access.blockingLessonId,
            blockingLessonTitle: access.blockingLessonTitle,
            blockingPhaseId: access.blockingPhaseId,
            blockingAssignmentIds: access.blockingAssignmentIds || [],
            reason: access.reason,
          },
          userId,
          navigate,
        }) || { html: '', bind() {} }
      );
    }
  }

  const attempts = await getQuizAttempts(userId, quiz.id, supabaseClient);
  const completedView = lastResultByQuiz[quiz.id] || null;
  const latestResult = completedView?.result || null;

  const activeCourse = courseCtx?.status === 'ok' ? courseCtx.course : quiz.course;
  const backToLessonPath =
    activeCourse?.slug && quiz.phaseId && quiz.lessonId
      ? `/courses/${activeCourse.slug}/phases/${quiz.phaseId}/lessons/${quiz.lessonId}`
      : null;
  const backToPhasePath =
    activeCourse?.slug && quiz.phaseId ? `/courses/${activeCourse.slug}/phases/${quiz.phaseId}` : null;
  const backPath =
    backToLessonPath ||
    backToPhasePath ||
    (activeCourse?.slug ? `/courses/${activeCourse.slug}` : quiz.skill?.slug ? `/skills/${quiz.skill.slug}` : '/skills');
  const typeMeta = ASSESSMENT_TYPES.find((t) => t.key === quiz.quizType);
  const attemptsLeft = quiz.maxAttempts ? Math.max(0, quiz.maxAttempts - attempts.length) : null;
  const isLocked = quiz.maxAttempts !== null && quiz.maxAttempts !== undefined && attemptsLeft !== null && attemptsLeft <= 0;

  let quizSession = null;
  let sessionLoadError = '';
  if (!isLocked && !latestResult) {
    const shouldRestart = Boolean(restartRequestedByQuiz[quiz.id]);
    const shouldForceNew = Boolean(newAttemptRequestedByQuiz[quiz.id]);
    delete restartRequestedByQuiz[quiz.id];
    delete newAttemptRequestedByQuiz[quiz.id];
    try {
      quizSession = await startQuizSession(userId, quiz.id, {
        restartExpired: shouldRestart,
        forceNew: shouldForceNew,
        client: supabaseClient,
      });
    } catch (err) {
      sessionLoadError = err instanceof Error ? err.message : 'Unable to start assessment session.';
    }
  }

  if (sessionLoadError && !latestResult) {
    return {
      html: `
        ${renderErrorState({
          title: 'Assessment unavailable',
          message: sessionLoadError,
        })}
        <div style="margin-top:12px; text-align:center;">
          <a href="${escapeHtml(backPath)}" data-link class="btn btn-secondary btn-sm">Return to course</a>
        </div>
      `,
      bind() {},
    };
  }

  const sessionQuestions = Array.isArray(quizSession?.questions) && quizSession.questions.length > 0
    ? quizSession.questions
    : null;
  const displayQuestions = latestResult
    ? completedView.questions
    : sessionQuestions || quiz.questions || [];
  const optionOrdersMap = latestResult
    ? completedView.optionOrders || {}
    : quizSession?.optionOrders || {};
  const draftAnswers = quizSession?.draftAnswers || {};

  const configuredCount = displayQuestions.length || Number(quiz.questionCount || 0);
  const totalDurationSeconds =
    Number(quizSession?.durationSeconds || 0) ||
    computeAssessmentDurationSeconds(Math.max(1, configuredCount), quiz.secondsPerQuestion || 20);

  const isSessionExpired = Boolean(quizSession?.expired);
  const remainingSeconds =
    quizSession?.expiresAt && !isSessionExpired
      ? Math.max(
          0,
          Math.floor(
            (new Date(quizSession.expiresAt).getTime() -
              new Date(quizSession.serverNow || Date.now()).getTime()) /
              1000
          )
        )
      : totalDurationSeconds;

  const initialAnswered = latestResult
    ? displayQuestions.length - Number(latestResult.unansweredCount || 0)
    : displayQuestions.filter((q) => isAnswerProvided(q.questionType || 'multiple_choice', draftAnswers[q.id])).length;

  const hasPassThreshold = quiz.passPercent !== null && quiz.passPercent !== undefined;

  const breadcrumbItems = activeCourse?.slug
    ? [
        { label: 'Explore', href: '/explore' },
        ...(activeCourse.skill?.slug && activeCourse.skill?.title
          ? [{ label: activeCourse.skill.title, href: `/skills/${activeCourse.skill.slug}` }]
          : []),
        { label: activeCourse.title || 'Course', href: `/courses/${activeCourse.slug}` },
        ...(backToPhasePath ? [{ label: 'Phase overview', href: backToPhasePath }] : []),
        ...(backToLessonPath ? [{ label: 'Lesson', href: backToLessonPath }] : []),
        { label: quiz.title },
      ]
    : null;

  return {
    html: `
      ${
        breadcrumbItems && courseCtx?.status === 'ok'
          ? `
            ${renderCourseBreadcrumbs({ items: breadcrumbItems, showOutlineToggle: true })}
            ${renderCourseOutlineDrawer({
              course: courseCtx.course,
              orderedPhases: courseCtx.orderedPhases,
              phaseProgressById: courseCtx.phaseProgressById,
              progressByLesson: courseCtx.progressByLesson,
              assessments: courseCtx.assessments,
              challenges: courseCtx.challenges,
              activePhaseId: quiz.phaseId,
              courseProgress: courseCtx.courseProgress,
              lessonLockById: courseCtx.lessonLockById,
            })}
          `
          : `
            <div style="margin-bottom:14px;">
              <a href="${escapeHtml(backPath)}" data-link style="font-size:14px; font-weight:500;">← Back to ${backToLessonPath ? 'lesson' : backToPhasePath ? 'phase' : activeCourse ? escapeHtml(activeCourse.title) : 'Skill hub'}</a>
            </div>
          `
      }

      <div class="lab-split">
        <div style="display:flex; flex-direction:column; gap:20px;">
          <section class="card" style="position:sticky; top:68px; z-index:12;">
            <div class="meta-line" style="margin-bottom:6px;">
              <span>${escapeHtml(typeMeta?.label || 'Assessment')}</span>
              ${hasPassThreshold ? `<span class="meta-sep" aria-hidden="true">·</span><span class="mono-num">Pass: ${quiz.passPercent}%</span>` : ''}
              <span class="meta-sep" aria-hidden="true">·</span>
              <span class="mono-num">${displayQuestions.length} questions</span>
              <span class="meta-sep" aria-hidden="true">·</span>
              <span class="mono-num" id="quiz-timer-badge" style="font-weight:700; ${isSessionExpired ? 'color:var(--color-red);' : remainingSeconds <= 60 ? 'color:var(--color-red);' : 'color:var(--color-navy);'}">
                ${latestResult ? 'Submitted' : isSessionExpired ? 'Time expired' : `Time remaining: ${formatTimerSeconds(remainingSeconds)}`}
              </span>
              ${attemptsLeft !== null ? `<span class="meta-sep" aria-hidden="true">·</span><span class="mono-num">${attemptsLeft} attempts remaining</span>` : ''}
            </div>
            <h1 class="page-title">${escapeHtml(quiz.title)}</h1>
            <p class="page-subtitle" style="margin-bottom:14px;">${escapeHtml(quiz.description)}</p>

            ${renderProgressRail({
              id: 'quiz-completion-rail',
              label: 'Questions answered',
              value: initialAnswered,
              max: Math.max(1, displayQuestions.length),
              detail: `${initialAnswered}/${displayQuestions.length}`,
            })}

            ${
              displayQuestions.length > 0
                ? `<div style="display:flex; flex-wrap:wrap; gap:5px; margin-top:12px;" aria-label="Question navigator">
                    ${displayQuestions
                      .map((q, i) => {
                        const res = latestResult?.results?.find((r) => r.questionId === q.id);
                        const answered = res
                          ? !res.isUnanswered
                          : isAnswerProvided(q.questionType || 'multiple_choice', draftAnswers[q.id]);
                        let bg = 'var(--color-surface)';
                        let border = 'var(--color-border)';
                        let color = 'var(--color-text-secondary)';
                        if (res) {
                          if (res.isUnanswered) {
                            bg = 'var(--color-amber-bg)';
                            border = 'var(--color-amber-border)';
                          } else if (res.isCorrect) {
                            bg = 'var(--color-green-bg)';
                            border = 'var(--color-green)';
                          } else if (!res.pendingReview) {
                            bg = 'var(--color-red-bg)';
                            border = 'var(--color-red)';
                          }
                        } else if (answered) {
                          bg = 'var(--color-blue-soft)';
                          border = 'var(--color-blue)';
                          color = 'var(--color-navy)';
                        }
                        return `<a href="#q-card-${i + 1}" data-q-nav="${escapeHtml(q.id)}" class="mono-num" style="display:inline-flex; align-items:center; justify-content:center; width:28px; height:26px; font-size:11.5px; font-weight:600; border-radius:4px; text-decoration:none; background:${bg}; border:1px solid ${border}; color:${color};">${i + 1}</a>`;
                      })
                      .join('')}
                  </div>`
                : ''
            }
          </section>

          ${
            isSessionExpired && !latestResult
              ? `
            <section class="card" style="background:var(--color-amber-bg); border-color:var(--color-amber-border); display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;">
              <div>
                <strong style="color:var(--color-navy); display:block;">Previous timed session expired</strong>
                <span style="font-size:13.5px; color:var(--color-text-secondary);">Submit your saved draft answers now or start a fresh timed session.</span>
              </div>
              <div style="display:flex; gap:8px; flex-wrap:wrap;">
                <button type="button" class="btn btn-secondary btn-sm" id="submit-expired-draft-btn">Submit Saved Answers</button>
                <button type="button" class="btn btn-primary btn-sm" id="restart-quiz-session-btn">Start New Timed Session</button>
              </div>
            </section>
          `
              : ''
          }

          ${
            latestResult
              ? `
            <section class="card-workspace pop-in" id="quiz-result-banner" aria-live="polite">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:12px;">
                <div>
                  <div style="font-size:13px; color:var(--color-text-secondary);">
                    Attempt #${latestResult.attemptNumber || 1} result ·
                    ${latestResult.submissionMode === 'auto_timeout' ? 'Submitted automatically when timer expired' : 'Submitted manually'}
                    ${latestResult.submittedAt ? ` · ${formatDateTime(latestResult.submittedAt)}` : ''}
                  </div>
                  <div class="mono-num" style="font-size:1.5rem; font-weight:700; color:var(--color-navy);">
                    ${latestResult.score}/${latestResult.total} marks (${latestResult.percentage}%)
                  </div>
                </div>
                ${
                  latestResult.reviewStatus === 'pending_review'
                    ? renderStatusBadge('pending_review')
                    : hasPassThreshold && latestResult.passed !== null
                      ? renderStatusBadge(latestResult.passed ? 'passed' : 'failed')
                      : renderStatusBadge('completed')
                }
              </div>

              <div class="meta-line" style="margin-bottom:10px; font-size:13.5px;">
                <span class="mono-num"><strong>${latestResult.correctCount ?? 0}</strong> correct</span>
                <span class="meta-sep" aria-hidden="true">·</span>
                <span class="mono-num"><strong>${latestResult.incorrectCount ?? 0}</strong> incorrect</span>
                <span class="meta-sep" aria-hidden="true">·</span>
                <span class="mono-num"><strong>${latestResult.unansweredCount ?? 0}</strong> unanswered</span>
              </div>

              <p style="font-size:14px; color:var(--color-text-secondary); margin-bottom:14px;">
                ${
                  latestResult.reviewStatus === 'pending_review'
                    ? 'Auto-graded items are scored above. Your written/practical answers are queued for administrator review.'
                    : hasPassThreshold
                      ? latestResult.passed
                        ? 'Passed! Your course and skill progression have been updated.'
                        : `Score ${quiz.passPercent}% or higher to pass. Review the explanations below before starting a new attempt.`
                      : 'Assessment recorded. Review your question-by-question breakdown and explanations below.'
                }
              </p>

              <div style="display:flex; gap:10px; flex-wrap:wrap;">
                ${
                  !isLocked
                    ? `<button type="button" class="btn btn-primary btn-sm" id="start-new-attempt-btn">Start New Randomized Attempt</button>`
                    : ''
                }
                <a href="${escapeHtml(backPath)}" data-link class="btn btn-secondary btn-sm">Return to ${backToLessonPath ? 'lesson' : 'course'}</a>
              </div>
            </section>
          `
              : ''
          }

          <form id="quiz-form" class="form-stack">
            ${displayQuestions
              .map((q, idx) => {
                const res = latestResult?.results?.find((r) => r.questionId === q.id);
                const typedQ = /** @type {import('../../types/kord.d.ts').QuizQuestion} */ (q);
                const optOrder = typedQ.optionOrder || optionOrdersMap[q.id] || null;
                return renderQuestionInput(q, idx, res, quiz.id, draftAnswers[q.id], optOrder);
              })
              .join('')}

            <div class="field-error" id="quiz-error" role="alert"></div>

            ${
              !latestResult
                ? `<div style="display:flex; gap:12px; flex-wrap:wrap; align-items:center;">
                    <button type="submit" class="btn btn-primary" id="quiz-submit-btn" ${isLocked || isSessionExpired ? 'disabled' : ''}>
                      ${
                        isLocked
                          ? `Attempt limit reached (${quiz.maxAttempts})`
                          : isSessionExpired
                            ? 'Timed session expired — submit saved answers or restart above'
                            : 'Submit assessment'
                      }
                    </button>
                  </div>`
                : ''
            }
          </form>
        </div>

        <aside class="card">
          <h2 style="font-size:1.05rem; margin-bottom:10px;">Attempt history</h2>
          ${
            attempts.length > 0
              ? `
            <div class="divider-list">
              ${attempts
                .map(
                  (a) => `
                <div class="divider-row" style="flex-direction:column; align-items:stretch; gap:4px;">
                  <div style="display:flex; justify-content:space-between; align-items:center;">
                    <div class="mono-num" style="font-weight:600;">${a.score}/${a.total} (${a.percentage}%)</div>
                    ${
                      a.reviewStatus === 'pending_review'
                        ? renderStatusBadge('pending_review')
                        : a.passed === true
                          ? renderStatusBadge('passed')
                          : a.passed === false
                            ? renderStatusBadge('failed')
                            : renderStatusBadge('completed')
                    }
                  </div>
                  <div style="font-size:12px; color:var(--color-text-muted);">
                    ${formatDateTime(a.submittedAt || a.createdAt)}
                    ${a.submissionMode === 'auto_timeout' ? ' · Auto-submitted (timeout)' : ''}
                    ${a.unansweredCount ? ` · ${a.unansweredCount} unanswered` : ''}
                  </div>
                  ${a.manualFeedback ? `<div style="font-size:12.5px; color:var(--color-navy); margin-top:2px;">Feedback: ${escapeHtml(a.manualFeedback)}</div>` : ''}
                </div>
              `
                )
                .join('')}
            </div>
          `
              : '<p style="font-size:14px; color:var(--color-text-muted);">No attempts submitted yet. Answer keys and explanations remain hidden until after you submit.</p>'
          }
        </aside>
      </div>
    `,
    /** @param {HTMLElement} root */
    bind(root) {
      bindCourseOutlineDrawer(root);
      const form = /** @type {HTMLFormElement | null} */ (root.querySelector('#quiz-form'));
      const errEl = /** @type {HTMLElement | null} */ (root.querySelector('#quiz-error'));
      const btn = /** @type {HTMLButtonElement | null} */ (root.querySelector('#quiz-submit-btn'));
      const rail = /** @type {HTMLElement | null} */ (root.querySelector('#quiz-completion-rail'));
      const timerEl = /** @type {HTMLElement | null} */ (root.querySelector('#quiz-timer-badge'));

      let submitInFlight = false;
      /** @type {number | undefined} */
      let timerId;
      /** @type {number | undefined} */
      let draftSaveTimer;

      root.querySelector('#restart-quiz-session-btn')?.addEventListener('click', () => {
        restartRequestedByQuiz[quiz.id] = true;
        delete lastResultByQuiz[quiz.id];
        rerender({ silent: true });
      });

      root.querySelector('#start-new-attempt-btn')?.addEventListener('click', () => {
        newAttemptRequestedByQuiz[quiz.id] = true;
        delete lastResultByQuiz[quiz.id];
        activeOrderByQuizQuestion = {};
        rerender({ silent: true });
      });

      const collectAnswers = () => {
        /** @type {Record<string, unknown>} */
        const answersMap = {};
        let answered = 0;
        /** @type {number[]} */
        const missingPrompts = [];

        displayQuestions.forEach((q, idx) => {
          if (!form) return;
          const type = q.questionType || 'multiple_choice';
          if (type === 'multiple_select') {
            const checked = [...form.querySelectorAll(`input[name="q_${q.id}"]:checked`)].map((c) =>
              Number(/** @type {HTMLInputElement} */ (c).value)
            );
            if (checked.length > 0) {
              answersMap[q.id] = checked;
              answered += 1;
            } else {
              missingPrompts.push(idx + 1);
            }
          } else if (type === 'fill_blank' || isManualQuestionType(type)) {
            const inp = /** @type {HTMLInputElement | HTMLTextAreaElement | null} */ (
              form.querySelector(`[data-question-input="${q.id}"]`)
            );
            const val = inp ? inp.value.trim() : '';
            if (val.length > 0) {
              answersMap[q.id] = val;
              answered += 1;
            } else {
              missingPrompts.push(idx + 1);
            }
          } else if (type === 'ordering') {
            const key = `${quiz.id}:${q.id}`;
            answersMap[q.id] = (activeOrderByQuizQuestion[key] || []).slice();
            answered += 1;
          } else {
            const checked = /** @type {HTMLInputElement | null} */ (
              form.querySelector(`input[name="q_${q.id}"]:checked`)
            );
            if (checked) {
              answersMap[q.id] = Number(checked.value);
              answered += 1;
            } else {
              missingPrompts.push(idx + 1);
            }
          }
        });

        return { answersMap, answered, missingPrompts };
      };

      const persistDraft = () => {
        if (!quizSession?.sessionId || latestResult || isSessionExpired) return;
        const { answersMap } = collectAnswers();
        if (draftSaveTimer !== undefined) window.clearTimeout(draftSaveTimer);
        draftSaveTimer = window.setTimeout(() => {
          saveQuizDraftAnswers(quizSession.sessionId || '', answersMap, supabaseClient).catch(() => {});
        }, 200);
      };

      /** @param {'manual' | 'auto_timeout'} mode */
      const performSubmission = async (mode) => {
        if (submitInFlight || isLocked || latestResult) return;
        if (mode === 'manual' && isSessionExpired) return;
        if (errEl) errEl.textContent = '';

        const { answersMap, missingPrompts } = collectAnswers();
        if (mode === 'manual' && missingPrompts.length > 0) {
          if (errEl) {
            errEl.textContent = `Please complete question(s) ${missingPrompts.slice(0, 8).join(', ')}${missingPrompts.length > 8 ? '…' : ''} before submitting.`;
          }
          return;
        }

        submitInFlight = true;
        if (timerId !== undefined) window.clearInterval(timerId);
        if (draftSaveTimer !== undefined) window.clearTimeout(draftSaveTimer);
        if (btn) {
          btn.disabled = true;
          btn.textContent = mode === 'auto_timeout' ? 'Time expired — Submitting…' : 'Grading…';
        }

        try {
          const attemptKey = buildIdempotencyKey(
            'quiz-attempt',
            userId,
            quiz.id,
            quizSession?.sessionId || attempts.length + 1,
            mode
          );
          const graded = await submitQuiz(userId, quiz.id, answersMap, attemptKey, supabaseClient, {
            sessionId: quizSession?.sessionId || null,
            submissionMode: mode,
          });
          lastResultByQuiz[quiz.id] = {
            result: graded,
            questions: displayQuestions,
            optionOrders: optionOrdersMap,
          };
          showToast(
            mode === 'auto_timeout'
              ? `Time expired — assessment submitted automatically (${graded.percentage}%).`
              : graded.reviewStatus === 'pending_review'
                ? 'Submitted! Written answers queued for administrator grading.'
                : hasPassThreshold && graded.passed
                  ? `Passed with ${graded.percentage}%!`
                  : `Assessment submitted (${graded.percentage}%).`,
            graded.passed ? 'success' : 'info'
          );
          await rerender({ silent: true });
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } catch (err) {
          submitInFlight = false;
          if (errEl) errEl.textContent = err instanceof Error ? err.message : 'Unable to submit assessment.';
          if (btn) {
            btn.disabled = false;
            btn.textContent = 'Submit assessment';
          }
        }
      };

      root.querySelector('#submit-expired-draft-btn')?.addEventListener('click', () => {
        performSubmission('auto_timeout');
      });

      // Server-synchronized 20s/question countdown timer with auto-submit at 0
      if (!latestResult && timerEl && !isLocked && !isSessionExpired && quizSession) {
        let secondsLeft = remainingSeconds;
        timerId = window.setInterval(() => {
          if (!document.body.contains(timerEl)) {
            if (timerId !== undefined) window.clearInterval(timerId);
            return;
          }
          secondsLeft = Math.max(0, secondsLeft - 1);
          timerEl.textContent = `Time remaining: ${formatTimerSeconds(secondsLeft)}`;
          if (secondsLeft <= 60) timerEl.style.color = 'var(--color-red)';
          if (secondsLeft === 0) {
            if (timerId !== undefined) window.clearInterval(timerId);
            performSubmission('auto_timeout');
          }
        }, 1000);
      }

      // Ordering button interactions
      /** @param {Element} container */
      const attachOrderControls = (container) => {
        container.querySelectorAll('[data-move-order]').forEach((node) => {
          const moveBtn = /** @type {HTMLButtonElement} */ (node);
          moveBtn.addEventListener('click', () => {
            const qId = moveBtn.dataset.moveOrder;
            const pos = Number(moveBtn.dataset.pos);
            const dir = Number(moveBtn.dataset.dir);
            const key = `${quiz.id}:${qId}`;
            const arr = activeOrderByQuizQuestion[key];
            if (!arr) return;
            const target = pos + dir;
            if (target < 0 || target >= arr.length) return;
            [arr[pos], arr[target]] = [arr[target], arr[pos]];
            const q = displayQuestions.find((x) => x.id === qId);
            const listEl = root.querySelector(`[data-order-list="${qId}"]`);
            if (listEl && q) {
              listEl.innerHTML = arr
                .map(
                  (optIdx, i) => `
                <div class="order-item-row" data-order-idx="${optIdx}">
                  <span style="font-size:14px;"><strong class="mono-num">${i + 1}.</strong> ${escapeHtml(q.options?.[optIdx] || '')}</span>
                  <div style="display:flex; gap:4px;">
                    <button type="button" class="btn btn-secondary btn-sm" data-move-order="${escapeHtml(q.id)}" data-pos="${i}" data-dir="-1" ${i === 0 ? 'disabled' : ''}>Up</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-move-order="${escapeHtml(q.id)}" data-pos="${i}" data-dir="1" ${i === arr.length - 1 ? 'disabled' : ''}>Down</button>
                  </div>
                </div>
              `
                )
                .join('');
              attachOrderControls(listEl);
              persistDraft();
            }
          });
        });
      };
      attachOrderControls(root);

      const updateSelectionFeedback = () => {
        if (!form || latestResult) return;
        displayQuestions.forEach((q) => {
          form.querySelectorAll(`input[name="q_${q.id}"]`).forEach((node) => {
            const input = /** @type {HTMLInputElement} */ (node);
            input.closest('.quiz-option')?.classList.toggle('is-selected', input.checked);
          });
        });

        const { answersMap, answered } = collectAnswers();
        if (rail) {
          const total = Math.max(1, displayQuestions.length);
          const pct = Math.round((answered / total) * 100);
          const fillEl = /** @type {HTMLElement | null} */ (rail.querySelector('[data-rail-fill]'));
          const detailEl = /** @type {HTMLElement | null} */ (rail.querySelector('[data-rail-detail]'));
          if (fillEl) fillEl.style.width = `${pct}%`;
          if (detailEl) detailEl.textContent = `${answered}/${displayQuestions.length}`;
        }
        displayQuestions.forEach((q) => {
          const chip = /** @type {HTMLElement | null} */ (root.querySelector(`[data-q-nav="${q.id}"]`));
          if (!chip) return;
          const ok = isAnswerProvided(q.questionType || 'multiple_choice', answersMap[q.id]);
          chip.style.background = ok ? 'var(--color-blue-soft)' : 'var(--color-surface)';
          chip.style.borderColor = ok ? 'var(--color-blue)' : 'var(--color-border)';
          chip.style.color = ok ? 'var(--color-navy)' : 'var(--color-text-secondary)';
        });
        if (errEl) errEl.textContent = '';
        persistDraft();
      };

      form?.addEventListener('change', updateSelectionFeedback);
      form?.addEventListener('input', updateSelectionFeedback);

      form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        await performSubmission('manual');
      });
    },
  };
}
