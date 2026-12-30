/**
 * UI component: Common.js. Exports: renderProgressRail, renderStatusBadge, renderSkillCard, renderCourseCard, renderOpportunityCard, renderEmptyState.
 * Full documentation: docs/codebase/02-COMPONENTS.md
 */
import { escapeHtml } from '../lib/formatters.js';
import { icon } from '../lib/icons.js';
import { renderCourseThumbnailHtml } from '../lib/courseThumbnails.js';
import { renderSkillCoverHtml } from '../lib/skillCovers.js';

export function renderProgressRail({
  label = 'Progress',
  value = 0,
  max = 100,
  detail = '',
  id = '',
}) {
  const safeMax = max > 0 ? max : 100;
  const pct = Math.min(100, Math.max(0, Math.round((value / safeMax) * 100)));
  return `
    <div class="progress-rail-wrap" ${id ? `id="${escapeHtml(id)}"` : ''}>
      <div class="progress-rail-header">
        <span data-rail-label>${escapeHtml(label)}</span>
        <span class="mono-num" data-rail-detail>${detail ? escapeHtml(detail) : `${pct}%`}</span>
      </div>
      <div class="progress-rail-track" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100">
        <div class="progress-rail-fill" data-rail-fill style="width: ${pct}%;"></div>
      </div>
    </div>
  `;
}

/**
 * @param {string} status
 */
export function renderStatusBadge(status) {
  /** @type {Record<string, { cls: string; ic: string; text: string }>} */
  const map = {
    approved: { cls: 'status-green', ic: 'checkCircle', text: 'Approved' },
    verified: { cls: 'status-green', ic: 'checkCircle', text: 'Verified' },
    completed: { cls: 'status-green', ic: 'checkCircle', text: 'Completed' },
    completed_verified: { cls: 'status-green', ic: 'checkCircle', text: 'Completed · Verified' },
    awaiting_practical_assessment: { cls: 'status-amber', ic: 'clock', text: 'Awaiting practical assessment' },
    passed: { cls: 'status-green', ic: 'checkCircle', text: 'Passed' },
    published: { cls: 'status-blue', ic: 'book', text: 'Published' },
    active: { cls: 'status-blue', ic: 'play', text: 'Active' },
    demonstrated: { cls: 'status-blue', ic: 'award', text: 'Demonstrated' },
    practising: { cls: 'status-blue', ic: 'book', text: 'Practising' },
    auto_graded: { cls: 'status-blue', ic: 'check', text: 'Auto-graded' },
    reviewed: { cls: 'status-green', ic: 'checkCircle', text: 'Reviewed' },
    declared: { cls: 'status-neutral', ic: 'check', text: 'Declared' },
    pending: { cls: 'status-amber', ic: 'clock', text: 'Pending review' },
    submitted: { cls: 'status-amber', ic: 'clock', text: 'Submitted · Pending review' },
    pending_review: { cls: 'status-amber', ic: 'clock', text: 'Pending review' },
    closed: { cls: 'status-neutral', ic: 'check', text: 'Closed' },
    paused: { cls: 'status-amber', ic: 'pause', text: 'Paused' },
    needs_revision: { cls: 'status-amber', ic: 'alert', text: 'Needs revision' },
    draft: { cls: 'status-neutral', ic: 'clock', text: 'Draft' },
    locked: { cls: 'status-neutral', ic: 'alert', text: 'Locked' },
    archived: { cls: 'status-neutral', ic: 'clock', text: 'Archived' },
    committed: { cls: 'status-green', ic: 'checkCircle', text: 'Committed' },
    restored: { cls: 'status-blue', ic: 'refresh', text: 'Restored' },
    rejected: { cls: 'status-red', ic: 'alert', text: 'Rejected' },
    new: { cls: 'status-green', ic: 'checkCircle', text: 'New' },
    updated: { cls: 'status-blue', ic: 'check', text: 'Updated' },
    unchanged: { cls: 'status-neutral', ic: 'clock', text: 'Unchanged' },
    failed: { cls: 'status-red', ic: 'alert', text: 'Not passed' },
    import_failed: { cls: 'status-red', ic: 'alert', text: 'Failed' },
    suspended: { cls: 'status-red', ic: 'alert', text: 'Suspended' },
    coming_soon: { cls: 'status-neutral', ic: 'clock', text: 'No courses yet' },
    in_progress: { cls: 'status-blue', ic: 'play', text: 'In progress' },
    not_started: { cls: 'status-neutral', ic: 'clock', text: 'Not started' },
    full: { cls: 'status-blue', ic: 'book', text: 'Courses available' },
  };
  const cfg = map[status] || { cls: 'status-neutral', ic: 'check', text: status || 'Status' };
  return `<span class="status-tag ${cfg.cls}">${icon(cfg.ic, 13)} ${escapeHtml(cfg.text)}</span>`;
}

