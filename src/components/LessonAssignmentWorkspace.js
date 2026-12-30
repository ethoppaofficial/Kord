/**
 * UI component: LessonAssignmentWorkspace.js. Exports: renderLessonAssignmentWorkspace, bindLessonAssignmentWorkspace.
 * Full documentation: docs/codebase/02-COMPONENTS.md
 */
import {
  saveLessonAssignmentDraft,
  uploadLessonAssignmentFile,
  removeLessonAssignmentDraftFile,
  submitLessonAssignment,
  getSignedLessonAssignmentFileUrl,
} from '../lib/repositories/lessonAssignmentRepository.js';
import { validateLessonAssignmentSubmission } from '../lib/validators.js';
import { escapeHtml, formatDateTime, formatFileSize, safeHref } from '../lib/formatters.js';
import { registerSessionCleanup } from '../lib/sessionLifecycle.js';
import { icon } from '../lib/icons.js';
import { renderStatusBadge } from './Common.js';
import { showToast } from './Toast.js';
import { attemptSummary, TURNAROUND_TEXT } from '../lib/reviewPolicy.js';
import { requestAttemptUnlock } from '../lib/repositories/attemptUnlockRepository.js';

/**
 * Per-assignment transient workspace UI state (draft text, links, confirm prompt, signed preview URLs).
 * Cleared on auth session changes.
 * @type {Map<string, {
 *   responseText?: string;
 *   externalLinks?: string[];
 *   explanation?: string;
 *   revisionOpen?: boolean;
 *   confirmSubmitOpen?: boolean;
 *   busy?: boolean;
 *   signedUrlByFileId?: Record<string, string>;
 *   errorMsg?: string;
 * }>}
 */
const workspaceStateByAssignment = new Map();

registerSessionCleanup(() => {
  workspaceStateByAssignment.clear();
});

/**
 * @param {string} assignmentId
 * @param {import('../types/kord.d.ts').LessonAssignmentSubmission | null} draft
 * @param {import('../types/kord.d.ts').LessonAssignmentSubmission | null} latestSubmission
 */
function getUiState(assignmentId, draft, latestSubmission) {
  let state = workspaceStateByAssignment.get(assignmentId);
  if (!state) {
    const seed = draft || (latestSubmission?.status === 'needs_revision' ? latestSubmission : null);
    state = {
      responseText: seed?.responseText || '',
      externalLinks: Array.isArray(seed?.externalLinks) ? seed.externalLinks.slice() : [],
      explanation: seed?.explanation || '',
      revisionOpen: Boolean(draft),
      confirmSubmitOpen: false,
      busy: false,
      signedUrlByFileId: {},
      errorMsg: '',
    };
    workspaceStateByAssignment.set(assignmentId, state);
  } else if (draft) {
    if (state.responseText === undefined) state.responseText = draft.responseText || '';
    if (state.externalLinks === undefined) {
      state.externalLinks = Array.isArray(draft.externalLinks) ? draft.externalLinks.slice() : [];
    }
    if (state.explanation === undefined) state.explanation = draft.explanation || '';
  }
  return state;
}

/**
 * @param {import('../types/kord.d.ts').LessonAssignment} assignment
 * @returns {string}
 */
function formatFileConstraintsHint(assignment) {
  const maxMb = Number((Number(assignment.maxFileSizeBytes || 26214400) / (1024 * 1024)).toFixed(1));
  const exts =
    Array.isArray(assignment.allowedExtensions) && assignment.allowedExtensions.length > 0
      ? assignment.allowedExtensions.map((e) => `.${String(e).replace(/^\./, '')}`).join(', ')
      : 'PDF, images, text/markdown, CSV, ZIP, DOCX, audio, video';
  return `Up to ${assignment.maxAttachments || 5} file(s), max ${maxMb} MB each · Allowed: ${exts}`;
}

/**
 * @param {import('../types/kord.d.ts').LessonAssignmentSubmission} sub
 * @param {import('../types/kord.d.ts').RubricCriterion[]} rubric
 * @param {Record<string, string>} signedUrlByFileId
 */
