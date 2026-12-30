/**
 * Page module: AdminSubmissionsPage.js. Exports: renderAdminSubmissionsPage.
 * Full documentation: docs/codebase/01-PAGES-AND-ROUTES.md
 */
import {
  adminListSubmissions,
  adminReviewSubmission,
  getSignedEvidenceUrl,
} from '../../lib/repositories/submissionRepository.js';
import {
  adminListPendingAssessmentAttempts,
  adminGradeAttempt,
} from '../../lib/repositories/quizRepository.js';
import {
  adminListLessonAssignmentSubmissions,
  adminGetLessonAssignmentSubmissionDetail,
  adminReviewLessonAssignment,
  getSignedLessonAssignmentFileUrl,
} from '../../lib/repositories/lessonAssignmentRepository.js';
import { listAllCourses } from '../../lib/repositories/contentRepository.js';
import { isManualQuestionType } from '../../lib/assessmentEngine.js';
import { escapeHtml, formatDateTime, formatFileSize, safeHref } from '../../lib/formatters.js';
import { registerSessionCleanup } from '../../lib/sessionLifecycle.js';
import { icon } from '../../lib/icons.js';
import { renderAdminLayout } from '../../components/AdminLayout.js';
import { renderStatusBadge, renderEmptyState, renderProgressRail } from '../../components/Common.js';
import { showToast } from '../../components/Toast.js';
import { queueAge } from '../../lib/reviewPolicy.js';
import {
  adminListAttemptUnlocks,
  adminDecideAttemptUnlock,
} from '../../lib/repositories/attemptUnlockRepository.js';

/**
 * @param {string | undefined} submittedAt
 * @param {boolean} pending
 */
function ageBadge(submittedAt, pending) {
  if (!pending || !submittedAt) return '';
  const age = queueAge(submittedAt);
  const color = age.level === 'overdue' ? 'var(--color-danger, #b42318)' : age.level === 'approaching' ? 'var(--color-warning, #b54708)' : 'var(--color-text-muted)';
  return `<div class="mono-num" style="font-size:11.5px; color:${color}; margin-top:2px;">${escapeHtml(age.label)}</div>`;
}

let reviewQueueTab = 'challenges'; // 'challenges' | 'assignments' | 'written'
let subFilter = 'pending';
/** @type {string | null} */
let selectedSubId = null;
/** @type {string | null} */
let selectedAttemptId = null;
/** @type {string | null} */
let selectedAssignmentSubId = null;
/** @type {Record<string, string>} */
let laSignedUrlByFileId = {};

let laFilters = {
  courseId: '',
  phaseId: '',
  lessonId: '',
  status: 'submitted',
  search: '',
  dateFrom: '',
  dateTo: '',
  page: 1,
  pageSize: 20,
};

registerSessionCleanup(() => {
  reviewQueueTab = 'challenges';
  subFilter = 'pending';
  selectedSubId = null;
  selectedAttemptId = null;
  selectedAssignmentSubId = null;
  laSignedUrlByFileId = {};
  laFilters = {
    courseId: '',
    phaseId: '',
    lessonId: '',
    status: 'submitted',
    search: '',
    dateFrom: '',
    dateTo: '',
    page: 1,
    pageSize: 20,
  };
});

const FEEDBACK_SNIPPETS = [
  'Clear structure and verifiable metrics.',
  'Strong alignment with the brief criteria.',
  'Add concrete baseline numbers and owner dates.',
  'Include a risk mitigation section before resubmitting.',
];

/**
 * @param {import('../../types/kord.d.ts').RouteContext} ctx
 * @returns {Promise<import('../../types/kord.d.ts').PageView>}
 */
