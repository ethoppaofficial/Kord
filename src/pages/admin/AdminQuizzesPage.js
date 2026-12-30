/**
 * Page module: AdminQuizzesPage.js. Exports: renderAdminQuizzesPage.
 * Full documentation: docs/codebase/01-PAGES-AND-ROUTES.md
 */
import {
  adminListAllQuizzes,
  adminUpsertAssessment,
  adminGetQuizQuestions,
  adminUpsertQuestion,
  adminDeleteQuestion,
} from '../../lib/repositories/quizRepository.js';
import { listSkills, listAllCourses, getCourseById } from '../../lib/repositories/contentRepository.js';
import {
  resolveAssessmentBankReadiness,
  computeAssessmentDurationSeconds,
  formatTimerSeconds,
  selectAttemptQuestions,
  shuffleQuestionOptions,
} from '../../lib/assessmentEngine.js';
import { ASSESSMENT_TYPES, QUESTION_TYPES } from '../../lib/constants.js';
import { escapeHtml } from '../../lib/formatters.js';
import { registerSessionCleanup } from '../../lib/sessionLifecycle.js';
import { renderAdminLayout } from '../../components/AdminLayout.js';
import { renderStatusBadge } from '../../components/Common.js';
import { showToast } from '../../components/Toast.js';

/** @type {string | null} */
let selectedQuizId = null;
let selectedQuestionType = 'multiple_choice';
/** @type {string | null} */
let editingQuestionId = null;
/** @type {Array<{ text: string }>} */
let draftChoiceOptions = [{ text: '' }, { text: '' }, { text: '' }, { text: '' }];
let draftCorrectIndex = 0;
let previewOpen = false;
/** @type {string} */
let createCourseId = '';
/** @type {string} */
let createPhaseId = '';
let showArchivedLegacy = false;

registerSessionCleanup(() => {
  selectedQuizId = null;
  selectedQuestionType = 'multiple_choice';
  editingQuestionId = null;
  draftChoiceOptions = [{ text: '' }, { text: '' }, { text: '' }, { text: '' }];
  draftCorrectIndex = 0;
  previewOpen = false;
  createCourseId = '';
  createPhaseId = '';
  showArchivedLegacy = false;
});

/**
 * @param {import('../../types/kord.d.ts').RouteContext} ctx
 * @returns {Promise<import('../../types/kord.d.ts').PageView>}
 */