/**
 * @param {import('../types/kord.d.ts').Skill} skill
 * @param {{
 *   index?: number;
 *   completedCoursesCount?: number;
 *   totalCoursesCount?: number;
 *   averageCoursePct?: number;
 *   userLevel?: string | null;
 *   matchedCourseTitles?: string[];
 * }} [opts]
 */
export function renderSkillCard(
  skill,
  {
    index = 0,
    completedCoursesCount = 0,
    totalCoursesCount = 0,
    averageCoursePct = 0,
    userLevel = null,
    matchedCourseTitles = [],
  } = {}
) {
  const courseCount = Number(totalCoursesCount || skill.courseCount || 0);
  const pct =
    courseCount === 0
      ? 0
      : userLevel === 'verified'
        ? 100
        : averageCoursePct;

  return `
    <article class="skill-card view-enter" style="animation-delay:${Math.min(index, 6) * 20}ms;">
      ${renderSkillCoverHtml(skill)}
      <div class="skill-card-body">
        <div style="display:flex; flex-direction:column; gap:8px;">
          <div class="meta-line">
            <span>${escapeHtml(skill.category)}</span>
            <span class="meta-sep" aria-hidden="true">·</span>
            <span>${escapeHtml(skill.level)}</span>
            <span class="meta-sep" aria-hidden="true">·</span>
            <span class="mono-num">${courseCount === 0 ? 'No courses yet' : `${courseCount} ${courseCount === 1 ? 'course' : 'courses'}`}</span>
          </div>

          <h3 style="font-size:1.1rem;">${escapeHtml(skill.title)}</h3>
          <p class="line-clamp-2" style="font-size:14px; color:var(--color-text-secondary);">
            ${escapeHtml(skill.summary)}
          </p>
          ${
            matchedCourseTitles.length > 0
              ? `<p style="font-size:12.5px; color:var(--color-text-muted); margin:0;">
                  <strong>Matching course${matchedCourseTitles.length === 1 ? '' : 's'}:</strong> ${matchedCourseTitles.map((t) => escapeHtml(t)).join(', ')}
                </p>`
              : ''
          }
        </div>

        <div style="display:flex; flex-direction:column; gap:12px;">
          ${
            courseCount > 0
              ? renderProgressRail({
                  label: `Course pathway (${completedCoursesCount}/${courseCount} completed)`,
                  value: pct,
                  max: 100,
                  detail: `${pct}%`,
                })
              : `<div style="font-size:12.5px; color:var(--color-text-muted); padding:8px 10px; background:var(--color-bg); border:1px solid var(--color-border); border-radius:var(--radius-sm);">
                  ${
                    skill.supportedByCourseSlug
                      ? 'Covered via flagship foundational course pathway'
                      : 'Competency published · Awaiting course development'
                  }
                </div>`
          }

          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding-top:10px; border-top:1px solid var(--color-border); flex-wrap:wrap;">
            <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
              ${courseCount > 0 ? renderStatusBadge('full') : renderStatusBadge('coming_soon')}
              ${userLevel ? renderStatusBadge(userLevel) : ''}
            </div>
            <a href="/skills/${escapeHtml(skill.slug)}" data-link class="btn btn-secondary btn-sm">
              ${courseCount > 0 ? 'View courses' : 'View skill'} ${icon('arrowRight', 14)}
            </a>
          </div>
        </div>
      </div>
    </article>
  `;
}

/**
 * @param {import('../types/kord.d.ts').Course} course
 * @param {{
 *   progress?: import('../types/kord.d.ts').CourseProgressSummary | null;
 *   enrollment?: import('../types/kord.d.ts').CourseEnrollment | null;
 *   index?: number;
 * }} [opts]
 */