function renderRubricAndFeedback(sub, rubric, signedUrlByFileId = {}) {
  const effectiveRubric =
    Array.isArray(sub.assignmentSnapshot?.rubric) && sub.assignmentSnapshot.rubric.length > 0
      ? sub.assignmentSnapshot.rubric
      : rubric;

  return `
    <div class="la-review-box ${sub.status === 'approved' ? 'is-approved' : 'is-revision'}">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:8px;">
        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          ${renderStatusBadge(sub.status)}
          <span class="mono-num" style="font-size:12.5px; color:var(--color-text-muted);">
            Version ${sub.versionNumber}
            ${sub.reviewedAt ? ` · Reviewed ${formatDateTime(sub.reviewedAt)}` : ''}
          </span>
        </div>
        ${
          sub.scoreTotal !== null && sub.scoreTotal !== undefined
            ? `<strong class="mono-num" style="font-size:14px; color:var(--color-navy);">Score: ${sub.scoreTotal}/${sub.scoreMax || 20}</strong>`
            : ''
        }
      </div>

      ${
        sub.feedback
          ? `<div class="la-feedback-text">
              <strong style="display:block; font-size:12.5px; color:var(--color-navy); margin-bottom:4px;">Reviewer feedback</strong>
              <p style="margin:0; font-size:13.5px; color:var(--color-text-secondary); white-space:pre-line;">${escapeHtml(sub.feedback)}</p>
            </div>`
          : ''
      }

      ${
        effectiveRubric.length > 0 && sub.rubricScores && Object.keys(sub.rubricScores).length > 0
          ? `<div class="la-rubric-breakdown">
              ${effectiveRubric
                .map((crit) => {
                  const pts = sub.rubricScores?.[crit.id];
                  if (pts === undefined) return '';
                  return `
                    <div class="la-rubric-breakdown-row">
                      <span>${escapeHtml(crit.label)}</span>
                      <span class="mono-num"><strong>${pts}</strong> / ${crit.maxPoints}</span>
                    </div>
                  `;
                })
                .join('')}
            </div>`
          : ''
      }

      ${
        (sub.files || []).length > 0
          ? `<div style="margin-top:10px; display:flex; flex-direction:column; gap:6px;">
              <strong style="font-size:12px; color:var(--color-text-muted);">Submitted attachments (immutable)</strong>
              <div class="la-file-list">
                ${(sub.files || [])
                  .map((f) => {
                    const signedUrl = signedUrlByFileId[f.id] || '';
                    return `
                      <div class="la-file-chip">
                        <div style="min-width:0; flex:1;">
                          <div style="font-size:13px; font-weight:600; color:var(--color-navy); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(f.originalFilename)}</div>
                          <div class="mono-num" style="font-size:11.5px; color:var(--color-text-muted);">${formatFileSize(f.fileSizeBytes)}${f.detectedMimeType ? ` · ${escapeHtml(f.detectedMimeType)}` : ''}</div>
                        </div>
                        ${
                          signedUrl
                            ? `<a href="${escapeHtml(safeHref(signedUrl))}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">Download ${icon('externalLink', 13)}</a>`
                            : `<button type="button" class="btn btn-secondary btn-sm" data-la-sign-file="${escapeHtml(f.id)}" data-la-path="${escapeHtml(f.storagePath)}">Get link</button>`
                        }
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            </div>`
          : ''
      }
    </div>
  `;
}

/**
 * @param {import('../types/kord.d.ts').LessonAssignmentSubmission | null} latest
 * @param {{ remaining: number }} attempts
 */
function isNeedsRevisionExhausted(latest, attempts) {
  return latest?.status === 'needs_revision' && attempts.remaining === 0;
}

/**
 * Renders all published lesson assignments on a lesson page.
 * @param {{
 *   assignments?: import('../types/kord.d.ts').LessonAssignment[];
 *   submissions?: import('../types/kord.d.ts').LessonAssignmentSubmission[];
 *   enrollment?: import('../types/kord.d.ts').CourseEnrollment | null;
 *   attemptStatuses?: Record<string, { attemptsUsed?: number; allowance?: number; unlockPending?: boolean }>;
 * }} params
 * @returns {string}
 */
export function renderLessonAssignmentWorkspace({
  assignments = [],
  submissions = [],
  enrollment = null,
  attemptStatuses = {},
}) {
  const published = (assignments || [])
    .filter((a) => a.publicationStatus === 'published')
    .slice()
    .sort((a, b) => Number(a.position || 1) - Number(b.position || 1));

  if (published.length === 0) {
    return '';
  }

  return `
    <section class="la-workspace" aria-label="Lesson assignments" id="lesson-assignments-workspace">
      <div class="la-workspace-header">
        <div>
          <span class="lesson-kicker">Lesson Assignments (${published.length})</span>
          <h2 class="section-heading" style="margin:4px 0 0;">Required &amp; Practical Deliverables</h2>
        </div>
        <p style="font-size:13px; color:var(--color-text-muted); margin:0;">
          Submit your work for administrator review. Approved required assignments unlock the next lesson. ${TURNAROUND_TEXT} You have 3 attempts per assignment.
        </p>
      </div>

      <div style="display:flex; flex-direction:column; gap:18px;">
        ${published
          .map((assignment, idx) => {
            const subsForAssignment = (submissions || []).filter(
              (s) => s.assignmentId === assignment.id
            );
            const draft = subsForAssignment.find((s) => s.status === 'draft') || null;
            const versions = subsForAssignment
              .filter((s) => s.status !== 'draft')
              .sort((a, b) => Number(b.versionNumber) - Number(a.versionNumber));
            const latest = versions[0] || null;
            const ui = getUiState(assignment.id, draft, latest);

            const attemptStatus = attemptStatuses[assignment.id] || null;
            const attempts = attemptSummary(
              attemptStatus?.attemptsUsed ?? versions.length,
              attemptStatus?.allowance
            );
            const isExhausted = isNeedsRevisionExhausted(latest, attempts);
            const isAwaitingReview = latest?.status === 'submitted';
            const isApproved = latest?.status === 'approved';
            const isNeedsRevision = latest?.status === 'needs_revision';
            const canEdit =
              !isAwaitingReview &&
              !isApproved &&
              !isExhausted &&
              (!isNeedsRevision || Boolean(ui.revisionOpen) || Boolean(draft));
            const isGrandfathered =
              enrollment &&
              (enrollment.completionState === 'completed' ||
                enrollment.completionState === 'completed_verified') &&
              enrollment.completedAt &&
              assignment.createdAt &&
              new Date(enrollment.completedAt).getTime() < new Date(assignment.createdAt).getTime();

            const statusBadgeKey = isApproved
              ? 'approved'
              : isAwaitingReview
                ? 'submitted'
                : isNeedsRevision
                  ? 'needs_revision'
                  : draft
                    ? 'draft'
                    : 'not_started';

            const draftFiles = draft?.files || [];
            const links = ui.externalLinks || [];
            const textLen = (ui.responseText || '').length;
            const minLen = Number(assignment.minTextLength ?? 20);
            const maxLen = Number(assignment.maxTextLength ?? 20000);

            return `
              <article class="card la-assignment-card" data-la-card="${escapeHtml(assignment.id)}">
                <div class="la-assignment-top">
                  <div style="flex:1; min-width:220px;">
                    <div class="meta-line" style="margin-bottom:4px;">
                      <span class="mono-num">Assignment ${idx + 1}</span>
                      <span class="meta-sep" aria-hidden="true">·</span>
                      <span>${assignment.required !== false ? (isGrandfathered ? 'Required (Grandfathered)' : 'Required for progression') : 'Optional'}</span>
                      <span class="meta-sep" aria-hidden="true">·</span>
                      <span class="mono-num">Max score: ${assignment.maxScore}</span>
                      <span class="meta-sep" aria-hidden="true">·</span>
                      <span class="mono-num">${attempts.label}</span>
                      ${
                        assignment.dueAt
                          ? `<span class="meta-sep" aria-hidden="true">·</span><span>Due ${formatDateTime(assignment.dueAt)}</span>`
                          : ''
                      }
                    </div>
                    <h3 style="font-size:1.12rem; color:var(--color-navy); margin:0;">${escapeHtml(assignment.title)}</h3>
                  </div>
                  ${renderStatusBadge(statusBadgeKey)}
                </div>

                ${
                  assignment.instructions
                    ? `<div class="la-instructions-box">
                        <strong style="display:block; font-size:12.5px; color:var(--color-navy); margin-bottom:4px;">Instructions</strong>
                        <p style="margin:0; font-size:14px; color:var(--color-text-secondary); white-space:pre-line;">${escapeHtml(assignment.instructions)}</p>
                      </div>`
                    : ''
                }

                ${
                  (assignment.expectedDeliverables || []).length > 0
                    ? `<div>
                        <strong style="display:block; font-size:12.5px; color:var(--color-navy); margin-bottom:4px;">Expected deliverables</strong>
                        <ul style="margin:0; padding-left:18px; font-size:13.5px; color:var(--color-text-secondary); display:flex; flex-direction:column; gap:3px;">
                          ${assignment.expectedDeliverables.map((d) => `<li>${escapeHtml(d)}</li>`).join('')}
                        </ul>
                      </div>`
                    : ''
                }

                ${
                  assignment.learnerGuidance
                    ? `<div class="la-guidance-note">
                        <strong>Guidance:</strong> ${escapeHtml(assignment.learnerGuidance)}
                      </div>`
                    : ''
                }

                ${
                  (assignment.rubric || []).length > 0
                    ? `<details class="la-rubric-preview">
                        <summary style="cursor:pointer; font-size:13px; font-weight:600; color:var(--color-navy);">
                          Grading rubric (${assignment.rubric.length} criteria · ${assignment.maxScore} pts total)
                        </summary>
                        <div class="la-rubric-breakdown" style="margin-top:8px;">
                          ${assignment.rubric
                            .map(
                              (crit) => `
                            <div class="la-rubric-breakdown-row">
                              <div>
                                <div style="font-weight:600; color:var(--color-navy); font-size:13px;">${escapeHtml(crit.label)}</div>
                                ${crit.description ? `<div style="font-size:12px; color:var(--color-text-muted);">${escapeHtml(crit.description)}</div>` : ''}
                              </div>
                              <span class="mono-num" style="font-size:13px; color:var(--color-text-secondary);">${crit.maxPoints} pts</span>
                            </div>
                          `
                            )
                            .join('')}
                        </div>
                      </details>`
                    : ''
                }

                ${
                  isAwaitingReview && latest
                    ? `<div class="la-submitted-lock">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:8px;">
                          <strong style="color:var(--color-navy);">Version ${latest.versionNumber} submitted &amp; locked for grading</strong>
                          <span class="mono-num" style="font-size:12px; color:var(--color-text-muted);">Submitted ${formatDateTime(latest.submittedAt || latest.createdAt)}</span>
                        </div>
                        <p style="font-size:13.5px; color:var(--color-text-secondary); margin:0 0 10px;">
                          Your submission is awaiting administrator review. ${TURNAROUND_TEXT} Submitted deliverables cannot be edited while under review.
                        </p>
                        ${
                          latest.responseText
                            ? `<div class="la-readonly-text">${escapeHtml(latest.responseText)}</div>`
                            : ''
                        }
                        ${
                          (latest.externalLinks || []).length > 0
                            ? `<div style="margin-top:8px; display:flex; gap:8px; flex-wrap:wrap;">
                                ${latest.externalLinks
                                  .map((url) =>
                                    safeHref(url)
                                      ? `<a href="${escapeHtml(safeHref(url))}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">${escapeHtml(url)} ${icon('externalLink', 12)}</a>`
                                      : `<span class="btn btn-secondary btn-sm" aria-disabled="true">${escapeHtml(url)}</span>`
                                  )
                                  .join('')}
                              </div>`
                            : ''
                        }
                        ${
                          (latest.files || []).length > 0
                            ? `<div class="la-file-list" style="margin-top:10px;">
                                ${(latest.files || [])
                                  .map((f) => {
                                    const signedUrl = ui.signedUrlByFileId?.[f.id] || '';
                                    return `
                                      <div class="la-file-chip">
                                        <span style="font-size:13px; font-weight:600; color:var(--color-navy);">${escapeHtml(f.originalFilename)} (${formatFileSize(f.fileSizeBytes)})</span>
                                        ${
                                          signedUrl
                                            ? `<a href="${escapeHtml(safeHref(signedUrl))}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">Download ${icon('externalLink', 12)}</a>`
                                            : `<button type="button" class="btn btn-secondary btn-sm" data-la-sign-file="${escapeHtml(f.id)}" data-la-path="${escapeHtml(f.storagePath)}" data-la-aid="${escapeHtml(assignment.id)}">Get link</button>`
                                        }
                                      </div>
                                    `;
                                  })
                                  .join('')}
                              </div>`
                            : ''
                        }
                      </div>`
                    : ''
                }

                ${
                  isApproved && latest
                    ? renderRubricAndFeedback(latest, assignment.rubric || [], ui.signedUrlByFileId)
                    : ''
                }

                ${
                  isNeedsRevision && latest
                    ? `
                      ${renderRubricAndFeedback(latest, assignment.rubric || [], ui.signedUrlByFileId)}
                      ${
                        isExhausted
                          ? attemptStatus?.unlockPending
                            ? `<div class="la-guidance-note"><strong>Unlock requested.</strong> An administrator will review your note; if granted you will get one more attempt.</div>`
                            : `<div class="field">
                                <label class="field-label" for="la-unlock-note-${escapeHtml(assignment.id)}">All attempts used — request an administrator unlock</label>
                                <textarea class="textarea" id="la-unlock-note-${escapeHtml(assignment.id)}" data-la-unlock-note="${escapeHtml(assignment.id)}" style="min-height:70px;" placeholder="What will you change in your next attempt? (at least 20 characters)"></textarea>
                                <div style="margin-top:8px;"><button type="button" class="btn btn-primary btn-sm" data-la-request-unlock="${escapeHtml(assignment.id)}">Request unlock</button></div>
                              </div>`
                          : !canEdit
                            ? `<div style="display:flex; justify-content:flex-start;">
                                <button type="button" class="btn btn-primary btn-sm" data-la-start-revision="${escapeHtml(assignment.id)}">
                                  Start Revision (Version ${latest.versionNumber + 1})
                                </button>
                              </div>`
                            : ''
                      }
                    `
                    : ''
                }

                ${
                  canEdit
                    ? `
                      <form class="la-editor-form" data-la-form="${escapeHtml(assignment.id)}">
                        ${
                          isNeedsRevision && latest
                            ? `<div style="font-size:13px; font-weight:600; color:var(--color-blue);">
                                Preparing Version ${latest.versionNumber + 1} (previous submissions stay archived below)
                              </div>`
                            : ''
                        }

                        ${
                          assignment.allowText
                            ? `<div class="field">
                                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                                  <label class="field-label" for="la-text-${escapeHtml(assignment.id)}">Written deliverable</label>
                                  <span class="mono-num" data-la-char-count="${escapeHtml(assignment.id)}" style="font-size:12px; color:var(--color-text-muted);">
                                    ${textLen} / ${maxLen} chars (min ${minLen})
                                  </span>
                                </div>
                                <textarea
                                  class="textarea"
                                  id="la-text-${escapeHtml(assignment.id)}"
                                  data-la-text="${escapeHtml(assignment.id)}"
                                  style="min-height:130px;"
                                  placeholder="Write your detailed response addressing every deliverable…"
                                >${escapeHtml(ui.responseText || '')}</textarea>
                              </div>`
                            : ''
                        }

                        ${
                          assignment.allowLinks
                            ? `<div class="field">
                                <label class="field-label" for="la-link-input-${escapeHtml(assignment.id)}">External links (GitHub, Figma, Loom, Google Docs, deployed demo)</label>
                                ${
                                  links.length > 0
                                    ? `<div style="display:flex; flex-direction:column; gap:6px; margin-bottom:8px;">
                                        ${links
                                          .map(
                                            (url, lIdx) => `
                                          <div class="la-file-chip">
                                            ${
                                              safeHref(url)
                                                ? `<a href="${escapeHtml(safeHref(url))}" target="_blank" rel="noopener noreferrer" style="font-size:13px; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(url)}</a>`
                                                : `<span style="font-size:13px; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(url)}</span>`
                                            }
                                            <button type="button" class="btn btn-ghost btn-sm" data-la-rm-link="${escapeHtml(assignment.id)}" data-link-idx="${lIdx}">Remove</button>
                                          </div>
                                        `
                                          )
                                          .join('')}
                                      </div>`
                                    : ''
                                }
                                <div style="display:flex; gap:8px; flex-wrap:wrap;">
                                  <input
                                    class="input"
                                    type="url"
                                    id="la-link-input-${escapeHtml(assignment.id)}"
                                    data-la-link-input="${escapeHtml(assignment.id)}"
                                    placeholder="https://..."
                                    style="flex:1; min-width:220px;"
                                  />
                                  <button type="button" class="btn btn-secondary btn-sm" data-la-add-link="${escapeHtml(assignment.id)}">
                                    + Add link
                                  </button>
                                </div>
                              </div>`
                            : ''
                        }

                        ${
                          assignment.allowFiles
                            ? `<div class="field">
                                <label class="field-label" for="la-file-input-${escapeHtml(assignment.id)}">File attachments</label>
                                <div style="font-size:12px; color:var(--color-text-muted); margin-bottom:6px;">
                                  ${escapeHtml(formatFileConstraintsHint(assignment))}
                                </div>
                                ${
                                  draftFiles.length > 0
                                    ? `<div class="la-file-list" style="margin-bottom:8px;">
                                        ${draftFiles
                                          .map((f) => {
                                            const signedUrl = ui.signedUrlByFileId?.[f.id] || '';
                                            return `
                                              <div class="la-file-chip">
                                                <div style="min-width:0; flex:1;">
                                                  <div style="font-size:13px; font-weight:600; color:var(--color-navy); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(f.originalFilename)}</div>
                                                  <div class="mono-num" style="font-size:11.5px; color:var(--color-text-muted);">${formatFileSize(f.fileSizeBytes)}</div>
                                                </div>
                                                <div style="display:flex; gap:6px; align-items:center;">
                                                  ${
                                                    signedUrl
                                                      ? `<a href="${escapeHtml(safeHref(signedUrl))}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">Preview</a>`
                                                      : `<button type="button" class="btn btn-secondary btn-sm" data-la-sign-file="${escapeHtml(f.id)}" data-la-path="${escapeHtml(f.storagePath)}" data-la-aid="${escapeHtml(assignment.id)}">Preview</button>`
                                                  }
                                                  <button type="button" class="btn btn-danger btn-sm" data-la-rm-file="${escapeHtml(f.id)}" data-la-path="${escapeHtml(f.storagePath)}" data-la-aid="${escapeHtml(assignment.id)}">Remove</button>
                                                </div>
                                              </div>
                                            `;
                                          })
                                          .join('')}
                                      </div>`
                                    : ''
                                }
                                <input
                                  class="input"
                                  type="file"
                                  multiple
                                  id="la-file-input-${escapeHtml(assignment.id)}"
                                  data-la-file-input="${escapeHtml(assignment.id)}"
                                  ${draftFiles.length >= Number(assignment.maxAttachments || 5) ? 'disabled' : ''}
                                />
                              </div>`
                            : ''
                        }

                        ${
                          assignment.requireExplanation
                            ? `<div class="field">
                                <label class="field-label" for="la-expl-${escapeHtml(assignment.id)}">Submission explanation note (required, min 20 characters)</label>
                                <textarea
                                  class="textarea"
                                  id="la-expl-${escapeHtml(assignment.id)}"
                                  data-la-explanation="${escapeHtml(assignment.id)}"
                                  style="min-height:72px;"
                                  placeholder="Summarize what you completed and how your deliverable meets the rubric…"
                                >${escapeHtml(ui.explanation || '')}</textarea>
                              </div>`
                            : ''
                        }

                        ${
                          ui.errorMsg
                            ? `<div class="la-inline-error" role="alert">${escapeHtml(ui.errorMsg)}</div>`
                            : ''
                        }

                        ${
                          ui.confirmSubmitOpen
                            ? `<div class="la-confirm-box">
                                <p style="margin:0 0 10px; font-size:13.5px; color:var(--color-navy); font-weight:600;">
                                  Confirm submission? Once submitted, this version becomes immutable while awaiting administrator grading.
                                </p>
                                <div style="display:flex; gap:8px; flex-wrap:wrap;">
                                  <button type="button" class="btn btn-primary btn-sm" data-la-confirm-submit="${escapeHtml(assignment.id)}" ${ui.busy ? 'disabled' : ''}>
                                    ${ui.busy ? 'Submitting…' : 'Confirm & Submit Assignment'}
                                  </button>
                                  <button type="button" class="btn btn-ghost btn-sm" data-la-cancel-submit="${escapeHtml(assignment.id)}" ${ui.busy ? 'disabled' : ''}>
                                    Cancel
                                  </button>
                                </div>
                              </div>`
                            : `<div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
                                <button type="button" class="btn btn-secondary btn-sm" data-la-save-draft="${escapeHtml(assignment.id)}" ${ui.busy ? 'disabled' : ''}>
                                  Save draft
                                </button>
                                <button type="button" class="btn btn-primary btn-sm" data-la-review-submit="${escapeHtml(assignment.id)}" ${ui.busy ? 'disabled' : ''}>
                                  Review &amp; Submit
                                </button>
                              </div>`
                        }
                      </form>
                    `
                    : ''
                }

                ${
                  versions.length > 0
                    ? `<details class="la-version-history">
                        <summary style="cursor:pointer; font-size:13px; font-weight:600; color:var(--color-navy);">
                          Submission history (${versions.length} version${versions.length === 1 ? '' : 's'})
                        </summary>
                        <div class="la-version-timeline">
                          ${versions
                            .map(
                              (ver) => `
                            <div class="la-version-item">
                              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                                  <strong class="mono-num">v${ver.versionNumber}</strong>
                                  ${renderStatusBadge(ver.status)}
                                  ${ver.scoreTotal !== null && ver.scoreTotal !== undefined ? `<span class="mono-num" style="font-size:12.5px;">Score: ${ver.scoreTotal}/${ver.scoreMax || assignment.maxScore}</span>` : ''}
                                </div>
                                <span class="mono-num" style="font-size:12px; color:var(--color-text-muted);">${formatDateTime(ver.submittedAt || ver.createdAt)}</span>
                              </div>
                              ${ver.responseText ? `<div class="la-readonly-text" style="margin-top:8px;">${escapeHtml(ver.responseText)}</div>` : ''}
                              ${ver.explanation ? `<div style="font-size:12.5px; color:var(--color-text-secondary); margin-top:6px;"><strong>Note:</strong> ${escapeHtml(ver.explanation)}</div>` : ''}
                              ${
                                (ver.externalLinks || []).length > 0
                                  ? `<div style="margin-top:6px; display:flex; gap:6px; flex-wrap:wrap;">
                                      ${ver.externalLinks
                                        .map((lk) =>
                                          safeHref(lk)
                                            ? `<a href="${escapeHtml(safeHref(lk))}" target="_blank" rel="noopener noreferrer" style="font-size:12.5px;">${escapeHtml(lk)}</a>`
                                            : `<span style="font-size:12.5px;">${escapeHtml(lk)}</span>`
                                        )
                                        .join('')}
                                    </div>`
                                  : ''
                              }
                              ${
                                (ver.files || []).length > 0
                                  ? `<div style="margin-top:6px; display:flex; gap:6px; flex-wrap:wrap;">
                                      ${(ver.files || [])
                                        .map((f) => {
                                          const signedUrl = ui.signedUrlByFileId?.[f.id] || '';
                                          return signedUrl
                                            ? `<a href="${escapeHtml(safeHref(signedUrl))}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">${escapeHtml(f.originalFilename)}</a>`
                                            : `<button type="button" class="btn btn-secondary btn-sm" data-la-sign-file="${escapeHtml(f.id)}" data-la-path="${escapeHtml(f.storagePath)}" data-la-aid="${escapeHtml(assignment.id)}">${escapeHtml(f.originalFilename)} (${formatFileSize(f.fileSizeBytes)})</button>`;
                                        })
                                        .join('')}
                                    </div>`
                                  : ''
                              }
                              ${ver.feedback ? `<div style="margin-top:6px; font-size:12.5px; color:var(--color-text-secondary);"><strong>Feedback:</strong> ${escapeHtml(ver.feedback)}</div>` : ''}
                            </div>
                          `
                            )
                            .join('')}
                        </div>
                      </details>`
                    : ''
                }
              </article>
            `;
          })
          .join('')}
      </div>
    </section>
  `;
}

/**
 * Binds interactive events for all assignment cards inside the lesson workspace.
 * @param {HTMLElement} root
 * @param {{
 *   assignments?: import('../types/kord.d.ts').LessonAssignment[];
 *   submissions?: import('../types/kord.d.ts').LessonAssignmentSubmission[];
 *   userId: string;
 *   supabaseClient?: import('../types/kord.d.ts').AppSupabaseClient | null;
 *   rerender: (opts?: { silent?: boolean }) => void;
 * }} params
 */
export function bindLessonAssignmentWorkspace(
  root,
  { assignments = [], submissions = [], userId, supabaseClient, rerender }
) {
  const byId = new Map((assignments || []).map((a) => [a.id, a]));

  /** @param {string} aid */
  const findDraft = (aid) =>
    (submissions || []).find((s) => s.assignmentId === aid && s.status === 'draft') || null;
  /** @param {string} aid */
  const findLatest = (aid) =>
    (submissions || [])
      .filter((s) => s.assignmentId === aid && s.status !== 'draft')
      .sort((a, b) => Number(b.versionNumber) - Number(a.versionNumber))[0] || null;

  root.querySelectorAll('[data-la-text]').forEach((node) => {
    const el = /** @type {HTMLTextAreaElement} */ (node);
    const aid = el.dataset.laText || '';
    const a = byId.get(aid);
    if (!a) return;
    el.addEventListener('input', () => {
      const ui = getUiState(aid, findDraft(aid), findLatest(aid));
      ui.responseText = el.value;
      ui.errorMsg = '';
      const counter = root.querySelector(`[data-la-char-count="${aid}"]`);
      if (counter) {
        counter.textContent = `${el.value.length} / ${a.maxTextLength || 20000} chars (min ${a.minTextLength ?? 20})`;
      }
    });
  });

  root.querySelectorAll('[data-la-explanation]').forEach((node) => {
    const el = /** @type {HTMLTextAreaElement} */ (node);
    const aid = el.dataset.laExplanation || '';
    el.addEventListener('input', () => {
      const ui = getUiState(aid, findDraft(aid), findLatest(aid));
      ui.explanation = el.value;
      ui.errorMsg = '';
    });
  });

  root.querySelectorAll('[data-la-add-link]').forEach((node) => {
    const btn = /** @type {HTMLButtonElement} */ (node);
    const aid = btn.dataset.laAddLink || '';
    btn.addEventListener('click', () => {
      const inp = /** @type {HTMLInputElement | null} */ (
        root.querySelector(`[data-la-link-input="${aid}"]`)
      );
      const val = inp?.value.trim() || '';
      if (!/^https?:\/\//i.test(val)) {
        showToast('Enter a full URL starting with https:// or http://.', 'error');
        return;
      }
      const ui = getUiState(aid, findDraft(aid), findLatest(aid));
      ui.externalLinks = [...(ui.externalLinks || []), val];
      ui.errorMsg = '';
      rerender({ silent: true });
    });
  });

  root.querySelectorAll('[data-la-rm-link]').forEach((node) => {
    const btn = /** @type {HTMLButtonElement} */ (node);
    const aid = btn.dataset.laRmLink || '';
    const idx = Number(btn.dataset.linkIdx || 0);
    btn.addEventListener('click', () => {
      const ui = getUiState(aid, findDraft(aid), findLatest(aid));
      ui.externalLinks = (ui.externalLinks || []).filter((_, i) => i !== idx);
      rerender({ silent: true });
    });
  });

  root.querySelectorAll('[data-la-start-revision]').forEach((node) => {
    const btn = /** @type {HTMLButtonElement} */ (node);
    const aid = btn.dataset.laStartRevision || '';
    btn.addEventListener('click', () => {
      const latest = findLatest(aid);
      const ui = getUiState(aid, findDraft(aid), latest);
      ui.revisionOpen = true;
      if (latest) {
        ui.responseText = latest.responseText || '';
        ui.externalLinks = Array.isArray(latest.externalLinks) ? latest.externalLinks.slice() : [];
        ui.explanation = latest.explanation || '';
      }
      ui.confirmSubmitOpen = false;
      ui.errorMsg = '';
      rerender({ silent: true });
    });
  });

  root.querySelectorAll('[data-la-file-input]').forEach((node) => {
    const input = /** @type {HTMLInputElement} */ (node);
    const aid = input.dataset.laFileInput || '';
    const a = byId.get(aid);
    if (!a) return;
    input.addEventListener('change', async () => {
      const files = Array.from(input.files || []);
      if (files.length === 0) return;
      const ui = getUiState(aid, findDraft(aid), findLatest(aid));
      ui.busy = true;
      ui.errorMsg = '';
      try {
        for (const file of files) {
          await uploadLessonAssignmentFile({ userId, assignment: a, file }, supabaseClient);
        }
        showToast(`${files.length} file(s) attached to draft.`, 'success');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to upload file.';
        ui.errorMsg = msg;
        showToast(msg, 'error');
      } finally {
        ui.busy = false;
        rerender({ silent: true });
      }
    });
  });

  root.querySelectorAll('[data-la-rm-file]').forEach((node) => {
    const btn = /** @type {HTMLButtonElement} */ (node);
    const fileId = btn.dataset.laRmFile || '';
    const storagePath = btn.dataset.laPath || '';
    const aid = btn.dataset.laAid || '';
    btn.addEventListener('click', async () => {
      const ui = getUiState(aid, findDraft(aid), findLatest(aid));
      ui.busy = true;
      try {
        await removeLessonAssignmentDraftFile({ fileId, storagePath }, supabaseClient);
        showToast('Draft attachment removed.', 'info');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to remove attachment.', 'error');
      } finally {
        ui.busy = false;
        rerender({ silent: true });
      }
    });
  });

  root.querySelectorAll('[data-la-sign-file]').forEach((node) => {
    const btn = /** @type {HTMLButtonElement} */ (node);
    const fileId = btn.dataset.laSignFile || '';
    const storagePath = btn.dataset.laPath || '';
    const aid = btn.dataset.laAid || btn.closest('[data-la-card]')?.getAttribute('data-la-card') || '';
    btn.addEventListener('click', async () => {
      try {
        const url = await getSignedLessonAssignmentFileUrl(storagePath, supabaseClient);
        if (url && aid) {
          const ui = getUiState(aid, findDraft(aid), findLatest(aid));
          ui.signedUrlByFileId = { ...(ui.signedUrlByFileId || {}), [fileId]: url };
          showToast('Signed attachment link ready.', 'info');
          rerender({ silent: true });
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to create signed download link.', 'error');
      }
    });
  });

  root.querySelectorAll('[data-la-save-draft]').forEach((node) => {
    const btn = /** @type {HTMLButtonElement} */ (node);
    const aid = btn.dataset.laSaveDraft || '';
    btn.addEventListener('click', async () => {
      const ui = getUiState(aid, findDraft(aid), findLatest(aid));
      ui.busy = true;
      ui.errorMsg = '';
      try {
        await saveLessonAssignmentDraft(
          {
            assignmentId: aid,
            responseText: ui.responseText || '',
            externalLinks: ui.externalLinks || [],
            explanation: ui.explanation || '',
          },
          supabaseClient
        );
        showToast('Assignment draft saved.', 'success');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to save draft.';
        ui.errorMsg = msg;
        showToast(msg, 'error');
      } finally {
        ui.busy = false;
        rerender({ silent: true });
      }
    });
  });

  root.querySelectorAll('[data-la-request-unlock]').forEach((node) => {
    const btn = /** @type {HTMLButtonElement} */ (node);
    const aid = btn.dataset.laRequestUnlock || '';
    btn.addEventListener('click', async () => {
      const noteEl = /** @type {HTMLTextAreaElement | null} */ (
        root.querySelector(`[data-la-unlock-note="${aid}"]`)
      );
      btn.disabled = true;
      try {
        await requestAttemptUnlock('lesson_assignment', aid, noteEl?.value || '', supabaseClient);
        showToast('Unlock requested. An administrator will review your note.', 'success');
        rerender();
      } catch (err) {
        btn.disabled = false;
        showToast(err instanceof Error ? err.message : 'Unable to request unlock.', 'error');
      }
    });
  });

  root.querySelectorAll('[data-la-review-submit]').forEach((node) => {
    const btn = /** @type {HTMLButtonElement} */ (node);
    const aid = btn.dataset.laReviewSubmit || '';
    const a = byId.get(aid);
    if (!a) return;
    btn.addEventListener('click', () => {
      const draft = findDraft(aid);
      const ui = getUiState(aid, draft, findLatest(aid));
      const check = validateLessonAssignmentSubmission({
        assignment: a,
        responseText: ui.responseText || '',
        externalLinks: ui.externalLinks || [],
        files: draft?.files || [],
        explanation: ui.explanation || '',
      });
      if (!check.valid) {
        const firstErr = Object.values(check.errors)[0] || 'Complete required deliverables before submitting.';
        ui.errorMsg = firstErr;
        showToast(firstErr, 'error');
        rerender({ silent: true });
        return;
      }
      ui.errorMsg = '';
      ui.confirmSubmitOpen = true;
      rerender({ silent: true });
    });
  });

  root.querySelectorAll('[data-la-cancel-submit]').forEach((node) => {
    const btn = /** @type {HTMLButtonElement} */ (node);
    const aid = btn.dataset.laCancelSubmit || '';
    btn.addEventListener('click', () => {
      const ui = getUiState(aid, findDraft(aid), findLatest(aid));
      ui.confirmSubmitOpen = false;
      rerender({ silent: true });
    });
  });

  root.querySelectorAll('[data-la-confirm-submit]').forEach((node) => {
    const btn = /** @type {HTMLButtonElement} */ (node);
    const aid = btn.dataset.laConfirmSubmit || '';
    btn.addEventListener('click', async () => {
      const draft = findDraft(aid);
      const ui = getUiState(aid, draft, findLatest(aid));
      if (ui.busy) return;
      ui.busy = true;
      ui.errorMsg = '';
      try {
        await submitLessonAssignment(
          {
            userId,
            assignmentId: aid,
            responseText: ui.responseText || '',
            externalLinks: ui.externalLinks || [],
            explanation: ui.explanation || '',
          },
          supabaseClient
        );
        workspaceStateByAssignment.delete(aid);
        showToast('Assignment submitted for administrator review!', 'success');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to submit assignment.';
        ui.errorMsg = msg;
        ui.confirmSubmitOpen = false;
        showToast(msg, 'error');
      } finally {
        ui.busy = false;
        rerender({ silent: true });
      }
    });
  });
}
