/**
 * UI component: LessonReader.js. Exports: renderLessonReaderHtml, bindLessonReader.
 * Full documentation: docs/codebase/02-COMPONENTS.md
 */
import { escapeHtml, safeHref } from '../lib/formatters.js';
import {
  renderEditorialLectureHtml,
  renderEditorialPracticalHtml,
  renderInlineProseHtml,
  splitLessonSections,
} from '../lib/richTextLesson.js';
import { renderVideoPlayerHtml } from '../lib/videoProvider.js';
import { computeAssessmentDurationSeconds, formatTimerSeconds } from '../lib/assessmentEngine.js';
import { renderStatusBadge } from './Common.js';

/**
 * Renders the unified 8-section editorial Lesson Reader used by both the
 * learner lesson page and the administrator live/modal lesson preview.
 *
 * Structure:
 *  1. Lesson title and course/phase context
 *  2. Short lesson introduction
 *  3. Learning objectives
 *  4. Main instructional lecture (greatest visual emphasis)
 *  5. Practical application or worked example
 *  6. Lesson summary (+ optional supplementary video walkthroughs)
 *  7. Knowledge assessment (DB quiz or interactive inline checks)
 *  8. Completion status (+ optional study notes) and next/prev navigation
 *
 * @param {{
 *   lesson: Partial<import('../types/kord.d.ts').Lesson>;
 *   courseTitle?: string;
 *   phasePosition?: number;
 *   phaseTitle?: string;
 *   lessonNumber?: number;
 *   totalLessonsInPhase?: number;
 *   completed?: boolean;
 *   notes?: string;
 *   lessonQuiz?: import('../types/kord.d.ts').Quiz | null;
 *   quizAttempts?: import('../types/kord.d.ts').QuizAttempt[];
 *   latestQuizResult?: import('../types/kord.d.ts').QuizAttempt | null;
 *   orderState?: Record<string, number[]>;
 *   prevLesson?: { url: string; label: string } | null;
 *   nextLesson?: { url: string; label: string } | null;
 *   phaseUrl?: string;
 *   courseUrl?: string;
 *   previewMode?: boolean;
 * }} opts
 * @returns {string}
 */