export function renderCourseCard(course, { progress = null, enrollment = null, index = 0 } = {}) {
  // SEC-03: lesson rows are gated, so visible lessons are only the unlocked
  // subset. Use counts-only totals; if unavailable, say lessons unlock on
  // enrolment instead of claiming the course has 0 lessons.
  const phaseCount = course.contentCounts?.phases ?? (course.phases || []).length;
  const visibleLessonCount = (course.phases || []).reduce(
    (sum, p) => sum + (p.lessons || []).length,
    0
  );
  const lessonCount = course.contentCounts?.lessons ?? progress?.totalLessons ?? visibleLessonCount;
  const lessonLabel =
    lessonCount > 0
      ? `${lessonCount} ${lessonCount === 1 ? 'lesson' : 'lessons'}`
      : phaseCount > 0
        ? 'Lessons unlock on enrolment'
        : '0 lessons';
  const pct = progress ? Number(progress.progressPercent ?? progress.percent ?? 0) : 0;
  const totalLessons = progress?.requiredLessonsCount ?? progress?.totalLessons ?? lessonCount;
  const completedLessons = progress?.completedLessonsCount ?? 0;
  const durationLabel = course.estimatedDurationWeeks
    ? `${course.estimatedDurationWeeks} weeks`
    : course.estimatedDuration || '6 weeks';
  const statusKey =
    progress?.completionState && enrollment
      ? progress.completionState
      : enrollment
        ? enrollment.completionState || 'in_progress'
        : course.publicationStatus || 'published';

  return `
    <article class="course-card view-enter" style="animation-delay:${Math.min(index, 6) * 25}ms;">
      ${renderCourseThumbnailHtml(course, { height: '164px' })}
      <div class="course-card-body">
        <div style="display:flex; flex-direction:column; gap:8px;">
          <div class="meta-line">
            ${
              course.skill?.title
                ? `<span><strong>${escapeHtml(course.skill.title)}</strong></span>
                   <span class="meta-sep" aria-hidden="true">·</span>`
                : course.categoryName || course.skill?.category
                  ? `<span><strong>${escapeHtml(course.categoryName || course.skill?.category)}</strong></span>
                     <span class="meta-sep" aria-hidden="true">·</span>`
                  : ''
            }
            <span>${escapeHtml(course.difficulty || 'Beginner')}</span>
            <span class="meta-sep" aria-hidden="true">·</span>
            <span class="mono-num">${escapeHtml(durationLabel)}</span>
            <span class="meta-sep" aria-hidden="true">·</span>
            <span class="mono-num">${phaseCount} modules · ${lessonLabel}</span>
          </div>
          <h3 style="font-size:1.12rem;">
            <a href="/courses/${escapeHtml(course.slug)}" data-link style="color:var(--color-navy);">
              ${escapeHtml(course.title)}
            </a>
          </h3>
          <p class="line-clamp-2" style="font-size:14px; color:var(--color-text-secondary);">
            ${escapeHtml(course.description)}
          </p>
          <div class="meta-line" style="font-size:12.5px;">
            <span>By ${escapeHtml(course.authorName || 'Kord Curriculum Team')}</span>
            <span class="meta-sep" aria-hidden="true">·</span>
            <span class="mono-num">v${Number(course.version || 1)}</span>
          </div>
        </div>

        <div style="display:flex; flex-direction:column; gap:12px;">
          ${
            enrollment && progress
              ? renderProgressRail({
                  label: `Course progress (${completedLessons}/${totalLessons} lessons)`,
                  value: pct,
                  max: 100,
                  detail: `${pct}%`,
                })
              : ''
          }
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding-top:10px; border-top:1px solid var(--color-border); flex-wrap:wrap;">
            <div>${renderStatusBadge(statusKey)}</div>
            <a href="/courses/${escapeHtml(course.slug)}" data-link class="btn ${enrollment ? 'btn-primary' : 'btn-secondary'} btn-sm">
              ${enrollment ? 'Continue course' : 'Explore course'} ${icon('arrowRight', 14)}
            </a>
          </div>
        </div>
      </div>
    </article>
  `;
}

/**
 * @param {import('../types/kord.d.ts').Opportunity} opp
 * @param {{ showDetailsButton?: boolean; isSaved?: boolean }} [opts]
 */