export async function renderAdminQuizzesPage({ currentPath, rerender, supabaseClient }) {
  const [quizzes, skills, courses] = await Promise.all([
    adminListAllQuizzes({ includeArchived: showArchivedLegacy, client: supabaseClient }),
    listSkills({ includeDrafts: true, includeArchived: showArchivedLegacy, client: supabaseClient }),
    listAllCourses({ includeDrafts: true, includeArchived: showArchivedLegacy, client: supabaseClient }),
  ]);

  if (!selectedQuizId || !quizzes.some((q) => q.id === selectedQuizId)) {
    selectedQuizId = quizzes[0]?.id || null;
  }

  const activeQuiz = quizzes.find((q) => q.id === selectedQuizId) || null;
  const questions = selectedQuizId ? await adminGetQuizQuestions(selectedQuizId, supabaseClient) : [];
  const editingQuestion = editingQuestionId
    ? questions.find((q) => q.id === editingQuestionId) || null
    : null;

  const activeCourseDetail = activeQuiz?.courseId
    ? await getCourseById(activeQuiz.courseId, {
        includeDrafts: true,
        includeArchived: showArchivedLegacy,
        client: supabaseClient,
      })
    : null;
  const createCourseDetail = createCourseId
    ? await getCourseById(createCourseId, {
        includeDrafts: true,
        includeArchived: showArchivedLegacy,
        client: supabaseClient,
      })
    : null;

  const readiness = resolveAssessmentBankReadiness(activeQuiz, questions);
  const timerSecs = computeAssessmentDurationSeconds(
    readiness.configuredCount || 1,
    activeQuiz?.secondsPerQuestion || 20
  );

  const isManual = ['short_answer', 'long_form', 'practical_submission'].includes(selectedQuestionType);
  const isFill = selectedQuestionType === 'fill_blank';
  const isOrder = selectedQuestionType === 'ordering';
  const isMultiSelect = selectedQuestionType === 'multiple_select';
  const isTrueFalse = selectedQuestionType === 'true_false';
  const isSingleChoiceVisual = !isManual && !isFill && !isOrder && !isMultiSelect && !isTrueFalse;

  /** @type {import('../../types/kord.d.ts').QuizQuestion[]} */
  let previewSample = [];
  if (previewOpen && activeQuiz) {
    const pub = questions.filter((q) => (q.publicationStatus || 'published') === 'published');
    try {
      const target = Math.min(pub.length, readiness.configuredCount || pub.length);
      previewSample = selectAttemptQuestions({ publishedQuestions: pub, targetCount: target }).map((q) => {
        const shuf = shuffleQuestionOptions(q);
        return { ...q, options: shuf.options };
      });
    } catch {
      previewSample = [];
    }
  }

  const innerHtml = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Assessments &amp; Question Bank</h1>
        <p class="page-subtitle">Manage Lesson Assessments (20–40 questions) and Final Course Assessments (50 questions) with bank readiness checks, option shuffling, and preview mode.</p>
      </div>
      <label style="display:inline-flex; align-items:center; gap:6px; font-size:12.5px; color:var(--color-text-secondary); cursor:pointer;">
        <input type="checkbox" id="toggle-archived-quizzes" ${showArchivedLegacy ? 'checked' : ''} />
        <span>Show archived legacy curriculum</span>
      </label>
    </div>

    <div class="card" style="margin-bottom:20px;">
      <div class="lab-grid-2">
        <div class="field">
          <label class="field-label" for="admin-quiz-select">Select Assessment (${quizzes.length})</label>
          <select class="select" id="admin-quiz-select">
            ${
              quizzes.length === 0
                ? '<option value="">No assessments created yet</option>'
                : quizzes
                    .map(
                      (q) => `<option value="${escapeHtml(q.id)}" ${q.id === selectedQuizId ? 'selected' : ''}>[${escapeHtml(q.publicationStatus || 'published')}] ${escapeHtml(q.skillTitle || '')}${q.courseTitle ? ` · ${escapeHtml(q.courseTitle)}` : ''} — ${escapeHtml(q.title)}</option>`
                    )
                    .join('')
            }
          </select>
        </div>
        <div style="display:flex; flex-direction:column; justify-content:flex-end; gap:8px;">
          ${
            activeQuiz
              ? `<div class="meta-line">
                  ${renderStatusBadge(activeQuiz.publicationStatus === 'archived' ? 'archived' : activeQuiz.publicationStatus === 'draft' ? 'draft' : 'published')}
                  <span>${escapeHtml(ASSESSMENT_TYPES.find((t) => t.key === activeQuiz.quizType)?.label || activeQuiz.quizType)}</span>
                  <span class="meta-sep">·</span>
                  <span class="mono-num">${readiness.configuredCount} drawn / ${readiness.publishedCount} published (${readiness.draftCount} draft)</span>
                  <span class="meta-sep">·</span>
                  <span class="mono-num">${formatTimerSeconds(timerSecs)} timer</span>
                  <span class="meta-sep">·</span>
                  <span class="mono-num">${activeQuiz.passPercent != null ? `Pass: ${activeQuiz.passPercent}%` : 'No pass threshold'}</span>
                </div>`
              : ''
          }
          ${
            activeQuiz
              ? `<div style="display:flex; gap:8px; flex-wrap:wrap;">
                  <button type="button" class="btn btn-secondary btn-sm" id="toggle-assessment-preview-btn">
                    ${previewOpen ? 'Hide Learner Preview' : 'Preview Assessment as Learner'}
                  </button>
                </div>`
              : ''
          }
        </div>
      </div>

      ${
        activeQuiz && !readiness.canPublish
          ? `<div style="margin-top:12px; padding:10px 12px; border-radius:var(--radius-sm); background:var(--color-amber-bg); border:1px solid var(--color-amber-border); font-size:13px; color:var(--color-navy);">
              <strong>Bank readiness alert:</strong> This assessment is configured for <strong>${readiness.configuredCount}</strong> presented questions, but only <strong>${readiness.publishedCount}</strong> published question(s) exist in the bank (short by ${readiness.shortfall}). Add or publish at least ${readiness.shortfall} more question(s) before publishing.
            </div>`
          : ''
      }
      ${
        activeQuiz && !readiness.meetsPolicyCount
          ? `<div style="margin-top:8px; padding:8px 12px; border-radius:var(--radius-sm); background:var(--color-bg); border:1px solid var(--color-border); font-size:12.5px; color:var(--color-text-secondary);">
              <strong>Guideline note:</strong> ${escapeHtml(readiness.policyNote)}
            </div>`
          : ''
      }
    </div>

    ${
      previewOpen && activeQuiz
        ? `<section class="card" style="margin-bottom:20px; border:2px solid var(--color-blue);">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:12px;">
              <div>
                <h2 class="section-heading" style="margin:0;">Assessment Preview: ${escapeHtml(activeQuiz.title)}</h2>
                <div class="meta-line" style="margin-top:4px;">
                  <span class="mono-num">${previewSample.length} randomized published questions</span>
                  <span class="meta-sep">·</span>
                  <span class="mono-num">${formatTimerSeconds(timerSecs)} countdown (20s/question)</span>
                  ${activeQuiz.passPercent != null ? `<span class="meta-sep">·</span><span class="mono-num">Pass: ${activeQuiz.passPercent}%</span>` : ''}
                </div>
              </div>
              <button type="button" class="btn btn-secondary btn-sm" id="reshuffle-preview-btn">Reshuffle Sample</button>
            </div>
            ${
              previewSample.length === 0
                ? '<p style="font-size:13.5px; color:var(--color-text-muted);">No published questions available to preview yet.</p>'
                : `<div class="divider-list">
                    ${previewSample
                      .slice(0, 10)
                      .map(
                        (q, idx) => `<div class="divider-row" style="flex-direction:column; align-items:stretch; gap:6px;">
                          <strong style="font-size:13.5px; color:var(--color-navy);"><span class="mono-num">${idx + 1}.</span> ${escapeHtml(q.prompt)}</strong>
                          <div style="display:flex; flex-direction:column; gap:3px; padding-left:14px; font-size:12.5px; color:var(--color-text-secondary);">
                            ${(q.options || []).map((/** @type {string} */ opt, /** @type {number} */ oi) => `<div>${String.fromCharCode(65 + oi)}. ${escapeHtml(opt)}</div>`).join('')}
                          </div>
                        </div>`
                      )
                      .join('')}
                    ${previewSample.length > 10 ? `<div style="padding-top:8px; font-size:12.5px; color:var(--color-text-muted);">Showing first 10 of ${previewSample.length} sampled questions in preview.</div>` : ''}
                  </div>`
            }
          </section>`
        : ''
    }

    <div class="lab-split">
      <section class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; flex-wrap:wrap; gap:8px;">
          <h2 class="section-heading" style="margin:0;">Question Bank (${questions.length} total · ${readiness.publishedCount} published)</h2>
        </div>
        <div class="divider-list">
          ${
            questions.length === 0
              ? '<p style="font-size:14px; color:var(--color-text-muted);">No questions added yet. Add questions using the editor on the right.</p>'
              : questions
                  .map(
                    (q, i) => `
                  <div class="divider-row" style="flex-direction:column; align-items:stretch; gap:8px;">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; flex-wrap:wrap;">
                      <div style="flex:1; min-width:220px;">
                        <div class="meta-line" style="margin-bottom:3px;">
                          ${renderStatusBadge(q.publicationStatus === 'archived' ? 'archived' : (q.publicationStatus || 'published') === 'draft' ? 'draft' : 'published')}
                          <span>${escapeHtml((q.questionType || 'multiple_choice').replace('_', ' '))}</span>
                          <span class="meta-sep">·</span>
                          <span class="mono-num">${q.marks || 1} marks</span>
                          <span class="meta-sep">·</span>
                          <span>${escapeHtml(q.difficulty || 'medium')}</span>
                        </div>
                        <strong style="color:var(--color-navy);"><span class="mono-num">${i + 1}.</span> ${escapeHtml(q.prompt)}</strong>
                      </div>
                      <div style="display:flex; gap:6px; flex-wrap:wrap;">
                        <button type="button" class="btn btn-secondary btn-sm" data-edit-q="${escapeHtml(q.id)}">Edit</button>
                        <button type="button" class="btn btn-ghost btn-sm" data-toggle-q-status="${escapeHtml(q.id)}" data-next-status="${(q.publicationStatus || 'published') === 'published' ? 'draft' : 'published'}">
                          ${(q.publicationStatus || 'published') === 'published' ? 'Set Draft' : 'Publish'}
                        </button>
                        <button type="button" class="btn btn-danger btn-sm" data-del-q="${escapeHtml(q.id)}">Remove</button>
                      </div>
                    </div>
                    ${q.contextText ? `<div style="font-size:12.5px; color:var(--color-text-secondary); padding:6px 10px; background:var(--color-bg); border-radius:4px;">${escapeHtml(q.contextText)}</div>` : ''}
                    ${
                      (q.options || []).length > 0
                        ? `<ol start="1" style="margin:0; padding-left:20px; font-size:13px; color:var(--color-text-secondary);">
                            ${(q.options || [])
                              .map((opt, idx) => {
                                const isHit =
                                  q.questionType === 'multiple_select'
                                    ? (q.correctIndices || []).includes(idx)
                                    : q.questionType === 'ordering'
                                      ? false
                                      : idx === q.correctIndex;
                                return `<li style="${isHit ? 'color:var(--color-green); font-weight:600;' : ''}">${escapeHtml(opt)} ${isHit ? '(Correct)' : ''}</li>`;
                              })
                              .join('')}
                          </ol>`
                        : ''
                    }
                    ${
                      q.acceptedAnswers?.length
                        ? `<div style="font-size:12.5px; color:var(--color-green);">Accepted: ${q.acceptedAnswers.map(escapeHtml).join(', ')}</div>`
                        : ''
                    }
                    <div style="font-size:12px; color:var(--color-text-muted);">
                      <strong>Explanation / Rubric:</strong> ${escapeHtml(q.explanation)}
                    </div>
                  </div>
                `
                  )
                  .join('')
          }
        </div>
      </section>

      <aside style="display:flex; flex-direction:column; gap:18px;">
        <div class="card-workspace">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:12px;">
            <h2 style="font-size:1.05rem; margin:0;">${editingQuestion ? 'Edit Question' : 'Add Question'}</h2>
            ${editingQuestion ? `<button type="button" class="btn btn-ghost btn-sm" id="cancel-edit-q-btn">Cancel Edit</button>` : ''}
          </div>
          <form id="admin-question-form" class="form-stack">
            <div class="lab-grid-2">
              <div class="field">
                <label class="field-label" for="q-type">Question Format</label>
                <select class="select" id="q-type" name="questionType">
                  ${QUESTION_TYPES.map(
                    (t) => `<option value="${t.key}" ${t.key === selectedQuestionType ? 'selected' : ''}>${escapeHtml(t.label)}${t.autoGraded ? '' : ' (Admin review)'}</option>`
                  ).join('')}
                </select>
              </div>
              <div class="field">
                <label class="field-label" for="q-status">Question Status</label>
                <select class="select" id="q-status" name="publicationStatus">
                  <option value="published" ${(editingQuestion?.publicationStatus || 'published') === 'published' ? 'selected' : ''}>Published (Active bank)</option>
                  <option value="draft" ${editingQuestion?.publicationStatus === 'draft' ? 'selected' : ''}>Draft (Excluded from learners)</option>
                </select>
              </div>
            </div>

            <div class="lab-grid-2">
              <div class="field">
                <label class="field-label" for="q-marks">Marks</label>
                <input class="input" id="q-marks" name="marks" type="number" min="1" max="50" value="${Number(editingQuestion?.marks || 1)}" />
              </div>
              <div class="field">
                <label class="field-label" for="q-diff">Difficulty</label>
                <select class="select" id="q-diff" name="difficulty">
                  <option value="easy" ${editingQuestion?.difficulty === 'easy' ? 'selected' : ''}>Easy</option>
                  <option value="medium" ${!editingQuestion || editingQuestion.difficulty === 'medium' ? 'selected' : ''}>Medium</option>
                  <option value="hard" ${editingQuestion?.difficulty === 'hard' ? 'selected' : ''}>Hard</option>
                </select>
              </div>
            </div>

            <div class="field">
              <label class="field-label" for="q-prompt">Question prompt</label>
              <textarea class="textarea" id="q-prompt" name="prompt" style="min-height:74px;" required placeholder="Enter the assessment prompt…">${escapeHtml(editingQuestion?.prompt || '')}</textarea>
            </div>

            ${
              selectedQuestionType === 'scenario' || selectedQuestionType === 'case_study'
                ? `<div class="field">
                    <label class="field-label" for="q-context">Scenario / Case Study Context</label>
                    <textarea class="textarea" id="q-context" name="contextText" style="min-height:70px;" placeholder="Background scenario data for the learner to analyze…">${escapeHtml(editingQuestion?.contextText || '')}</textarea>
                  </div>`
                : ''
            }

            ${
              isManual
                ? `<div style="padding:10px 12px; background:var(--color-amber-bg); border:1px solid var(--color-amber-border); border-radius:6px; font-size:12.5px;">
                    Written / practical responses are routed to Admin Submission Review after the learner submits.
                  </div>`
                : isFill
                  ? `<div class="field">
                      <label class="field-label" for="q-accepted">Accepted answers (comma-separated)</label>
                      <input class="input" id="q-accepted" name="acceptedAnswersCsv" required value="${escapeHtml((editingQuestion?.acceptedAnswers || []).join(', '))}" placeholder="e.g. BLUF, Bottom Line Up Front" />
                    </div>`
                  : isTrueFalse
                    ? `<div class="field">
                        <label class="field-label" for="q-correct">Correct answer</label>
                        <select class="select" id="q-correct" name="correctIndex">
                          <option value="0" ${(editingQuestion?.correctIndex ?? 0) === 0 ? 'selected' : ''}>True</option>
                          <option value="1" ${editingQuestion?.correctIndex === 1 ? 'selected' : ''}>False</option>
                        </select>
                      </div>`
                    : isSingleChoiceVisual
                      ? `<div class="field">
                          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:4px;">
                            <span class="field-label" style="margin:0;">Options &amp; Correct Answer</span>
                            ${draftChoiceOptions.length < 6 ? `<button type="button" class="btn btn-ghost btn-sm" id="add-choice-opt-btn">+ Add option</button>` : ''}
                          </div>
                          <div class="admin-question-options">
                            ${draftChoiceOptions
                              .map(
                                (opt, oIdx) => `
                              <div class="admin-question-opt-row">
                                <label class="admin-question-radio" title="Mark option ${oIdx + 1} as correct">
                                  <input type="radio" name="correctIndex" value="${oIdx}" data-choice-radio="${oIdx}" ${draftCorrectIndex === oIdx ? 'checked' : ''} />
                                  <span>Correct</span>
                                </label>
                                <input class="input" data-choice-opt="${oIdx}" value="${escapeHtml(opt.text)}" required placeholder="Option ${oIdx + 1}" />
                                ${
                                  draftChoiceOptions.length > 2
                                    ? `<button type="button" class="btn btn-ghost btn-sm" data-del-choice-opt="${oIdx}" title="Remove option">×</button>`
                                    : ''
                                }
                              </div>
                            `
                              )
                              .join('')}
                          </div>
                        </div>`
                      : `
                        <div class="field">
                          <label class="field-label" for="q-options-lines">${isOrder ? 'Steps in CORRECT sequence (one per line)' : 'Options (one per line)'}</label>
                          <textarea class="textarea" id="q-options-lines" name="optionsLines" style="min-height:84px;" required placeholder="Option A&#10;Option B&#10;Option C&#10;Option D">${escapeHtml((editingQuestion?.options || []).join('\n'))}</textarea>
                        </div>
                        ${
                          isMultiSelect
                            ? `<div class="field">
                                <label class="field-label" for="q-multi-idx">Correct 0-based indices (comma-separated)</label>
                                <input class="input" id="q-multi-idx" name="correctIndicesCsv" required value="${escapeHtml((editingQuestion?.correctIndices || []).join(', '))}" placeholder="e.g. 0, 2" />
                              </div>`
                            : `<div style="font-size:12px; color:var(--color-text-muted);">Order listed above is stored as the target sequence.</div>`
                        }
                      `
            }

            <div class="field">
              <label class="field-label" for="q-explanation">Post-submission explanation / grading note</label>
              <textarea class="textarea" id="q-explanation" name="explanation" style="min-height:64px;" required placeholder="Shown to learners only after they submit…">${escapeHtml(editingQuestion?.explanation || '')}</textarea>
            </div>
            <button type="submit" class="btn btn-primary btn-sm" ${selectedQuizId ? '' : 'disabled'}>${editingQuestion ? 'Save Question Changes' : 'Add Question to Bank'}</button>
          </form>
        </div>

        ${
          activeQuiz
            ? `<div class="card">
                <h2 style="font-size:1.05rem; margin-bottom:10px;">Edit Selected Assessment Settings</h2>
                <form id="admin-edit-quiz-form" class="form-stack">
                  <div class="field">
                    <label class="field-label" for="eq-title">Assessment Title</label>
                    <input class="input" id="eq-title" name="title" required value="${escapeHtml(activeQuiz.title)}" />
                  </div>
                  <div class="lab-grid-2">
                    <div class="field">
                      <label class="field-label" for="eq-type">Type</label>
                      <select class="select" id="eq-type" name="quizType">
                        ${ASSESSMENT_TYPES.map((t) => `<option value="${t.key}" ${t.key === activeQuiz.quizType ? 'selected' : ''}>${escapeHtml(t.label)}</option>`).join('')}
                      </select>
                    </div>
                    <div class="field">
                      <label class="field-label" for="eq-status">Publication Status</label>
                      <select class="select" id="eq-status" name="publicationStatus">
                        <option value="published" ${(activeQuiz.publicationStatus || 'published') === 'published' ? 'selected' : ''}>Published</option>
                        <option value="draft" ${activeQuiz.publicationStatus === 'draft' ? 'selected' : ''}>Draft</option>
                      </select>
                    </div>
                  </div>
                  <div class="lab-grid-2">
                    <div class="field">
                      <label class="field-label" for="eq-qcount">Questions Presented per Attempt</label>
                      <input class="input" id="eq-qcount" name="questionCount" type="number" min="1" max="100" value="${Number(activeQuiz.questionCount || readiness.configuredCount || 20)}" />
                    </div>
                    <div class="field">
                      <label class="field-label" for="eq-attempts">Max Attempts (policy maximum 3)</label>
                      <input class="input" id="eq-attempts" name="maxAttempts" type="number" min="1" max="3" value="${activeQuiz.maxAttempts ?? 3}" />
                    </div>
                  </div>
                  <div class="field">
                    <label style="display:flex; align-items:center; gap:8px; font-size:13px; cursor:pointer; margin-bottom:4px;">
                      <input type="checkbox" id="eq-has-pass" name="hasPassThreshold" ${activeQuiz.passPercent != null ? 'checked' : ''} />
                      <span>Enforce explicit Pass % threshold (uncheck for no pass/fail cutoff)</span>
                    </label>
                    <input class="input" id="eq-pass" name="passPercent" type="number" min="1" max="100" value="${activeQuiz.passPercent ?? 70}" ${activeQuiz.passPercent == null ? 'disabled' : ''} />
                  </div>
                  ${
                    activeCourseDetail
                      ? `<div class="field">
                          <label class="field-label" for="eq-lesson">Linked Lesson (for Lesson Assessments)</label>
                          <select class="select" id="eq-lesson" name="lessonId">
                            <option value="">Course-wide / Phase-level (no single lesson)</option>
                            ${(activeCourseDetail.phases || [])
                              .flatMap((ph) =>
                                (ph.lessons || []).map(
                                  (les) => `<option value="${escapeHtml(les.id)}" ${les.id === activeQuiz.lessonId ? 'selected' : ''} data-phase-id="${escapeHtml(ph.id)}">Phase ${ph.position}: ${escapeHtml(les.title)}</option>`
                                )
                              )
                              .join('')}
                          </select>
                        </div>`
                      : ''
                  }
                  <button type="submit" class="btn btn-secondary btn-sm">Save Assessment Settings</button>
                </form>
              </div>`
            : ''
        }

        <div class="card">
          <h2 style="font-size:1.05rem; margin-bottom:10px;">Create New Assessment</h2>
          <form id="admin-create-quiz-form" class="form-stack">
            <div class="field">
              <label class="field-label" for="nq-skill">Parent Skill</label>
              <select class="select" id="nq-skill" name="skillId">
                ${
                  skills.length > 0
                    ? skills.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.title)}</option>`).join('')
                    : '<option value="">No active skills yet — create a skill in Courses &amp; Lessons first</option>'
                }
              </select>
            </div>
            <div class="field">
              <label class="field-label" for="nq-course">Linked Course</label>
              <select class="select" id="nq-course" name="courseId">
                <option value="">Skill-wide assessment</option>
                ${courses.map((c) => `<option value="${escapeHtml(c.id)}" ${c.id === createCourseId ? 'selected' : ''}>${escapeHtml(c.title)}</option>`).join('')}
              </select>
            </div>
            ${
              createCourseDetail
                ? `<div class="lab-grid-2">
                    <div class="field">
                      <label class="field-label" for="nq-phase">Phase (optional)</label>
                      <select class="select" id="nq-phase" name="phaseId">
                        <option value="">Course-wide (Final Exam)</option>
                        ${(createCourseDetail.phases || [])
                          .map((p) => `<option value="${escapeHtml(p.id)}" ${p.id === createPhaseId ? 'selected' : ''}>Phase ${p.position}: ${escapeHtml(p.title)}</option>`)
                          .join('')}
                      </select>
                    </div>
                    <div class="field">
                      <label class="field-label" for="nq-lesson">Lesson (optional)</label>
                      <select class="select" id="nq-lesson" name="lessonId">
                        <option value="">None</option>
                        ${(createCourseDetail.phases || [])
                          .filter((p) => !createPhaseId || p.id === createPhaseId)
                          .flatMap((p) =>
                            (p.lessons || []).map(
                              (l) => `<option value="${escapeHtml(l.id)}">P${p.position}: ${escapeHtml(l.title)}</option>`
                            )
                          )
                          .join('')}
                      </select>
                    </div>
                  </div>`
                : ''
            }
            <div class="lab-grid-2">
              <div class="field">
                <label class="field-label" for="nq-type">Type</label>
                <select class="select" id="nq-type" name="quizType">
                  ${ASSESSMENT_TYPES.map((t) => `<option value="${t.key}">${escapeHtml(t.label)}</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label class="field-label" for="nq-qcount">Question Count</label>
                <input class="input" id="nq-qcount" name="questionCount" type="number" min="1" max="100" value="25" />
              </div>
            </div>
            <div class="field">
              <label class="field-label" for="nq-title">Assessment title</label>
              <input class="input" id="nq-title" name="title" required placeholder="e.g. Lesson Assessment or Final Course Assessment" />
            </div>
            <div class="lab-grid-2">
              <div class="field">
                <label class="field-label" for="nq-pass">Pass % (leave blank for none)</label>
                <input class="input" id="nq-pass" name="passPercent" type="number" min="1" max="100" value="70" />
              </div>
              <div class="field">
                <label class="field-label" for="nq-attempts">Max attempts (policy maximum 3)</label>
                <input class="input" id="nq-attempts" name="maxAttempts" type="number" min="1" max="3" value="3" />
              </div>
            </div>
            <button type="submit" class="btn btn-secondary btn-sm" ${skills.length === 0 ? 'disabled' : ''}>Create Draft Assessment</button>
          </form>
        </div>
      </aside>
    </div>
  `;

  return {
    html: renderAdminLayout({ currentPath, innerHtml }),
    /** @param {HTMLElement} root */
    bind(root) {
      root.querySelector('#toggle-archived-quizzes')?.addEventListener('change', (e) => {
        showArchivedLegacy = /** @type {HTMLInputElement} */ (e.target).checked;
        selectedQuizId = null;
        editingQuestionId = null;
        previewOpen = false;
        createCourseId = '';
        createPhaseId = '';
        rerender({ silent: true });
      });

      root.querySelector('#admin-quiz-select')?.addEventListener('change', (e) => {
        selectedQuizId = /** @type {HTMLSelectElement} */ (e.target).value;
        editingQuestionId = null;
        previewOpen = false;
        rerender({ silent: true });
      });

      root.querySelector('#toggle-assessment-preview-btn')?.addEventListener('click', () => {
        previewOpen = !previewOpen;
        rerender({ silent: true });
      });

      root.querySelector('#reshuffle-preview-btn')?.addEventListener('click', () => {
        rerender({ silent: true });
      });

      root.querySelector('#q-type')?.addEventListener('change', (e) => {
        selectedQuestionType = /** @type {HTMLSelectElement} */ (e.target).value;
        rerender({ silent: true });
      });

      root.querySelector('#cancel-edit-q-btn')?.addEventListener('click', () => {
        editingQuestionId = null;
        draftChoiceOptions = [{ text: '' }, { text: '' }, { text: '' }, { text: '' }];
        draftCorrectIndex = 0;
        rerender({ silent: true });
      });

      root.querySelectorAll('[data-edit-q]').forEach((node) => {
        const btn = /** @type {HTMLButtonElement} */ (node);
        btn.addEventListener('click', () => {
          const qId = btn.dataset.editQ || '';
          const q = questions.find((item) => item.id === qId);
          if (!q) return;
          editingQuestionId = q.id;
          selectedQuestionType = q.questionType || 'multiple_choice';
          draftChoiceOptions =
            Array.isArray(q.options) && q.options.length >= 2
              ? q.options.map((text) => ({ text }))
              : [{ text: '' }, { text: '' }, { text: '' }, { text: '' }];
          draftCorrectIndex = Number(q.correctIndex ?? 0);
          rerender({ silent: true });
        });
      });

      root.querySelectorAll('[data-toggle-q-status]').forEach((node) => {
        const btn = /** @type {HTMLButtonElement} */ (node);
        btn.addEventListener('click', async () => {
          const qId = btn.dataset.toggleQStatus || '';
          const nextStatus = btn.dataset.nextStatus || 'published';
          const q = questions.find((item) => item.id === qId);
          if (!q || !selectedQuizId) return;
          try {
            await adminUpsertQuestion(
              {
                id: q.id,
                quizId: selectedQuizId,
                position: q.position,
                questionType: q.questionType,
                difficulty: q.difficulty,
                marks: q.marks,
                prompt: q.prompt,
                contextText: q.contextText,
                options: q.options,
                correctIndex: q.correctIndex ?? 0,
                correctIndices: q.correctIndices,
                acceptedAnswers: q.acceptedAnswers,
                correctOrder: q.correctOrder,
                explanation: q.explanation,
                publicationStatus: nextStatus,
              },
              supabaseClient
            );
            showToast(`Question marked ${nextStatus}.`, 'success');
            rerender({ silent: true });
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Unable to update question status.', 'error');
          }
        });
      });

      // Visual choice option bindings
      root.querySelectorAll('[data-choice-opt]').forEach((node) => {
        const inp = /** @type {HTMLInputElement} */ (node);
        inp.addEventListener('input', () => {
          const idx = Number(inp.dataset.choiceOpt);
          if (draftChoiceOptions[idx]) draftChoiceOptions[idx].text = inp.value;
        });
      });
      root.querySelectorAll('[data-choice-radio]').forEach((node) => {
        const radio = /** @type {HTMLInputElement} */ (node);
        radio.addEventListener('change', () => {
          draftCorrectIndex = Number(radio.dataset.choiceRadio || 0);
        });
      });
      root.querySelector('#add-choice-opt-btn')?.addEventListener('click', () => {
        if (draftChoiceOptions.length < 6) {
          draftChoiceOptions.push({ text: '' });
          rerender({ silent: true });
        }
      });
      root.querySelectorAll('[data-del-choice-opt]').forEach((node) => {
        const btn = /** @type {HTMLButtonElement} */ (node);
        btn.addEventListener('click', () => {
          const idx = Number(btn.dataset.delChoiceOpt);
          if (draftChoiceOptions.length > 2) {
            draftChoiceOptions.splice(idx, 1);
            if (draftCorrectIndex >= draftChoiceOptions.length) {
              draftCorrectIndex = Math.max(0, draftChoiceOptions.length - 1);
            }
            rerender({ silent: true });
          }
        });
      });

      root.querySelectorAll('[data-del-q]').forEach((node) => {
        const btn = /** @type {HTMLButtonElement} */ (node);
        btn.addEventListener('click', async () => {
          if (btn.disabled || !selectedQuizId) return;
          btn.disabled = true;
          try {
            await adminDeleteQuestion(selectedQuizId, btn.dataset.delQ || '', supabaseClient);
            if (editingQuestionId === btn.dataset.delQ) editingQuestionId = null;
            showToast('Question removed.', 'success');
            rerender({ silent: true });
          } catch (err) {
            btn.disabled = false;
            showToast(err instanceof Error ? err.message : 'Unable to remove question.', 'error');
          }
        });
      });

      root.querySelector('#admin-question-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!selectedQuizId) {
          showToast('Create or select an assessment before adding questions.', 'error');
          return;
        }
        const fd = new FormData(/** @type {HTMLFormElement} */ (e.currentTarget));
        const qType = String(fd.get('questionType'));
        const pubStatus = String(fd.get('publicationStatus') || 'published');

        /** @type {string[]} */
        let options;
        let resolvedCorrectIndex = Number(fd.get('correctIndex') || 0);
        if (qType === 'true_false') {
          options = ['True', 'False'];
        } else if (isSingleChoiceVisual) {
          options = draftChoiceOptions.map((o) => o.text.trim()).filter(Boolean);
          if (options.length < 2) {
            showToast('Provide at least 2 answer options.', 'error');
            return;
          }
          resolvedCorrectIndex = Math.max(0, Math.min(options.length - 1, draftCorrectIndex));
        } else {
          options = String(fd.get('optionsLines') || '')
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean);
        }

        const acceptedAnswers = String(fd.get('acceptedAnswersCsv') || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

        const correctIndices = String(fd.get('correctIndicesCsv') || '')
          .split(',')
          .map((s) => Number(s.trim()))
          .filter((n) => !Number.isNaN(n));

        const correctOrder = qType === 'ordering' ? options.map((_, i) => i) : null;

        try {
          await adminUpsertQuestion(
            {
              id: editingQuestionId || undefined,
              quizId: selectedQuizId,
              position: editingQuestion?.position,
              questionType: qType,
              marks: Number(fd.get('marks') || 1),
              difficulty: String(fd.get('difficulty') || 'medium'),
              prompt: String(fd.get('prompt')),
              contextText: String(fd.get('contextText') || ''),
              options,
              correctIndex: resolvedCorrectIndex,
              correctIndices: correctIndices.length ? correctIndices : null,
              acceptedAnswers: acceptedAnswers.length ? acceptedAnswers : null,
              correctOrder,
              explanation: String(fd.get('explanation')),
              publicationStatus: pubStatus,
            },
            supabaseClient
          );
          showToast(editingQuestionId ? 'Question updated.' : 'Question saved to bank.', 'success');
          editingQuestionId = null;
          draftChoiceOptions = [{ text: '' }, { text: '' }, { text: '' }, { text: '' }];
          draftCorrectIndex = 0;
          rerender({ silent: true });
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Unable to save question.', 'error');
        }
      });

      const hasPassCheckbox = /** @type {HTMLInputElement | null} */ (root.querySelector('#eq-has-pass'));
      const passInput = /** @type {HTMLInputElement | null} */ (root.querySelector('#eq-pass'));
      hasPassCheckbox?.addEventListener('change', () => {
        if (passInput) passInput.disabled = !hasPassCheckbox.checked;
      });

      root.querySelector('#admin-edit-quiz-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!activeQuiz) return;
        const fd = new FormData(/** @type {HTMLFormElement} */ (e.currentTarget));
        const hasPass = Boolean(hasPassCheckbox?.checked);
        const lessonSelect = /** @type {HTMLSelectElement | null} */ (root.querySelector('#eq-lesson'));
        const selectedLessonId = lessonSelect ? lessonSelect.value || null : activeQuiz.lessonId || null;
        const selectedOption = lessonSelect?.selectedOptions?.[0];
        const derivedPhaseId = selectedOption?.dataset?.phaseId || (selectedLessonId ? activeQuiz.phaseId : null);

        try {
          await adminUpsertAssessment(
            {
              id: activeQuiz.id,
              skillId: activeQuiz.skillId,
              courseId: activeQuiz.courseId || null,
              phaseId: String(fd.get('quizType')) === 'course_exam' ? null : derivedPhaseId,
              lessonId: String(fd.get('quizType')) === 'course_exam' ? null : selectedLessonId,
              quizType: String(fd.get('quizType')),
              title: String(fd.get('title')),
              description: activeQuiz.description || '',
              questionCount: fd.get('questionCount') ? Number(fd.get('questionCount')) : null,
              secondsPerQuestion: activeQuiz.secondsPerQuestion || 20,
              passPercent: hasPass ? Number(fd.get('passPercent') || 70) : null,
              maxAttempts: fd.get('maxAttempts') ? Number(fd.get('maxAttempts')) : 3,
              publicationStatus: String(fd.get('publicationStatus') || 'published'),
              shuffleQuestions: true,
            },
            supabaseClient
          );
          showToast('Assessment settings updated.', 'success');
          rerender({ silent: true });
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Unable to update assessment.', 'error');
        }
      });

      root.querySelector('#nq-course')?.addEventListener('change', (e) => {
        createCourseId = /** @type {HTMLSelectElement} */ (e.target).value;
        createPhaseId = '';
        rerender({ silent: true });
      });
      root.querySelector('#nq-phase')?.addEventListener('change', (e) => {
        createPhaseId = /** @type {HTMLSelectElement} */ (e.target).value;
        rerender({ silent: true });
      });
      root.querySelector('#nq-type')?.addEventListener('change', (e) => {
        const val = /** @type {HTMLSelectElement} */ (e.target).value;
        const qcInp = /** @type {HTMLInputElement | null} */ (root.querySelector('#nq-qcount'));
        if (qcInp) {
          qcInp.value = val === 'course_exam' ? '50' : val === 'knowledge_check' ? '25' : '20';
        }
      });

      root.querySelector('#admin-create-quiz-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(/** @type {HTMLFormElement} */ (e.currentTarget));
        const qType = String(fd.get('quizType'));
        const passRaw = String(fd.get('passPercent') || '').trim();
        const created = await adminUpsertAssessment(
          {
            skillId: String(fd.get('skillId')),
            courseId: String(fd.get('courseId') || '') || null,
            phaseId: qType === 'course_exam' ? null : String(fd.get('phaseId') || '') || null,
            lessonId: qType === 'course_exam' ? null : String(fd.get('lessonId') || '') || null,
            quizType: qType,
            title: String(fd.get('title')),
            description: qType === 'course_exam' ? 'Comprehensive Final Course Assessment.' : 'Administrator-authored assessment.',
            passPercent: passRaw ? Number(passRaw) : null,
            questionCount: fd.get('questionCount') ? Number(fd.get('questionCount')) : 20,
            secondsPerQuestion: 20,
            publicationStatus: 'draft',
            maxAttempts: fd.get('maxAttempts') ? Number(fd.get('maxAttempts')) : 3,
            shuffleQuestions: true,
          },
          supabaseClient
        ).catch((err) => {
          showToast(err instanceof Error ? err.message : 'Unable to create assessment.', 'error');
          return null;
        });
        if (created?.id) {
          selectedQuizId = created.id;
          showToast('Draft assessment created! Add published questions before publishing.', 'success');
          rerender({ silent: true });
        }
      });
    },
  };
}