export function renderLessonReaderHtml({
  lesson,
  courseTitle = '',
  phasePosition = 1,
  phaseTitle = '',
  lessonNumber = 1,
  totalLessonsInPhase = 1,
  completed = false,
  notes = '',
  lessonQuiz = null,
  quizAttempts = [],
  latestQuizResult = null,
  prevLesson = null,
  nextLesson = null,
  phaseUrl = '#',
  courseUrl = '#',
  previewMode = false,
}) {
  const {
    lectureBlocks,
    practicalBlocks,
    supplementaryVideos,
    supplementaryResources,
  } = splitLessonSections(lesson);

  const wordCount = String(notes || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  const quizQuestions = lessonQuiz?.questions || [];
  const hasDbQuiz = Boolean(
    lessonQuiz &&
      lessonQuiz.publicationStatus !== 'draft' &&
      lessonQuiz.publicationStatus !== 'archived' &&
      (quizQuestions.length > 0 || Number(lessonQuiz.questionCount || 0) > 0)
  );
  const attemptsLeft =
    lessonQuiz?.maxAttempts !== null && lessonQuiz?.maxAttempts !== undefined
      ? Math.max(0, Number(lessonQuiz.maxAttempts) - quizAttempts.length)
      : null;
  const bestPassedAttempt = quizAttempts.find((a) => a.passed && a.reviewStatus !== 'pending_review');

  return `
    <article class="lesson-reader pop-in">
      <!-- 1. Lesson title and course/phase context -->
      <header class="lesson-reader-header">
        <div class="meta-line lesson-reader-context">
          ${courseTitle ? `<span>${escapeHtml(courseTitle)}</span><span class="meta-sep" aria-hidden="true">·</span>` : ''}
          <span>Phase ${phasePosition}${phaseTitle ? `: ${escapeHtml(phaseTitle)}` : ''}</span>
          ${totalLessonsInPhase > 0 ? `<span class="meta-sep" aria-hidden="true">·</span><span>Lesson ${lessonNumber} of ${totalLessonsInPhase}</span>` : ''}
          <span class="meta-sep" aria-hidden="true">·</span>
          <span class="mono-num">${Number(lesson.estMinutes || 25)} min</span>
          <span class="meta-sep" aria-hidden="true">·</span>
          <span>${lesson.isRequired === false ? 'Optional' : 'Required'}</span>
          ${previewMode && lesson.publicationStatus === 'draft' ? `<span class="meta-sep" aria-hidden="true">·</span>${renderStatusBadge('draft')}` : ''}
        </div>
        <h1 class="lesson-reader-title">${escapeHtml(lesson.title || 'Untitled Lesson')}</h1>
      </header>

      <!-- 2. Short lesson introduction -->
      ${
        lesson.introduction
          ? `<section class="lesson-reader-section lesson-reader-intro" aria-label="Lesson introduction">
              <p class="lesson-lead">${renderInlineProseHtml(lesson.introduction)}</p>
            </section>`
          : ''
      }

      <!-- 3. Learning objectives -->
      ${
        lesson.objectives?.length
          ? `<section class="lesson-reader-section lesson-reader-objectives" aria-label="Learning objectives">
              <h2 class="lesson-section-heading">Learning objectives</h2>
              <ul class="lesson-objectives-list">
                ${lesson.objectives.map((o) => `<li>${renderInlineProseHtml(o)}</li>`).join('')}
              </ul>
            </section>`
          : ''
      }

      <!-- 4. Main instructional lecture (Greatest visual emphasis) -->
      <section class="lesson-reader-section lesson-reader-lecture" aria-label="Main instructional lecture">
        <div class="lesson-prose">
          ${
            lectureBlocks.length > 0
              ? renderEditorialLectureHtml(lectureBlocks)
              : '<p class="lesson-prose-p" style="color:var(--color-text-muted);">No lecture content authored yet.</p>'
          }
        </div>
      </section>

      <!-- 5. Practical application or worked example -->
      ${
        practicalBlocks.length > 0
          ? `<section class="lesson-reader-section lesson-reader-practical" aria-label="Practical application">
              <h2 class="lesson-section-heading">Practical application</h2>
              <div class="lesson-practical-surface">
                ${renderEditorialPracticalHtml(practicalBlocks)}
              </div>
            </section>`
          : ''
      }

      <!-- 6. Lesson summary (+ optional supplementary walkthroughs) -->
      ${
        lesson.summary || lesson.takeaways?.length || supplementaryVideos.length > 0 || supplementaryResources.length > 0
          ? `<section class="lesson-reader-section lesson-reader-summary" aria-label="Lesson summary">
              ${
                lesson.summary || lesson.takeaways?.length
                  ? `<h2 class="lesson-section-heading">Lesson summary</h2>
                     ${lesson.summary ? `<p class="lesson-prose-p">${renderInlineProseHtml(lesson.summary)}</p>` : ''}
                     ${
                       lesson.takeaways?.length
                         ? `<ul class="lesson-prose-bullets" style="margin-top:8px;">
                             ${lesson.takeaways.map((t) => `<li>${renderInlineProseHtml(t)}</li>`).join('')}
                           </ul>`
                         : ''
                     }`
                  : ''
              }

              ${
                supplementaryVideos.length > 0
                  ? `<details class="lesson-optional-details" ${previewMode ? 'open' : ''}>
                      <summary>Optional video walkthrough${supplementaryVideos.length > 1 ? `s (${supplementaryVideos.length})` : ''} — supplementary</summary>
                      <div class="lesson-optional-body">
                        ${supplementaryVideos.map((v, idx) => renderVideoPlayerHtml(v, idx)).join('')}
                      </div>
                    </details>`
                  : ''
              }

              ${
                supplementaryResources.length > 0
                  ? `<details class="lesson-optional-details">
                      <summary>Optional supplementary references (${supplementaryResources.length})</summary>
                      <ul class="lesson-prose-bullets" style="margin-top:10px;">
                        ${supplementaryResources
                          .map(
                            (fr) => `<li>
                              ${
                                safeHref(fr.url)
                                  ? `<a href="${escapeHtml(safeHref(fr.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(fr.title || fr.url)}</a>`
                                  : `<span>${escapeHtml(fr.title || 'Reference')}</span>`
                              }
                              ${fr.source ? ` <span style="color:var(--color-text-muted);">(${escapeHtml(fr.source)})</span>` : ''}
                            </li>`
                          )
                          .join('')}
                      </ul>
                    </details>`
                  : ''
              }
            </section>`
          : ''
      }

      <!-- 7. Dedicated Lesson Assessment CTA -->
      ${
        hasDbQuiz
          ? `<section class="lesson-reader-section lesson-reader-assessment" aria-label="Lesson assessment">
              <div class="lesson-assessment-head">
                <div>
                  <h2 class="lesson-section-heading" style="margin-bottom:2px;">Lesson assessment</h2>
                  <div class="meta-line">
                    <span>${escapeHtml(lessonQuiz?.title || 'Lesson Assessment')}</span>
                    <span class="meta-sep" aria-hidden="true">·</span>
                    <span class="mono-num">${Number(lessonQuiz?.questionCount ?? quizQuestions.length)} questions</span>
                    <span class="meta-sep" aria-hidden="true">·</span>
                    <span class="mono-num">${formatTimerSeconds(computeAssessmentDurationSeconds(Number(lessonQuiz?.questionCount ?? quizQuestions.length), lessonQuiz?.secondsPerQuestion || 20))} timer</span>
                    ${lessonQuiz?.passPercent != null ? `<span class="meta-sep" aria-hidden="true">·</span><span class="mono-num">Pass: ${lessonQuiz.passPercent}%</span>` : ''}
                    ${attemptsLeft !== null ? `<span class="meta-sep" aria-hidden="true">·</span><span class="mono-num">${attemptsLeft} attempts left</span>` : ''}
                  </div>
                </div>
                ${
                  bestPassedAttempt
                    ? renderStatusBadge('passed')
                    : latestQuizResult
                      ? renderStatusBadge(
                          latestQuizResult.reviewStatus === 'pending_review'
                            ? 'pending_review'
                            : latestQuizResult.passed === true
                              ? 'passed'
                              : latestQuizResult.passed === false
                                ? 'failed'
                                : 'completed'
                        )
                      : ''
                }
              </div>

              ${
                hasDbQuiz && latestQuizResult
                  ? `<div class="lesson-assessment-result" aria-live="polite" style="margin-top:10px;">
                      <div class="mono-num" style="font-weight:700; color:var(--color-navy);">
                        Latest score: ${latestQuizResult.score}/${latestQuizResult.total} (${latestQuizResult.percentage}%)
                      </div>
                    </div>`
                  : ''
              }

              <div style="margin-top:12px;">
                ${
                  previewMode
                    ? `<div class="lesson-assessment-hint">Assessments are taken on the dedicated assessment page.</div>`
                    : `<a href="${escapeHtml(`${courseUrl}/assessments/${lessonQuiz?.id}`)}" data-link class="btn ${bestPassedAttempt ? 'btn-secondary' : 'btn-primary'} btn-sm">
                        ${bestPassedAttempt ? 'Review or retake Lesson Assessment →' : 'Begin Lesson Assessment →'}
                      </a>`
                }
              </div>
            </section>`
          : ''
      }

      <!-- 8. Completion status and navigation to the next lesson -->
      <footer class="lesson-reader-section lesson-reader-footer" aria-label="Lesson completion and navigation">
        <div class="lesson-completion-bar">
          <div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <strong style="color:var(--color-navy); font-size:0.95rem;">Completion status</strong>
              ${renderStatusBadge(completed ? 'completed' : 'not_started')}
            </div>
            ${
              lesson.completionCriteria
                ? `<p style="font-size:13.5px; color:var(--color-text-secondary); margin:4px 0 0;">${escapeHtml(lesson.completionCriteria)}</p>`
                : ''
            }
          </div>
          ${
            previewMode
              ? ''
              : `<button type="button" class="btn ${completed ? 'btn-secondary' : 'btn-primary'}" id="toggle-lesson-complete">
                  ${completed ? 'Mark lesson incomplete' : 'Mark lesson complete'}
                </button>`
          }
        </div>

        ${
          previewMode
            ? ''
            : `<details class="lesson-optional-details" style="margin-top:14px;">
                <summary>Study notes (${wordCount} words · saved automatically)</summary>
                <div style="margin-top:10px;">
                  <div style="display:flex; justify-content:flex-end; margin-bottom:6px;">
                    <span id="notes-save-status" style="font-size:12px; color:var(--color-text-muted);">
                      ${wordCount} words · ${notes ? 'Saved' : 'Ready'}
                    </span>
                  </div>
                  <textarea class="textarea" id="lesson-notes" style="min-height:90px;" placeholder="Summarize key concepts or capture your action steps from this lesson…">${escapeHtml(notes || '')}</textarea>
                </div>
              </details>`
        }

        ${
          previewMode
            ? ''
            : `<nav class="lesson-nav-footer" aria-label="Lesson sequence navigation">
                <div>
                  ${
                    prevLesson
                      ? `<a href="${escapeHtml(prevLesson.url)}" data-link class="btn btn-secondary btn-sm">${escapeHtml(prevLesson.label)}</a>`
                      : `<a href="${escapeHtml(phaseUrl)}" data-link class="btn btn-secondary btn-sm">← Phase overview</a>`
                  }
                </div>
                <div>
                  ${
                    nextLesson
                      ? `<a href="${escapeHtml(nextLesson.url)}" data-link class="btn btn-navy btn-sm">${escapeHtml(nextLesson.label)}</a>`
                      : `<a href="${escapeHtml(phaseUrl)}" data-link class="btn btn-navy btn-sm">Finish &amp; return to phase →</a>`
                  }
                </div>
                <div style="width:100%; display:flex; justify-content:center; gap:16px; padding-top:4px; font-size:13px;">
                  <a href="${escapeHtml(phaseUrl)}" data-link>Phase overview</a>
                  <a href="${escapeHtml(courseUrl)}" data-link>Course overview</a>
                </div>
              </nav>`
        }
      </footer>
    </article>
  `;
}

/**
 * Binds interactive controls rendered by `renderLessonReaderHtml`:
 * - Video fallback toggles
 * - Autosaved study notes
 * - Lesson completion toggle
 *
 * @param {HTMLElement} root
 * @param {{
 *   lessonQuiz?: import('../types/kord.d.ts').Quiz | null;
 *   orderState?: Record<string, number[]>;
 *   onSubmitQuiz?: (answersMap: Record<string, unknown>) => Promise<void>;
 *   onSaveNotes?: (value: string) => Promise<void>;
 *   onToggleComplete?: () => Promise<void>;
 *   onError?: (msg: string) => void;
 * }} handlers
 */
export function bindLessonReader(
  root,
  { onSaveNotes, onToggleComplete, onError } = {}
) {
  // Video playback help toggle
  root.querySelectorAll('[data-video-fallback-toggle]').forEach((node) => {
    const btn = /** @type {HTMLElement} */ (node);
    btn.addEventListener('click', () => {
      const helpEl = /** @type {HTMLElement | null} */ (
        root.querySelector(`#video-help-${btn.dataset.videoFallbackToggle}`)
      );
      if (helpEl) {
        helpEl.style.display = helpEl.style.display === 'none' ? 'block' : 'none';
      }
    });
  });

  // Study notes autosave
  const notesEl = /** @type {HTMLTextAreaElement | null} */ (root.querySelector('#lesson-notes'));
  const statusEl = /** @type {HTMLElement | null} */ (root.querySelector('#notes-save-status'));
  /** @type {number | undefined} */
  let saveTimer;
  if (notesEl && onSaveNotes) {
    notesEl.addEventListener('input', () => {
      const words = notesEl.value.trim().split(/\s+/).filter(Boolean).length;
      if (statusEl) statusEl.textContent = `${words} words · Saving…`;
      if (saveTimer !== undefined) window.clearTimeout(saveTimer);
      saveTimer = window.setTimeout(async () => {
        try {
          await onSaveNotes(notesEl.value);
          if (statusEl) statusEl.textContent = `${words} words · Saved`;
        } catch (err) {
          if (statusEl) statusEl.textContent = `${words} words · Save failed`;
          onError?.(err instanceof Error ? err.message : 'Unable to save notes.');
        }
      }, 300);
    });
  }

  // Completion toggle
  const completeBtn = /** @type {HTMLButtonElement | null} */ (root.querySelector('#toggle-lesson-complete'));
  if (completeBtn && onToggleComplete) {
    completeBtn.addEventListener('click', async () => {
      if (completeBtn.disabled) return;
      completeBtn.disabled = true;
      try {
        await onToggleComplete();
      } catch (err) {
        completeBtn.disabled = false;
        onError?.(err instanceof Error ? err.message : 'Unable to update lesson status.');
      }
    });
  }
}