export function renderOpportunityCard(opp, { showDetailsButton = true, isSaved = false } = {}) {
  const matched = opp.matchedSkills || [];
  const missing = opp.missingSkills || [];
  const matchPercent = Number(opp.matchPercent || 0);

  return `
    <article class="card card-interactive" style="display:flex; flex-direction:column; gap:14px;">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px; flex-wrap:wrap;">
        <div>
          <div class="meta-line" style="margin-bottom:4px;">
            <span>${escapeHtml(opp.organization)}</span>
            <span class="meta-sep" aria-hidden="true">·</span>
            <span>${escapeHtml(opp.opportunityType)}</span>
            <span class="meta-sep" aria-hidden="true">·</span>
            <span>${escapeHtml(opp.workMode)}</span>
          </div>
          <h3 style="font-size:1.1rem;">
            <a href="/opportunities/${escapeHtml(opp.id)}" data-link style="color:var(--color-navy);">
              ${escapeHtml(opp.title)}
            </a>
            ${opp.isSample ? '<span class="status-tag status-neutral" title="Sample listing">Sample</span>' : ''}
          </h3>
        </div>
        <div style="text-align:right; flex-shrink:0;">
          <div class="mono-num" style="font-size:1.35rem; font-weight:700; color:var(--color-navy); line-height:1;">${matchPercent}%</div>
          <div style="font-size:12px; font-weight:600; color:var(--color-blue); margin-top:4px;">${escapeHtml(opp.matchTier || 'Skill match')}</div>
        </div>
      </div>

      <p class="line-clamp-2" style="font-size:14px; color:var(--color-text-secondary);">${escapeHtml(opp.summary)}</p>

      ${renderProgressRail({
        label: 'Match strength',
        value: matchPercent,
        max: 100,
        detail: `${matchPercent}%`,
      })}

      <div style="display:flex; flex-direction:column; gap:6px; font-size:13px;">
        <div>
          <strong>Matched skills:</strong>
          ${
            matched.length > 0
              ? matched.map((m) => `${escapeHtml(m.title)} (${escapeHtml(m.label || m.level)})`).join(', ')
              : '<span style="color:var(--color-text-muted);">None yet — declare or practise required skills</span>'
          }
        </div>
        ${
          missing.length > 0
            ? `<div>
                <strong>Missing skills:</strong>
                <span style="color:var(--color-text-muted);">${missing.map((m) => escapeHtml(m.title)).join(', ')}</span>
              </div>`
            : `<div style="color:var(--color-green); font-weight:600;">All required skills covered in your profile</div>`
        }
      </div>

      <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding-top:10px; border-top:1px solid var(--color-border); flex-wrap:wrap;">
        <span style="font-size:13px; color:var(--color-text-muted);">${escapeHtml(opp.location)}</span>
        <div style="display:flex; gap:8px; align-items:center;">
          <button type="button" class="btn btn-ghost btn-sm" data-save-opp="${escapeHtml(opp.id)}" aria-pressed="${isSaved}">
            ${isSaved ? 'Saved' : 'Save'}
          </button>
          ${
            showDetailsButton
              ? `<a href="/opportunities/${escapeHtml(opp.id)}" data-link class="btn btn-primary btn-sm">
                  View role &amp; match ${icon('arrowRight', 14)}
                </a>`
              : ''
          }
        </div>
      </div>
    </article>
  `;
}

/**
 * @param {{ title: string; message: string; actionHtml?: string }} params
 */
export function renderEmptyState({ title, message, actionHtml = '' }) {
  return `
    <div class="state-box">
      <h3 style="font-size:1.05rem;">${escapeHtml(title)}</h3>
      <p>${escapeHtml(message)}</p>
      ${actionHtml}
    </div>
  `;
}

/**
 * @param {{ title?: string; message?: string; retryAction?: boolean }} params
 */
export function renderErrorState({ title = 'Unable to load view', message, retryAction = false }) {
  return `
    <div class="state-box" style="background:var(--color-red-bg); border-color:var(--color-red-border);">
      <div style="color:var(--color-red);">${icon('alert', 22)}</div>
      <h3 style="color:var(--color-red); font-size:1.05rem;">${escapeHtml(title)}</h3>
      <p>${escapeHtml(message || 'Please try again.')}</p>
      ${retryAction ? `<button type="button" class="btn btn-secondary btn-sm" data-retry>Try again</button>` : ''}
    </div>
  `;
}

export function renderLoadingState(label = 'Loading workspace…') {
  return `
    <div class="state-box" role="status" aria-live="polite">
      <p style="font-weight:500;">${escapeHtml(label)}</p>
    </div>
  `;
}
