/**
 * Page module: MySkillsPage.js. Exports: renderMySkillsPage.
 * Full documentation: docs/codebase/01-PAGES-AND-ROUTES.md
 */
import {
  listSkills,
  listAllCourses,
  listArchivedLearnerHistory,
} from '../../lib/repositories/contentRepository.js';
import {
  getCourseEnrollments,
  getLessonProgress,
  getActivityProgress,
} from '../../lib/repositories/progressRepository.js';
import { getUserAllQuizAttempts } from '../../lib/repositories/quizRepository.js';
import { getUserSubmissions } from '../../lib/repositories/submissionRepository.js';
import { getLearnerCourseAssignmentSubmissions } from '../../lib/repositories/lessonAssignmentRepository.js';
import { getUserSkills, declareUserSkill } from '../../lib/repositories/skillsRepository.js';
import { computeCourseProgress, computeOverallSkillCourseProgress } from '../../lib/progressionEngine.js';
import { renderCourseThumbnailHtml } from '../../lib/courseThumbnails.js';
import { PROGRESSION_LADDER, PROGRESSION_WEIGHT } from '../../lib/constants.js';
import { escapeHtml, formatDate } from '../../lib/formatters.js';
import { renderStatusBadge, renderEmptyState, renderProgressRail } from '../../components/Common.js';
import { showToast } from '../../components/Toast.js';

/**
 * @param {import('../../types/kord.d.ts').RouteContext} ctx
 * @returns {Promise<import('../../types/kord.d.ts').PageView>}
 */