export async function renderAdminSubmissionsPage({ currentPath, session, rerender, supabaseClient }) {
  /** @type {string[]} */
  const queueLoadErrors = [];
  /**
   * Record a queue failure for the banner instead of silently showing
   * an empty queue (which reads as "all clear").
   * @template T
   * @param {string} label @param {Promise<T>} promise @param {T} fallback
   * @returns {Promise<T>}
   */
  const loadQueue = (label, promise, fallback) => promise.catch((err) => {
    queueLoadErrors.push(`${label}: ${err instanceof Error ? err.message : 'failed to load'}`);
    return fallback;
  });
  const [submissions, writtenAttempts, assignmentQueue, pendingAssignmentCountRes, courses, unlockRequests] = await Promise.all([
    adminListSubmissions(supabaseClient),
    adminListPendingAssessmentAttempts(supabaseClient),
    loadQueue('Lesson assignment queue', adminListLessonAssignmentSubmissions(laFilters, supabaseClient), {
      items: [],
      totalCount: 0,
      page: 1,
      pageSize: 20,
    }),
    loadQueue('Lesson assignment count', adminListLessonAssignmentSubmissions({ status: 'submitted', page: 1, pageSize: 1 }, supabaseClient), {
      items: [],
      totalCount: 0,
      page: 1,
      pageSize: 1,
    }),
    loadQueue('Course filters', listAllCourses({ includeDrafts: true, client: supabaseClient }), []),
    loadQueue('Unlock requests', adminListAttemptUnlocks(supabaseClient), []),
  ]);

  const pendingWrittenCount = writtenAttempts.filter((a) => a.reviewStatus === 'pending_review').length;
  const writtenQueue = writtenAttempts
    .slice()
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  const pendingAssignmentsCount = Number(pendingAssignmentCountRes?.totalCount ?? 0);
  const filtered = submissions
    .filter((s) => (subFilter === 'all' ? true : s.status === subFilter))
    .slice()
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));

  if (!selectedSubId || !filtered.some((s) => s.id === selectedSubId)) {
    selectedSubId = filtered[0]?.id || submissions[0]?.id || null;
  }
  const activeSub = submissions.find((s) => s.id === selectedSubId) || null;
  /** @type {import('../../types/kord.d.ts').RubricCriterion[]} */
  const rubric = activeSub?.challenge?.rubric || [
    { id: 'r-1', label: 'Clarity & Structure', description: 'Meets brief structure.', maxPoints: 5 },
    { id: 'r-2', label: 'Evidence & Precision', description: 'Concrete metrics or proof.', maxPoints: 5 },
  ];
  const rubricMax = rubric.reduce((sum, r) => sum + Number(r.maxPoints || 5), 0);

  if (!selectedAttemptId || !writtenQueue.some((a) => a.id === selectedAttemptId)) {
    selectedAttemptId =
      writtenQueue.find((a) => a.reviewStatus === 'pending_review')?.id || writtenQueue[0]?.id || null;
  }
  const activeAttempt = writtenQueue.find((a) => a.id === selectedAttemptId) || null;

  const laItems = assignmentQueue.items || [];
  if (!selectedAssignmentSubId || !laItems.some((item) => item.id === selectedAssignmentSubId)) {
    selectedAssignmentSubId = laItems[0]?.id || null;
  }
  /** @type {import('../../types/kord.d.ts').LessonAssignmentDetailResult | null} */
  let activeAssignmentDetail = null;
  if (reviewQueueTab === 'assignments' && selectedAssignmentSubId) {
    try {
      activeAssignmentDetail = await adminGetLessonAssignmentSubmissionDetail(
        selectedAssignmentSubId,
        supabaseClient
      );
    } catch (err) {
      queueLoadErrors.push(
        `Assignment detail: ${err instanceof Error ? err.message : 'failed to load'}`
      );
      activeAssignmentDetail = null;
    }
  }

  const selectedCourseObj = courses.find((c) => c.id === laFilters.courseId) || null;
  const filterPhases = selectedCourseObj?.phases || [];
  const selectedPhaseObj = filterPhases.find((p) => p.id === laFilters.phaseId) || null;
  const filterLessons = selectedPhaseObj?.lessons || [];
  const totalLaPages = Math.max(1, Math.ceil((assignmentQueue.totalCount || 0) / (assignmentQueue.pageSize || 20)));

  const activeLaSub = activeAssignmentDetail?.submission || null;
  const activeLaRubric = Array.isArray(activeLaSub?.assignmentSnapshot?.rubric)
    ? activeLaSub.assignmentSnapshot.rubric
    : [];
  const activeLaMaxScore =
    activeLaRubric.length > 0
      ? activeLaRubric.reduce((sum, r) => sum + Number(r.maxPoints || 0), 0)
      : Number(activeLaSub?.assignmentSnapshot?.maxScore ?? activeLaSub?.scoreMax ?? 20);

  const innerHtml = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Review Submissions &amp; Written Exams</h1>
        <p class="page-subtitle">Grade practical challenges, lesson assignments, and manual written assessment items. Queues are oldest-first; turnaround target 2 business days, maximum 5.</p>
      </div>

      <div class="segmented" role="tablist">
        <button type="button" class="segmented-btn ${reviewQueueTab === 'challenges' ? 'is-active' : ''}" data-queue-tab="challenges">
          Practical Challenges (${submissions.filter((s) => s.status === 'pending').length} pending)
        </button>
        <button type="button" class="segmented-btn ${reviewQueueTab === 'assignments' ? 'is-active' : ''}" data-queue-tab="assignments">
          Lesson Assignments (${pendingAssignmentsCount} awaiting)
        </button>
        <button type="button" class="segmented-btn ${reviewQueueTab === 'written' ? 'is-active' : ''}" data-queue-tab="written">
          Written Assessments (${pendingWrittenCount} awaiting)
        </button>
      </div>
    </div>

    ${queueLoadErrors.length > 0 ? `<div class="card" role="alert" style="margin-bottom:16px;">
        <p style="margin:0 0 8px;font-size:14px;color:var(--color-red);">Some review queues could not be loaded, so empty queues below may not mean all clear:</p>
        <ul style="margin:0 0 10px 18px;font-size:13px;">${queueLoadErrors.map((e) => `<li>${escapeHtml(e)}</li>`).join('')}</ul>
        <button type="button" class="btn btn-secondary btn-sm" data-retry-queues>Try again</button>
      </div>` : ''}

    ${
      unlockRequests.filter((u) => u.status === 'requested').length > 0
        ? `<section class="card" style="margin-bottom:16px;" aria-label="Unlock requests">
            <h2 style="font-size:1.05rem; margin:0 0 10px;">Attempt unlock requests (${unlockRequests.filter((u) => u.status === 'requested').length})</h2>
            <div class="divider-list">
              ${unlockRequests
                .filter((u) => u.status === 'requested')
                .map(
                  (u) => `<div class="divider-row" style="align-items:flex-start; gap:12px;">
                    <div style="flex:1; min-width:220px;">
                      <div style="font-weight:600; color:var(--color-navy);">${escapeHtml(u.learnerName || 'Learner')} — ${escapeHtml(u.targetTitle || 'Submission')}</div>
                      <div style="font-size:12px; color:var(--color-text-muted);">${escapeHtml(u.learnerEmail || '')} · ${formatDateTime(u.requestedAt)}</div>
                      <p style="font-size:13px; color:var(--color-text-secondary); margin:6px 0 0; white-space:pre-line;">${escapeHtml(u.note || '')}</p>
                    </div>
                    <div style="display:flex; gap:8px;">
                      <button type="button" class="btn btn-primary btn-sm" data-unlock-grant="${escapeHtml(u.id)}">Grant one attempt</button>
                      <button type="button" class="btn btn-ghost btn-sm" data-unlock-deny="${escapeHtml(u.id)}">Deny</button>
                    </div>
                  </div>`
                )
                .join('')}
            </div>
          </section>`
        : ''
    }

    ${
      reviewQueueTab === 'challenges'
        ? `
      <div style="margin-bottom:16px;">
        <div class="segmented" role="group" aria-label="Filter submission status">
          ${[
            { key: 'pending', label: 'Pending' },
            { key: 'approved', label: 'Approved' },
            { key: 'needs_revision', label: 'Needs revision' },
            { key: 'all', label: 'All' },
          ]
            .map(
              (t) => `<button type="button" class="segmented-btn ${subFilter === t.key ? 'is-active' : ''}" data-sub-filter="${t.key}">${t.label}</button>`
            )
            .join('')}
        </div>
      </div>

      ${
        filtered.length === 0 && !activeSub
          ? renderEmptyState({
              title: 'No challenge submissions yet',
              message: 'Wait for learners to submit practical deliverables or switch tabs above.',
            })
          : `
        <div class="lab-split">
          <div class="card">
            <h2 style="font-size:1.05rem; margin-bottom:12px;">Challenge Queue (${filtered.length})</h2>
            <div class="divider-list">
              ${filtered
                .map(
                  (sub) => `
                <div class="divider-row activity-row-item ${sub.id === activeSub?.id ? 'is-selected' : ''}" data-select-sub="${escapeHtml(sub.id)}">
                  <div>
                    <div style="font-weight:600; color:var(--color-navy);">
                      ${escapeHtml(sub.learnerName)} — ${escapeHtml(sub.challenge?.title || 'Challenge')}
                    </div>
                    <div style="font-size:12px; color:var(--color-text-muted); margin-top:2px;">
                      ${escapeHtml(sub.learnerEmail)} · ${formatDateTime(sub.createdAt)}
                    </div>
                    ${ageBadge(sub.createdAt, sub.status === 'pending')}
                  </div>
                  ${renderStatusBadge(sub.status)}
                </div>
              `
                )
                .join('')}
            </div>
          </div>

          <aside class="card-workspace pop-in">
            ${
              activeSub
                ? `
              <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; margin-bottom:12px;">
                <div>
                  <div style="font-size:12px; font-weight:600; color:var(--color-blue);">${escapeHtml(activeSub.learnerName)} (${escapeHtml(activeSub.learnerEmail)})</div>
                  <h2 style="font-size:1.15rem; margin-top:2px;">${escapeHtml(activeSub.challenge?.title || 'Challenge')}</h2>
                </div>
                ${renderStatusBadge(activeSub.status)}
              </div>

              <div class="card" style="padding:14px; margin-bottom:14px;">
                <div style="font-size:12px; font-weight:600; color:var(--color-text-muted); margin-bottom:4px;">Learner explanation</div>
                <p style="font-size:14px; color:var(--color-text-secondary);">${escapeHtml(activeSub.explanation)}</p>
                ${
                  activeSub.submissionText
                    ? `<div style="margin-top:10px; padding:10px; background:var(--color-bg); border:1px solid var(--color-border); border-radius:6px; font-size:13px; white-space:pre-line;">
                        <strong>Direct submission text:</strong><br/>${escapeHtml(activeSub.submissionText)}
                      </div>`
                    : ''
                }
                <div style="margin-top:10px; display:flex; gap:10px; flex-wrap:wrap;">
                  ${
                    safeHref(activeSub.evidenceUrl)
                      ? `<a href="${escapeHtml(safeHref(activeSub.evidenceUrl))}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">Open project link ${icon('externalLink', 13)}</a>`
                      : ''
                  }
                  ${
                    safeHref(activeSub.repoUrl)
                      ? `<a href="${escapeHtml(safeHref(activeSub.repoUrl))}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">Open repository ${icon('externalLink', 13)}</a>`
                      : ''
                  }
                  ${
                    activeSub.filePath
                      ? `<button type="button" class="btn btn-secondary btn-sm" id="open-signed-file" data-file-path="${escapeHtml(activeSub.filePath)}">
                          Inspect file (${escapeHtml(activeSub.fileName || 'attachment')})
                        </button>`
                      : ''
                  }
                </div>
              </div>

              <form id="review-form" class="form-stack">
                <div style="margin-bottom:4px;">
                  ${renderProgressRail({
                    id: 'admin-rubric-rail',
                    label: 'Rubric score summary',
                    value: 0,
                    max: rubricMax,
                    detail: `0/${rubricMax}`,
                  })}
                </div>

                <div class="rubric-sheet">
                  ${rubric
                    .map((r) => {
                      const currentVal = activeSub.rubricScores?.[r.id] ?? 0;
                      return `
                        <div class="rubric-row">
                          <div>
                            <div style="font-size:14px; font-weight:600; color:var(--color-navy);">${escapeHtml(r.label)}</div>
                            <div style="font-size:12px; color:var(--color-text-muted);">${escapeHtml(r.description)}</div>
                          </div>
                          <div style="display:flex; align-items:center; gap:8px;">
                            <input type="range" class="rubric-range" data-rubric-range="${escapeHtml(r.id)}" min="0" max="${r.maxPoints}" value="${currentVal}" />
                            <input type="number" class="input rubric-score-input" data-rubric-id="${escapeHtml(r.id)}" min="0" max="${r.maxPoints}" value="${currentVal}" style="width:58px; text-align:center;" />
                            <span class="mono-num" style="font-size:13px; color:var(--color-text-muted);">/${r.maxPoints}</span>
                          </div>
                        </div>
                      `;
                    })
                    .join('')}
                  <div class="rubric-footer">
                    <span>Rubric total</span>
                    <span class="mono-num" id="rubric-total-display">0/${rubricMax}</span>
                  </div>
                </div>

                <div class="field">
                  <label class="field-label" for="review-feedback">Reviewer feedback</label>
                  <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:4px;">
                    ${FEEDBACK_SNIPPETS.map(
                      (snippet) => `<button type="button" class="btn btn-secondary btn-sm" data-snippet="${escapeHtml(snippet)}" style="min-height:28px; padding:2px 8px; font-size:12px;">+ ${escapeHtml(snippet)}</button>`
                    ).join('')}
                  </div>
                  <textarea class="textarea" id="review-feedback" name="feedback" placeholder="Explain strengths and rubric scoring rationale…" required>${escapeHtml(activeSub.feedback || '')}</textarea>
                </div>

                <div style="display:flex; gap:10px; flex-wrap:wrap;">
                  <button type="submit" class="btn btn-primary" data-decision="approved">Approve submission</button>
                  <button type="submit" class="btn btn-secondary" data-decision="needs_revision">Request revision</button>
                </div>
              </form>
            `
                : '<p>Select a submission to review.</p>'
            }
          </aside>
        </div>
      `
      }
    `
        : reviewQueueTab === 'assignments'
          ? `
      <section class="card" style="margin-bottom:16px;">
        <div class="la-admin-filter-grid">
          <div class="field">
            <label class="field-label" for="la-filter-status">Status</label>
            <select class="select" id="la-filter-status">
              <option value="submitted" ${laFilters.status === 'submitted' ? 'selected' : ''}>Submitted (Pending)</option>
              <option value="needs_revision" ${laFilters.status === 'needs_revision' ? 'selected' : ''}>Needs revision</option>
              <option value="approved" ${laFilters.status === 'approved' ? 'selected' : ''}>Approved</option>
              <option value="all" ${laFilters.status === 'all' || !laFilters.status ? 'selected' : ''}>All non-draft</option>
            </select>
          </div>
          <div class="field">
            <label class="field-label" for="la-filter-course">Course</label>
            <select class="select" id="la-filter-course">
              <option value="">All courses</option>
              ${courses
                .map(
                  (c) => `<option value="${escapeHtml(c.id)}" ${laFilters.courseId === c.id ? 'selected' : ''}>${escapeHtml(c.title)}</option>`
                )
                .join('')}
            </select>
          </div>
          <div class="field">
            <label class="field-label" for="la-filter-phase">Phase</label>
            <select class="select" id="la-filter-phase" ${filterPhases.length === 0 ? 'disabled' : ''}>
              <option value="">All phases</option>
              ${filterPhases
                .map(
                  (p) => `<option value="${escapeHtml(p.id)}" ${laFilters.phaseId === p.id ? 'selected' : ''}>Phase ${p.position}: ${escapeHtml(p.title)}</option>`
                )
                .join('')}
            </select>
          </div>
          <div class="field">
            <label class="field-label" for="la-filter-lesson">Lesson</label>
            <select class="select" id="la-filter-lesson" ${filterLessons.length === 0 ? 'disabled' : ''}>
              <option value="">All lessons</option>
              ${filterLessons
                .map(
                  (l) => `<option value="${escapeHtml(l.id)}" ${laFilters.lessonId === l.id ? 'selected' : ''}>${escapeHtml(l.title)}</option>`
                )
                .join('')}
            </select>
          </div>
          <div class="field">
            <label class="field-label" for="la-filter-search">Search learner / assignment</label>
            <input class="input" id="la-filter-search" type="search" value="${escapeHtml(laFilters.search)}" placeholder="Name, email, or title…" />
          </div>
          <div class="field">
            <label class="field-label" for="la-filter-from">Submitted from</label>
            <input class="input" id="la-filter-from" type="date" value="${escapeHtml(laFilters.dateFrom)}" />
          </div>
          <div class="field">
            <label class="field-label" for="la-filter-to">Submitted to</label>
            <input class="input" id="la-filter-to" type="date" value="${escapeHtml(laFilters.dateTo)}" />
          </div>
          <div class="field" style="display:flex; align-items:flex-end; gap:8px;">
            <button type="button" class="btn btn-primary btn-sm" id="la-apply-filters-btn">Apply</button>
            <button type="button" class="btn btn-ghost btn-sm" id="la-reset-filters-btn">Reset</button>
          </div>
        </div>
      </section>

      ${
        laItems.length === 0 && !activeLaSub
          ? renderEmptyState({
              title: 'No lesson assignment submissions match these filters',
              message: 'Adjust filters above or switch status to "All non-draft" to view previously graded submissions.',
            })
          : `
        <div class="lab-split">
          <div class="card">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:12px;">
              <h2 style="font-size:1.05rem; margin:0;">Assignment Queue (${assignmentQueue.totalCount || laItems.length})</h2>
              <span class="mono-num" style="font-size:12px; color:var(--color-text-muted);">Page ${assignmentQueue.page}/${totalLaPages}</span>
            </div>
            <div class="divider-list">
              ${laItems
                .map(
                  (item) => `
                <div class="divider-row activity-row-item ${item.id === activeLaSub?.id ? 'is-selected' : ''}" data-select-la-sub="${escapeHtml(item.id)}">
                  <div style="min-width:0; flex:1;">
                    <div style="font-weight:600; color:var(--color-navy);">
                      ${escapeHtml(item.learnerName)} — ${escapeHtml(item.assignmentTitle)}
                    </div>
                    <div style="font-size:12px; color:var(--color-text-muted); margin-top:2px;">
                      ${escapeHtml(item.courseTitle)} · Phase ${item.phasePosition} · ${escapeHtml(item.lessonTitle)}
                    </div>
                    <div class="mono-num" style="font-size:11.5px; color:var(--color-text-muted); margin-top:2px;">
                      v${item.versionNumber} · ${formatDateTime(item.submittedAt || item.createdAt)} · ${item.assignmentRequired ? 'Required' : 'Optional'}
                    </div>
                    ${ageBadge(item.submittedAt || item.createdAt, item.status === 'submitted')}
                  </div>
                  ${renderStatusBadge(item.status)}
                </div>
              `
                )
                .join('')}
            </div>

            ${
              totalLaPages > 1
                ? `<div style="display:flex; justify-content:space-between; align-items:center; margin-top:14px; padding-top:10px; border-top:1px solid var(--color-border);">
                    <button type="button" class="btn btn-secondary btn-sm" id="la-prev-page" ${assignmentQueue.page <= 1 ? 'disabled' : ''}>← Previous</button>
                    <span class="mono-num" style="font-size:12.5px;">Page ${assignmentQueue.page} of ${totalLaPages}</span>
                    <button type="button" class="btn btn-secondary btn-sm" id="la-next-page" ${assignmentQueue.page >= totalLaPages ? 'disabled' : ''}>Next →</button>
                  </div>`
                : ''
            }
          </div>

          <aside class="card-workspace pop-in">
            ${
              activeLaSub
                ? `
              <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; margin-bottom:12px; flex-wrap:wrap;">
                <div>
                  <div style="font-size:12px; font-weight:600; color:var(--color-blue);">
                    ${escapeHtml(activeLaSub.learnerName)} (${escapeHtml(activeLaSub.learnerEmail)}) · Version ${activeLaSub.versionNumber}
                  </div>
                  <h2 style="font-size:1.15rem; margin-top:2px;">${escapeHtml(activeLaSub.assignmentTitle)}</h2>
                  <div style="font-size:12.5px; color:var(--color-text-muted); margin-top:2px;">
                    ${escapeHtml(activeLaSub.courseTitle)} · Phase ${activeLaSub.phasePosition}: ${escapeHtml(activeLaSub.phaseTitle)} · ${escapeHtml(activeLaSub.lessonTitle)}
                  </div>
                </div>
                ${renderStatusBadge(activeLaSub.status)}
              </div>

              ${
                activeLaSub.assignmentSnapshot?.instructions
                  ? `<details class="la-rubric-preview" style="margin-bottom:12px;">
                      <summary style="cursor:pointer; font-size:13px; font-weight:600; color:var(--color-navy);">
                        Assignment prompt snapshot (v${activeLaSub.assignmentSnapshot.versionNumber || 1})
                      </summary>
                      <p style="margin:8px 0 0; font-size:13.5px; color:var(--color-text-secondary); white-space:pre-line;">
                        ${escapeHtml(activeLaSub.assignmentSnapshot.instructions)}
                      </p>
                    </details>`
                  : ''
              }

              <div class="card" style="padding:14px; margin-bottom:14px; display:flex; flex-direction:column; gap:10px;">
                ${
                  activeLaSub.responseText
                    ? `<div>
                        <strong style="display:block; font-size:12px; color:var(--color-text-muted); margin-bottom:4px;">Written response</strong>
                        <div class="la-readonly-text">${escapeHtml(activeLaSub.responseText)}</div>
                      </div>`
                    : ''
                }
                ${
                  activeLaSub.explanation
                    ? `<div>
                        <strong style="display:block; font-size:12px; color:var(--color-text-muted); margin-bottom:4px;">Learner explanation note</strong>
                        <p style="margin:0; font-size:13.5px; color:var(--color-text-secondary); white-space:pre-line;">${escapeHtml(activeLaSub.explanation)}</p>
                      </div>`
                    : ''
                }
                ${
                  (activeLaSub.externalLinks || []).length > 0
                    ? `<div>
                        <strong style="display:block; font-size:12px; color:var(--color-text-muted); margin-bottom:4px;">External links</strong>
                        <div style="display:flex; gap:8px; flex-wrap:wrap;">
                          ${activeLaSub.externalLinks
                            .map((url) =>
                              safeHref(url)
                                ? `<a href="${escapeHtml(safeHref(url))}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">${escapeHtml(url)} ${icon('externalLink', 13)}</a>`
                                : `<span class="btn btn-secondary btn-sm" aria-disabled="true">${escapeHtml(url)}</span>`
                            )
                            .join('')}
                        </div>
                      </div>`
                    : ''
                }
                ${
                  (activeLaSub.files || []).length > 0
                    ? `<div>
                        <strong style="display:block; font-size:12px; color:var(--color-text-muted); margin-bottom:4px;">Attached files (${(activeLaSub.files || []).length})</strong>
                        <div class="la-file-list">
                          ${(activeLaSub.files || [])
                            .map((f) => {
                              const signedUrl = laSignedUrlByFileId[f.id] || '';
                              return `
                                <div class="la-file-chip">
                                  <div style="min-width:0; flex:1;">
                                    <div style="font-size:13px; font-weight:600; color:var(--color-navy);">${escapeHtml(f.originalFilename)}</div>
                                    <div class="mono-num" style="font-size:11.5px; color:var(--color-text-muted);">${formatFileSize(f.fileSizeBytes)}${f.detectedMimeType ? ` · ${escapeHtml(f.detectedMimeType)}` : ''}</div>
                                  </div>
                                  ${
                                    signedUrl
                                      ? `<a href="${escapeHtml(safeHref(signedUrl))}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">Download ${icon('externalLink', 12)}</a>`
                                      : `<button type="button" class="btn btn-secondary btn-sm" data-la-admin-sign="${escapeHtml(f.id)}" data-la-admin-path="${escapeHtml(f.storagePath)}">Get signed link</button>`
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

              ${
                (activeAssignmentDetail?.versions || []).length > 1
                  ? `<details class="la-version-history" style="margin-bottom:14px;">
                      <summary style="cursor:pointer; font-size:13px; font-weight:600; color:var(--color-navy);">
                        Full submission history (${activeAssignmentDetail?.versions.length} versions)
                      </summary>
                      <div class="la-version-timeline">
                        ${(activeAssignmentDetail?.versions || [])
                          .map(
                            (ver) => `
                          <div class="la-version-item">
                            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                              <div style="display:flex; align-items:center; gap:8px;">
                                <strong class="mono-num">v${ver.versionNumber}</strong>
                                ${renderStatusBadge(ver.status)}
                                ${ver.scoreTotal !== null && ver.scoreTotal !== undefined ? `<span class="mono-num" style="font-size:12px;">${ver.scoreTotal}/${ver.scoreMax || activeLaMaxScore}</span>` : ''}
                              </div>
                              <span class="mono-num" style="font-size:11.5px; color:var(--color-text-muted);">${formatDateTime(ver.submittedAt || ver.createdAt)}</span>
                            </div>
                            ${ver.feedback ? `<div style="margin-top:6px; font-size:12.5px; color:var(--color-text-secondary);"><strong>Feedback:</strong> ${escapeHtml(ver.feedback)}</div>` : ''}
                          </div>
                        `
                          )
                          .join('')}
                      </div>
                    </details>`
                  : ''
              }

              <form id="la-review-form" class="form-stack">
                <div style="margin-bottom:4px;">
                  ${renderProgressRail({
                    id: 'la-rubric-rail',
                    label: 'Assignment score summary',
                    value: 0,
                    max: Math.max(1, activeLaMaxScore),
                    detail: `0/${activeLaMaxScore}`,
                  })}
                </div>

                <div class="rubric-sheet">
                  ${
                    activeLaRubric.length > 0
                      ? activeLaRubric
                          .map((r) => {
                            const currentVal = activeLaSub.rubricScores?.[r.id] ?? 0;
                            return `
                              <div class="rubric-row">
                                <div>
                                  <div style="font-size:14px; font-weight:600; color:var(--color-navy);">${escapeHtml(r.label)}</div>
                                  ${r.description ? `<div style="font-size:12px; color:var(--color-text-muted);">${escapeHtml(r.description)}</div>` : ''}
                                </div>
                                <div style="display:flex; align-items:center; gap:8px;">
                                  <input type="range" class="la-rubric-range" data-la-rubric-range="${escapeHtml(r.id)}" min="0" max="${r.maxPoints}" value="${currentVal}" />
                                  <input type="number" class="input la-rubric-score-input" data-la-rubric-id="${escapeHtml(r.id)}" min="0" max="${r.maxPoints}" value="${currentVal}" style="width:58px; text-align:center;" />
                                  <span class="mono-num" style="font-size:13px; color:var(--color-text-muted);">/${r.maxPoints}</span>
                                </div>
                              </div>
                            `;
                          })
                          .join('')
                      : (() => {
                          const currentVal = activeLaSub.scoreTotal ?? activeLaSub.rubricScores?._total ?? 0;
                          return `
                            <div class="rubric-row">
                              <div>
                                <div style="font-size:14px; font-weight:600; color:var(--color-navy);">Overall Assignment Score</div>
                                <div style="font-size:12px; color:var(--color-text-muted);">No criterion breakdown configured</div>
                              </div>
                              <div style="display:flex; align-items:center; gap:8px;">
                                <input type="range" class="la-rubric-range" data-la-rubric-range="_total" min="0" max="${activeLaMaxScore}" value="${currentVal}" />
                                <input type="number" class="input la-rubric-score-input" data-la-rubric-id="_total" min="0" max="${activeLaMaxScore}" value="${currentVal}" style="width:64px; text-align:center;" />
                                <span class="mono-num" style="font-size:13px; color:var(--color-text-muted);">/${activeLaMaxScore}</span>
                              </div>
                            </div>
                          `;
                        })()
                  }
                  <div class="rubric-footer">
                    <span>Total score (pass mark ${Math.ceil(activeLaMaxScore * 0.7)}/${activeLaMaxScore} — approval below the pass mark is blocked)</span>
                    <span class="mono-num" id="la-rubric-total-display">0/${activeLaMaxScore}</span>
                  </div>
                </div>

                <div class="field">
                  <label class="field-label" for="la-review-feedback">Reviewer feedback (min 10 chars when requesting revision)</label>
                  <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:4px;">
                    ${FEEDBACK_SNIPPETS.map(
                      (snippet) => `<button type="button" class="btn btn-secondary btn-sm" data-la-snippet="${escapeHtml(snippet)}" style="min-height:28px; padding:2px 8px; font-size:12px;">+ ${escapeHtml(snippet)}</button>`
                    ).join('')}
                  </div>
                  <textarea class="textarea" id="la-review-feedback" name="feedback" placeholder="Explain strengths, rubric scores, or required revisions…">${escapeHtml(activeLaSub.feedback || '')}</textarea>
                </div>

                <div style="display:flex; gap:10px; flex-wrap:wrap;">
                  <button type="submit" class="btn btn-primary" data-la-decision="approved">Approve &amp; Unlock Progression</button>
                  <button type="submit" class="btn btn-secondary" data-la-decision="needs_revision">Request Revision</button>
                </div>
              </form>
            `
                : '<p>Select a lesson assignment submission to review.</p>'
            }
          </aside>
        </div>
      `
      }
    `
          : writtenQueue.length === 0
            ? renderEmptyState({
                title: 'No written assessment attempts waiting',
                message: 'Short-answer, long-form, and practical assessment questions appear here once learners submit them.',
              })
            : `
        <div class="lab-split">
          <div class="card">
            <h2 style="font-size:1.05rem; margin-bottom:12px;">Written Exam Attempts (${writtenQueue.length})</h2>
            <div class="divider-list">
              ${writtenQueue
                .map(
                  (a) => `
                <div class="divider-row activity-row-item ${a.id === activeAttempt?.id ? 'is-selected' : ''}" data-select-attempt="${escapeHtml(a.id)}">
                  <div>
                    <div style="font-weight:600; color:var(--color-navy);">${escapeHtml(a.learnerName)} — ${escapeHtml(a.quizTitle)}</div>
                    <div style="font-size:12px; color:var(--color-text-muted);">${escapeHtml(a.learnerEmail)} · ${formatDateTime(a.createdAt)}</div>
                    ${ageBadge(a.createdAt, a.reviewStatus === 'pending_review')}
                  </div>
                  ${renderStatusBadge(a.reviewStatus)}
                </div>
              `
                )
                .join('')}
            </div>
          </div>

          <aside class="card-workspace">
            ${
              activeAttempt
                ? `
              <h2 style="font-size:1.1rem; margin-bottom:6px;">${escapeHtml(activeAttempt.quizTitle)}</h2>
              <div style="font-size:13px; color:var(--color-text-muted); margin-bottom:14px;">Learner: ${escapeHtml(activeAttempt.learnerName)} · Pass threshold: ${activeAttempt.passPercent}%</div>

              <form id="written-grade-form" class="form-stack">
                ${(activeAttempt.questions || [])
                  .filter((q) => isManualQuestionType(q.questionType || 'mcq'))
                  .map(
                    (q) => `
                  <div class="card" style="padding:12px;">
                    <div style="font-weight:600; font-size:13.5px; color:var(--color-navy); margin-bottom:6px;">
                      ${escapeHtml(q.prompt)} <span class="mono-num" style="color:var(--color-text-muted);">(${q.marks || 1} marks max)</span>
                    </div>
                    <div style="padding:8px 10px; background:var(--color-bg); border:1px solid var(--color-border); border-radius:6px; font-size:13px; white-space:pre-line; margin-bottom:8px;">
                      ${escapeHtml(activeAttempt.answers?.[q.id] || 'No answer provided')}
                    </div>
                    <div class="field">
                      <label class="field-label" style="font-size:12.5px;">Awarded marks (0 – ${q.marks || 1})</label>
                      <input class="input written-mark-input" type="number" min="0" max="${q.marks || 1}" data-q-id="${escapeHtml(q.id)}" value="${activeAttempt.manualScores?.[q.id] ?? 0}" />
                    </div>
                  </div>
                `
                  )
                  .join('')}

                <div class="field">
                  <label class="field-label" for="written-feedback">Grading feedback</label>
                  <textarea class="textarea" id="written-feedback" style="min-height:70px;" required placeholder="Provide written feedback on the learner's response…">${escapeHtml(activeAttempt.manualFeedback || '')}</textarea>
                </div>

                <button type="submit" class="btn btn-primary btn-sm">Publish Grade &amp; Update Course Progress</button>
              </form>
            `
                : ''
            }
          </aside>
        </div>
      `
    }
  `;

  return {
    html: renderAdminLayout({ currentPath, innerHtml }),
    /** @param {HTMLElement} root */
    bind(root) {
      root.querySelector('[data-retry-queues]')?.addEventListener('click', () => rerender());
      root.querySelectorAll('[data-unlock-grant], [data-unlock-deny]').forEach((node) => {
        const btn = /** @type {HTMLButtonElement} */ (node);
        btn.addEventListener('click', async () => {
          const grant = Boolean(btn.dataset.unlockGrant);
          const id = btn.dataset.unlockGrant || btn.dataset.unlockDeny || '';
          btn.disabled = true;
          try {
            await adminDecideAttemptUnlock(id, grant, supabaseClient);
            showToast(grant ? 'One extra attempt granted.' : 'Unlock request denied.', 'success');
            rerender();
          } catch (err) {
            btn.disabled = false;
            showToast(err instanceof Error ? err.message : 'Unable to decide unlock request.', 'error');
          }
        });
      });
      root.querySelectorAll('[data-queue-tab]').forEach((node) => {
        const btn = /** @type {HTMLElement} */ (node);
        btn.addEventListener('click', () => {
          reviewQueueTab = btn.dataset.queueTab || 'challenges';
          rerender({ silent: true });
        });
      });

      root.querySelectorAll('[data-sub-filter]').forEach((node) => {
        const btn = /** @type {HTMLElement} */ (node);
        btn.addEventListener('click', () => {
          subFilter = btn.dataset.subFilter || 'pending';
          rerender({ silent: true });
        });
      });

      root.querySelectorAll('[data-select-sub]').forEach((node) => {
        const btn = /** @type {HTMLElement} */ (node);
        btn.addEventListener('click', () => {
          selectedSubId = btn.dataset.selectSub || null;
          rerender({ silent: true });
        });
      });

      root.querySelectorAll('[data-select-attempt]').forEach((node) => {
        const btn = /** @type {HTMLElement} */ (node);
        btn.addEventListener('click', () => {
          selectedAttemptId = btn.dataset.selectAttempt || null;
          rerender({ silent: true });
        });
      });

      root.querySelector('#open-signed-file')?.addEventListener('click', async (e) => {
        const path = /** @type {HTMLElement} */ (e.currentTarget).dataset.filePath || '';
        try {
          const url = await getSignedEvidenceUrl(path);
          showToast(`Authorized private storage path ready: ${url}`, 'info');
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Unable to generate signed evidence URL.', 'error');
        }
      });

      const scoreInputs = [...root.querySelectorAll('.rubric-score-input')].map(
        (n) => /** @type {HTMLInputElement} */ (n)
      );
      const rangeInputs = [...root.querySelectorAll('.rubric-range')].map(
        (n) => /** @type {HTMLInputElement} */ (n)
      );
      const totalEl = /** @type {HTMLElement | null} */ (root.querySelector('#rubric-total-display'));
      const rail = /** @type {HTMLElement | null} */ (root.querySelector('#admin-rubric-rail'));

      const computeTotal = () => {
        let sum = 0;
        /** @type {Record<string, number>} */
        const scores = {};
        scoreInputs.forEach((inp) => {
          const max = Number(inp.max || 5);
          const val = Math.min(max, Math.max(0, Number(inp.value) || 0));
          const rid = inp.dataset.rubricId || '';
          if (rid) scores[rid] = val;
          sum += val;
        });
        const pct = rubricMax > 0 ? Math.round((sum / rubricMax) * 100) : 0;
        if (totalEl) totalEl.textContent = `${sum}/${rubricMax} (${pct}%)`;
        if (rail) {
          const fillEl = /** @type {HTMLElement | null} */ (rail.querySelector('[data-rail-fill]'));
          const detailEl = /** @type {HTMLElement | null} */ (rail.querySelector('[data-rail-detail]'));
          if (fillEl) fillEl.style.width = `${pct}%`;
          if (detailEl) detailEl.textContent = `${sum}/${rubricMax} (${pct}%)`;
        }
        return { sum, scores };
      };
      if (scoreInputs.length > 0) computeTotal();

      rangeInputs.forEach((rng) => {
        rng.addEventListener('input', () => {
          const paired = /** @type {HTMLInputElement | null} */ (
            root.querySelector(`.rubric-score-input[data-rubric-id="${rng.dataset.rubricRange}"]`)
          );
          if (paired) paired.value = rng.value;
          computeTotal();
        });
      });
      scoreInputs.forEach((inp) => {
        inp.addEventListener('input', () => {
          const paired = /** @type {HTMLInputElement | null} */ (
            root.querySelector(`.rubric-range[data-rubric-range="${inp.dataset.rubricId}"]`)
          );
          if (paired) paired.value = inp.value;
          computeTotal();
        });
      });

      const feedbackEl = /** @type {HTMLTextAreaElement | null} */ (root.querySelector('#review-feedback'));
      root.querySelectorAll('[data-snippet]').forEach((node) => {
        const btn = /** @type {HTMLElement} */ (node);
        btn.addEventListener('click', () => {
          if (!feedbackEl) return;
          const text = btn.dataset.snippet || '';
          feedbackEl.value = feedbackEl.value.trim() ? `${feedbackEl.value.trim()} ${text}` : text;
          feedbackEl.focus();
        });
      });

      /** @type {import('../../types/kord.d.ts').SubmissionStatus} */
      let pendingDecision = 'approved';
      root.querySelectorAll('[data-decision]').forEach((node) => {
        const btn = /** @type {HTMLElement} */ (node);
        btn.addEventListener('click', () => {
          const decision = btn.dataset.decision;
          if (decision === 'approved' || decision === 'needs_revision' || decision === 'pending') {
            pendingDecision = decision;
          }
        });
      });

      root.querySelector('#review-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!activeSub || !session?.user) return;
        const { sum, scores } = computeTotal();
        const feedback = feedbackEl?.value.trim() || '';
        if (!feedback) {
          showToast('Please enter reviewer feedback before saving.', 'error');
          return;
        }
        try {
          await adminReviewSubmission({
            submissionId: activeSub.id,
            reviewerId: session.user.id,
            status: pendingDecision,
            rubricScores: scores,
            rubricTotal: sum,
            rubricMax,
            feedback,
          });
          showToast(
            pendingDecision === 'approved'
              ? 'Submission approved and course/skill progress updated!'
              : 'Revision requested with feedback.',
            'success'
          );
          rerender({ silent: true });
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Unable to save submission review.', 'error');
        }
      });

      // Lesson Assignment Grading Queue handlers
      root.querySelector('#la-filter-status')?.addEventListener('change', (e) => {
        laFilters.status = /** @type {HTMLSelectElement} */ (e.target).value;
        laFilters.page = 1;
        rerender({ silent: true });
      });
      root.querySelector('#la-filter-course')?.addEventListener('change', (e) => {
        laFilters.courseId = /** @type {HTMLSelectElement} */ (e.target).value;
        laFilters.phaseId = '';
        laFilters.lessonId = '';
        laFilters.page = 1;
        rerender({ silent: true });
      });
      root.querySelector('#la-filter-phase')?.addEventListener('change', (e) => {
        laFilters.phaseId = /** @type {HTMLSelectElement} */ (e.target).value;
        laFilters.lessonId = '';
        laFilters.page = 1;
        rerender({ silent: true });
      });
      root.querySelector('#la-filter-lesson')?.addEventListener('change', (e) => {
        laFilters.lessonId = /** @type {HTMLSelectElement} */ (e.target).value;
        laFilters.page = 1;
        rerender({ silent: true });
      });

      const applyLaSearchAndDates = () => {
        const searchInp = /** @type {HTMLInputElement | null} */ (root.querySelector('#la-filter-search'));
        const fromInp = /** @type {HTMLInputElement | null} */ (root.querySelector('#la-filter-from'));
        const toInp = /** @type {HTMLInputElement | null} */ (root.querySelector('#la-filter-to'));
        laFilters.search = searchInp?.value.trim() || '';
        laFilters.dateFrom = fromInp?.value || '';
        laFilters.dateTo = toInp?.value || '';
        laFilters.page = 1;
        rerender({ silent: true });
      };

      root.querySelector('#la-apply-filters-btn')?.addEventListener('click', applyLaSearchAndDates);
      root.querySelector('#la-filter-search')?.addEventListener('keydown', (e) => {
        if (/** @type {KeyboardEvent} */ (e).key === 'Enter') {
          e.preventDefault();
          applyLaSearchAndDates();
        }
      });
      root.querySelector('#la-reset-filters-btn')?.addEventListener('click', () => {
        laFilters = {
          courseId: '',
          phaseId: '',
          lessonId: '',
          status: 'submitted',
          search: '',
          dateFrom: '',
          dateTo: '',
          page: 1,
          pageSize: 20,
        };
        rerender({ silent: true });
      });

      root.querySelector('#la-prev-page')?.addEventListener('click', () => {
        if (laFilters.page > 1) {
          laFilters.page -= 1;
          rerender({ silent: true });
        }
      });
      root.querySelector('#la-next-page')?.addEventListener('click', () => {
        if (laFilters.page < totalLaPages) {
          laFilters.page += 1;
          rerender({ silent: true });
        }
      });

      root.querySelectorAll('[data-select-la-sub]').forEach((node) => {
        const row = /** @type {HTMLElement} */ (node);
        row.addEventListener('click', () => {
          selectedAssignmentSubId = row.dataset.selectLaSub || null;
          rerender({ silent: true });
        });
      });

      root.querySelectorAll('[data-la-admin-sign]').forEach((node) => {
        const btn = /** @type {HTMLButtonElement} */ (node);
        btn.addEventListener('click', async () => {
          const fid = btn.dataset.laAdminSign || '';
          const path = btn.dataset.laAdminPath || '';
          try {
            const url = await getSignedLessonAssignmentFileUrl(path, supabaseClient);
            if (url && fid) {
              laSignedUrlByFileId[fid] = url;
              showToast('Signed attachment link ready.', 'info');
              rerender({ silent: true });
            }
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Unable to generate signed link.', 'error');
          }
        });
      });

      const laScoreInputs = [...root.querySelectorAll('.la-rubric-score-input')].map(
        (n) => /** @type {HTMLInputElement} */ (n)
      );
      const laRangeInputs = [...root.querySelectorAll('.la-rubric-range')].map(
        (n) => /** @type {HTMLInputElement} */ (n)
      );
      const laTotalEl = /** @type {HTMLElement | null} */ (root.querySelector('#la-rubric-total-display'));
      const laRail = /** @type {HTMLElement | null} */ (root.querySelector('#la-rubric-rail'));

      const computeLaTotal = () => {
        let sum = 0;
        /** @type {Record<string, number>} */
        const scores = {};
        laScoreInputs.forEach((inp) => {
          const max = Number(inp.max || activeLaMaxScore || 20);
          const val = Math.min(max, Math.max(0, Math.round(Number(inp.value) || 0)));
          const rid = inp.dataset.laRubricId || '';
          if (rid) scores[rid] = val;
          sum += val;
        });
        const pct = activeLaMaxScore > 0 ? Math.round((sum / activeLaMaxScore) * 100) : 0;
        if (laTotalEl) laTotalEl.textContent = `${sum}/${activeLaMaxScore} (${pct}%)`;
        if (laRail) {
          const fillEl = /** @type {HTMLElement | null} */ (laRail.querySelector('[data-rail-fill]'));
          const detailEl = /** @type {HTMLElement | null} */ (laRail.querySelector('[data-rail-detail]'));
          if (fillEl) fillEl.style.width = `${pct}%`;
          if (detailEl) detailEl.textContent = `${sum}/${activeLaMaxScore} (${pct}%)`;
        }
        return { sum, scores };
      };
      if (laScoreInputs.length > 0) computeLaTotal();

      laRangeInputs.forEach((rng) => {
        rng.addEventListener('input', () => {
          const paired = /** @type {HTMLInputElement | null} */ (
            root.querySelector(`.la-rubric-score-input[data-la-rubric-id="${rng.dataset.laRubricRange}"]`)
          );
          if (paired) paired.value = rng.value;
          computeLaTotal();
        });
      });
      laScoreInputs.forEach((inp) => {
        inp.addEventListener('input', () => {
          const paired = /** @type {HTMLInputElement | null} */ (
            root.querySelector(`.la-rubric-range[data-la-rubric-range="${inp.dataset.laRubricId}"]`)
          );
          if (paired) paired.value = inp.value;
          computeLaTotal();
        });
      });

      const laFeedbackEl = /** @type {HTMLTextAreaElement | null} */ (root.querySelector('#la-review-feedback'));
      root.querySelectorAll('[data-la-snippet]').forEach((node) => {
        const btn = /** @type {HTMLElement} */ (node);
        btn.addEventListener('click', () => {
          if (!laFeedbackEl) return;
          const text = btn.dataset.laSnippet || '';
          laFeedbackEl.value = laFeedbackEl.value.trim() ? `${laFeedbackEl.value.trim()} ${text}` : text;
          laFeedbackEl.focus();
        });
      });

      /** @type {'approved' | 'needs_revision'} */
      let pendingLaDecision = 'approved';
      root.querySelectorAll('[data-la-decision]').forEach((node) => {
        const btn = /** @type {HTMLElement} */ (node);
        btn.addEventListener('click', () => {
          const dec = btn.dataset.laDecision;
          if (dec === 'approved' || dec === 'needs_revision') {
            pendingLaDecision = dec;
          }
        });
      });

      root.querySelector('#la-review-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!activeLaSub || !session?.user) return;
        const { sum, scores } = computeLaTotal();
        const feedback = laFeedbackEl?.value.trim() || '';
        const passMark = Math.ceil(activeLaMaxScore * 0.7);
        if (pendingLaDecision === 'approved' && sum < passMark) {
          showToast(
            `Cannot approve at ${sum}/${activeLaMaxScore}: the pass mark is ${passMark}/${activeLaMaxScore}. Request revision instead, or raise the rubric scores if the work meets the standard.`,
            'error'
          );
          return;
        }
        if (pendingLaDecision === 'needs_revision' && feedback.length < 10) {
          showToast('Revision requests require at least 10 characters of feedback.', 'error');
          return;
        }
        try {
          await adminReviewLessonAssignment(
            {
              submissionId: activeLaSub.id,
              status: pendingLaDecision,
              rubricScores: scores,
              feedback,
            },
            supabaseClient
          );
          showToast(
            pendingLaDecision === 'approved'
              ? 'Lesson assignment approved! Learner progression updated.'
              : 'Revision requested. Learner can now submit a new version.',
            'success'
          );
          rerender({ silent: true });
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Unable to grade lesson assignment.', 'error');
        }
      });

      root.querySelector('#written-grade-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!activeAttempt || !session?.user) return;
        /** @type {Record<string, number>} */
        const manualScores = {};
        root.querySelectorAll('.written-mark-input').forEach((node) => {
          const inp = /** @type {HTMLInputElement} */ (node);
          const qId = inp.dataset.qId || '';
          if (qId) manualScores[qId] = Number(inp.value || 0);
        });
        const writtenFeedbackEl = /** @type {HTMLTextAreaElement | null} */ (
          root.querySelector('#written-feedback')
        );
        const feedback = writtenFeedbackEl?.value.trim() || '';
        try {
          await adminGradeAttempt({
            attemptId: activeAttempt.id,
            reviewerId: session.user.id,
            manualScores,
            feedback,
          });
          showToast('Written assessment graded and course progress updated!', 'success');
          rerender({ silent: true });
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Unable to publish written grade.', 'error');
        }
      });
    },
  };
}