export async function renderMySkillsPage({ session, rerender, supabaseClient }) {
  if (!session?.user) {
    return { html: '', bind() {} };
  }
  const userId = session.user.id;
  const [
    skills,
    allCourses,
    enrollments,
    lessonProgress,
    activityProgress,
    quizAttempts,
    submissions,
    userSkills,
    archivedHistory,
  ] = await Promise.all([
    listSkills({ client: supabaseClient }),
    // SEC-03: metadata + counts only; denominators come from contentCounts.
    listAllCourses({ includeDrafts: false, client: supabaseClient }),
    getCourseEnrollments(userId, supabaseClient),
    getLessonProgress(userId, undefined, supabaseClient),
    getActivityProgress(userId, null, supabaseClient),
    getUserAllQuizAttempts(userId, supabaseClient),
    getUserSubmissions(userId, null, supabaseClient),
    getUserSkills(userId, supabaseClient),
    listArchivedLearnerHistory(userId, supabaseClient),
  ]);

  /** @type {Map<string, import('../../types/kord.d.ts').LessonAssignmentSubmission[]>} */
  const assignmentSubmissionsByCourseId = new Map(
    await Promise.all(
      enrollments
        .filter((e) => allCourses.some((c) => c.id === e.courseId))
        .map(async (e) =>
          /** @type {[string, import('../../types/kord.d.ts').LessonAssignmentSubmission[]]} */ ([
            e.courseId,
            await getLearnerCourseAssignmentSubmissions(e.courseId, userId, supabaseClient),
          ])
        )
    )
  );

  /** @type {Record<string, import('../../types/kord.d.ts').CourseProgressSummary>} */
  const courseProgressById = {};
  allCourses.forEach((course) => {
    const enr = enrollments.find((e) => e.courseId === course.id) || null;
    courseProgressById[course.id] = computeCourseProgress({
      course,
      lessonProgress: lessonProgress.filter((lp) => lp.courseId === course.id),
      activityProgress: activityProgress.filter((ap) => ap.courseId === course.id),
      assessments: [],
      quizAttempts,
      challenges: [],
      submissions,
      lessonAssignmentSubmissions: assignmentSubmissionsByCourseId.get(course.id) || [],
      enrollment: enr,
    });
  });

  const activeCourseIds = new Set(allCourses.map((c) => c.id));
  const activeSkillIds = new Set(skills.map((s) => s.id));
  const activeEnrollments = enrollments.filter((e) => activeCourseIds.has(e.courseId));
  const activeUserSkills = userSkills.filter((us) => activeSkillIds.has(us.skillId));

  const userSkillById = new Map(activeUserSkills.map((us) => [us.skillId, us]));
  const undeclaredSkills = skills.filter((s) => !userSkillById.has(s.id));

  return {
    html: `
      <div class="page-header">
        <div>
          <h1 class="page-title">My Learning &amp; Skill Progression</h1>
          <p class="page-subtitle">Track individual course progress, practical activity completion, and how approved capstones elevate your skills to Verified.</p>
        </div>
        <a href="/explore" data-link class="btn btn-primary btn-sm">Explore skills</a>
      </div>

      <section class="card" style="margin-bottom:24px;">
        <h2 style="font-size:1rem; margin-bottom:12px;">How skill levels are earned</h2>
        <div class="kpi-strip">
          ${PROGRESSION_LADDER.map(
            (step) => `
            <div class="kpi-box" style="padding:14px;">
              <div style="margin-bottom:6px;">${renderStatusBadge(step.key)}</div>
              <div style="font-size:13px; color:var(--color-text-secondary);">${escapeHtml(step.hint)}</div>
            </div>
          `
          ).join('')}
        </div>
      </section>

      <!-- Active Course Enrollments -->
      <section style="margin-bottom:28px;">
        <h2 class="section-heading">Enrolled courses (${activeEnrollments.length})</h2>
        ${
          activeEnrollments.length > 0
            ? `
          <div class="lab-grid-2">
            ${activeEnrollments
              .map((enr) => {
                const course = allCourses.find((c) => c.id === enr.courseId);
                if (!course) return '';
                const prog = courseProgressById[course.id];
                const skill = skills.find((s) => s.id === course.skillId);
                const statusKey =
                  enr.status === 'paused'
                    ? 'paused'
                    : prog.completionState || enr.completionState || enr.status;
                return `
                  <article class="course-card">
                    ${renderCourseThumbnailHtml(course, { height: '132px' })}
                    <div class="course-card-body">
                      <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; flex-wrap:wrap;">
                        <div>
                          <div class="meta-line" style="margin-bottom:2px;">
                            <span>${skill?.slug ? `<a href="/skills/${escapeHtml(skill.slug)}" data-link style="color:var(--color-text-secondary); font-weight:600;">${escapeHtml(skill.title)}</a>` : escapeHtml(skill?.title || 'Skill Pathway')}</span>
                            <span class="meta-sep" aria-hidden="true">·</span>
                            <span>${escapeHtml(course.difficulty)}</span>
                            <span class="meta-sep" aria-hidden="true">·</span>
                            <span class="mono-num">v${Number(course.version || 1)}</span>
                          </div>
                          <a href="/courses/${escapeHtml(course.slug)}" data-link style="font-size:1.05rem; font-weight:700; color:var(--color-navy);">
                            ${escapeHtml(course.title)}
                          </a>
                          <div style="font-size:12px; color:var(--color-text-muted); margin-top:2px;">
                            By ${escapeHtml(course.authorName || 'Kord Curriculum Studio')}
                          </div>
                        </div>
                        ${renderStatusBadge(statusKey)}
                      </div>

                      ${renderProgressRail({
                        label: `${prog.completedLessonsCount}/${prog.requiredLessonsCount} lessons · ${prog.completedActivitiesCount}/${prog.requiredActivitiesCount} activities · ${prog.passedAssessmentsCount}/${prog.assessmentsCount} checks`,
                        value: prog.progressPercent,
                        max: 100,
                        detail: `${prog.progressPercent}%`,
                      })}

                      <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; font-size:12.5px; color:var(--color-text-muted); flex-wrap:wrap;">
                        <span>${enr.status === 'paused' ? 'Enrolment paused — resume the course to unlock its content again' : prog.isCompleted ? 'Completed' : prog.completionState === 'awaiting_practical_assessment' ? 'Instructional work done · Submit/await capstone review' : `Est. target: ${formatDate(prog.projectedCompletionAt)}`}</span>
                        <a href="/courses/${escapeHtml(course.slug)}" data-link class="btn btn-secondary btn-sm">${enr.status === 'paused' ? 'Resume course →' : 'Continue course →'}</a>
                      </div>
                    </div>
                  </article>
                `;
              })
              .join('')}
          </div>
        `
            : renderEmptyState({
                title: 'No courses enrolled yet',
                message: 'Browse skills in Explore and enroll in individual courses to start building verified mastery.',
                actionHtml: `<a href="/explore" data-link class="btn btn-primary btn-sm">Browse skills</a>`,
              })
        }
      </section>

      <div class="lab-split">
        <section>
          <h2 class="section-heading">Your tracked skills (${activeUserSkills.length})</h2>
          ${
            activeUserSkills.length > 0
              ? `
            <div style="display:flex; flex-direction:column; gap:14px;">
              ${activeUserSkills
                .map((us) => {
                  const skill = skills.find((s) => s.id === us.skillId);
                  if (!skill) return '';
                  const skillCourses = allCourses.filter(
                    (c) => c.skillId === skill.id || (c.associatedSkillIds || []).includes(skill.id)
                  );
                  const overall = computeOverallSkillCourseProgress({
                    publishedCourses: skillCourses,
                    courseProgressById,
                  });
                  const weightMap = /** @type {Record<string, number>} */ (PROGRESSION_WEIGHT);
                  const pct = Math.round((weightMap[us.level] || 0.3) * 100);
                  return `
                    <article class="card pop-in" style="display:flex; flex-direction:column; gap:12px;">
                      <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px; flex-wrap:wrap;">
                        <div>
                          <div class="meta-line" style="margin-bottom:4px;">
                            <span>${escapeHtml(skill.category)}</span>
                            <span class="meta-sep" aria-hidden="true">·</span>
                            <span>${overall.completedCoursesCount}/${overall.totalPublishedCourses} courses completed</span>
                            <span class="meta-sep" aria-hidden="true">·</span>
                            <span>Updated ${formatDate(us.updatedAt)}</span>
                          </div>
                          <a href="/skills/${escapeHtml(skill.slug)}" data-link style="font-size:1.1rem; font-weight:700; color:var(--color-navy);">
                            ${escapeHtml(skill.title)}
                          </a>
                          <p class="line-clamp-2" style="font-size:13px; color:var(--color-text-secondary); margin-top:4px;">${escapeHtml(skill.summary)}</p>
                        </div>
                        ${renderStatusBadge(us.level)}
                      </div>

                      ${renderProgressRail({
                        label: 'Skill mastery progression',
                        value: pct,
                        max: 100,
                        detail: `${pct}%`,
                      })}

                      <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                        <a href="/skills/${escapeHtml(skill.slug)}" data-link class="btn btn-secondary btn-sm">Open skill hub</a>
                      </div>
                    </article>
                  `;
                })
                .join('')}
            </div>
          `
              : renderEmptyState({
                  title: 'No skills declared yet',
                  message: 'Declare a skill on the right or enroll in a course to begin building evidence.',
                })
          }
        </section>

        <aside class="card-workspace">
          <h2 style="font-size:1.05rem; margin-bottom:8px;">Declare a skill</h2>
          <p style="font-size:13px; color:var(--color-text-secondary); margin-bottom:14px;">
            Declaring adds a skill at <strong>Declared</strong> level so you can track opportunity readiness while completing its courses.
          </p>
          ${
            undeclaredSkills.length > 0
              ? `
            <form id="declare-skill-form" class="form-stack">
              <div class="field">
                <label class="field-label" for="declare-select">Select skill</label>
                <select class="select" id="declare-select" name="skillId">
                  ${undeclaredSkills
                    .map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.title)} (${escapeHtml(s.category)})</option>`)
                    .join('')}
                </select>
              </div>
              <button type="submit" class="btn btn-primary">Declare skill</button>
            </form>
          `
              : skills.length === 0
                ? '<p style="font-size:13px; color:var(--color-text-muted);">No published skills are available in the catalog yet.</p>'
                : '<p style="font-size:13px; color:var(--color-green); font-weight:600;">All catalog skills are already in your profile.</p>'
          }
        </aside>
      </div>

      ${
        (archivedHistory.archivedCourses || []).length > 0 || (archivedHistory.archivedSkillLevels || []).length > 0
          ? `
        <section class="card" aria-labelledby="archived-history-heading" style="margin-top:28px;">
          <h2 id="archived-history-heading" class="section-heading" style="margin-bottom:6px;">Archived Learning History</h2>
          <p style="font-size:13px; color:var(--color-text-muted); margin-bottom:16px;">
            Historical course enrollments, completions, and skill levels from retired curriculum remain preserved here read-only.
          </p>
          <div class="lab-grid-2">
            ${
              (archivedHistory.archivedCourses || []).length > 0
                ? `
              <div>
                <h3 style="font-size:14px; margin:0 0 8px;">Legacy Courses (${archivedHistory.archivedCourses.length})</h3>
                <div class="divider-list">
                  ${archivedHistory.archivedCourses
                    .map(
                      (c) => `
                    <div class="divider-row">
                      <div>
                        <div style="font-weight:600; color:var(--color-navy);">${escapeHtml(c.title)}</div>
                        <div style="font-size:12px; color:var(--color-text-muted);">
                          ${escapeHtml(c.skillTitle || 'Legacy Skill')} · ${escapeHtml(c.difficulty)}
                          ${c.completedAt ? ` · Completed ${formatDate(c.completedAt)}` : ''}
                        </div>
                      </div>
                      <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
                        ${renderStatusBadge(c.completionState || c.status)}
                        ${renderStatusBadge('archived')}
                      </div>
                    </div>
                  `
                    )
                    .join('')}
                </div>
              </div>
            `
                : ''
            }
            ${
              (archivedHistory.archivedSkillLevels || []).length > 0
                ? `
              <div>
                <h3 style="font-size:14px; margin:0 0 8px;">Legacy Skill Records (${archivedHistory.archivedSkillLevels.length})</h3>
                <div class="divider-list">
                  ${archivedHistory.archivedSkillLevels
                    .map(
                      (s) => `
                    <div class="divider-row">
                      <div>
                        <div style="font-weight:600; color:var(--color-navy);">${escapeHtml(s.title)}</div>
                        <div style="font-size:12px; color:var(--color-text-muted);">
                          ${escapeHtml(s.category || 'Legacy Competency')} · Updated ${formatDate(s.updatedAt)}
                        </div>
                      </div>
                      <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
                        ${renderStatusBadge(s.level)}
                        ${renderStatusBadge('archived')}
                      </div>
                    </div>
                  `
                    )
                    .join('')}
                </div>
              </div>
            `
                : ''
            }
          </div>
        </section>
      `
          : ''
      }
    `,
    /** @param {HTMLElement} root */
    bind(root) {
      root.querySelector('#declare-skill-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const form = /** @type {HTMLFormElement | null} */ (e.currentTarget);
        const btn = /** @type {HTMLButtonElement | null} */ (form?.querySelector('button[type="submit"]') || null);
        if (btn?.disabled) return;
        if (btn) btn.disabled = true;
        const selectEl = /** @type {HTMLSelectElement | null} */ (root.querySelector('#declare-select'));
        const skillId = selectEl?.value || '';
        try {
          await declareUserSkill(userId, skillId, supabaseClient);
          showToast('Skill declared! Enroll in its courses to advance your level.', 'success');
          rerender({ silent: true });
        } catch (err) {
          if (btn) btn.disabled = false;
          showToast(err instanceof Error && err.message ? err.message : 'Unable to declare skill.', 'error');
        }
      });
    },
  };
}
