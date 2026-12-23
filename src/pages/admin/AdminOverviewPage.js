import { getAdminOverviewStats } from '../../lib/repositories/adminOverviewRepository.js';
import { escapeHtml } from '../../lib/formatters.js';
import { buildUserGreeting } from '../../lib/greeting.js';
import { renderAdminLayout } from '../../components/AdminLayout.js';

/** @param {number | null | undefined} value */
function kpi(value) {
  return typeof value === 'number' ? String(value) : '—';
}

/**
 * @param {import('../../types/kord.d.ts').RouteContext} ctx
 * @returns {Promise<import('../../types/kord.d.ts').PageView>}
 */
export async function renderAdminOverviewPage({ session, currentPath, supabaseClient }) {
  const [statsResult, greetingInfo] = await Promise.all([
    getAdminOverviewStats(supabaseClient).catch(() => ({
      stats: /** @type {Record<string, number | null>} */ ({}),
      failures: ['all'],
    })),
    buildUserGreeting(session?.user).catch(() => ({ text: 'Admin overview' })),
  ]);
  const { stats, failures } = statsResult;

  const pendingChallenges = stats.pendingChallenges ?? null;
  const pendingWritten = stats.pendingWritten ?? null;
  const totalPending =
    pendingChallenges === null && pendingWritten === null
      ? null
      : (pendingChallenges || 0) + (pendingWritten || 0);
  const archivedSkillsCount =
    typeof stats.skillsTotal === 'number' && typeof stats.skillsActive === 'number'
      ? stats.skillsTotal - stats.skillsActive
      : null;
  const archivedCoursesCount =
    typeof stats.coursesTotal === 'number' && typeof stats.coursesNonArchived === 'number'
      ? stats.coursesTotal - stats.coursesNonArchived
      : null;

  const innerHtml = `
    <div class="page-header">
      <div>
        <h1 class="page-title">${escapeHtml(greetingInfo.text)}</h1>
        <p class="page-subtitle">Manage categories, multi-course pathways, visual JSON lesson blocks, 10-format assessments, and learner reviews.</p>
      </div>
      <a href="/admin/submissions" data-link class="btn btn-primary btn-sm">Review pending queue (${kpi(totalPending)})</a>
    </div>

    ${failures.length > 0 ? `<div class="card" role="alert" style="margin-bottom:16px;"><p style="margin:0;font-size:14px;">Some overview counts could not be loaded (${failures.length} of 11). The rest of the console is unaffected — refresh to retry.</p></div>` : ''}

    <div class="kpi-strip" style="margin-bottom:24px;">
      <div class="kpi-box">
        <div class="kpi-label">Pending reviews</div>
        <div class="kpi-value mono-num">${kpi(totalPending)}</div>
        <div class="kpi-meta">${kpi(pendingChallenges)} challenges · ${kpi(pendingWritten)} written exams</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Skills &amp; categories</div>
        <div class="kpi-value mono-num">${kpi(stats.skillsActive)}</div>
        <div class="kpi-meta">Across ${kpi(stats.categories)} categories${archivedSkillsCount ? ` · ${archivedSkillsCount} archived legacy` : ''}</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Courses &amp; assessments</div>
        <div class="kpi-value mono-num">${kpi(stats.coursesPublished)}</div>
        <div class="kpi-meta">${kpi(stats.coursesNonArchived)} total courses · ${kpi(stats.quizzesNonArchived)} assessments${archivedCoursesCount ? ` · ${archivedCoursesCount} archived legacy` : ''}</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Opportunities</div>
        <div class="kpi-value mono-num">${kpi(stats.opportunities)}</div>
        <div class="kpi-meta">${kpi(stats.learners)} registered learners</div>
      </div>
    </div>

    <div class="lab-grid-2">
      <div class="card">
        <h2 style="font-size:1.15rem; margin-bottom:8px;">Challenge &amp; Written Exam Reviews</h2>
        <p style="font-size:14px; color:var(--color-text-secondary); margin-bottom:16px;">
          Score practical submissions with rubric sliders and grade short-answer or long-form assessment items. Parent skills verify once all published courses for that skill are completed.
        </p>
        <a href="/admin/submissions" data-link class="btn btn-secondary btn-sm">Open review queue →</a>
      </div>

      <div class="card">
        <h2 style="font-size:1.15rem; margin-bottom:8px;">Course Engine, Lessons &amp; Assessments</h2>
        <p style="font-size:14px; color:var(--color-text-secondary); margin-bottom:16px;">
          Add dynamic categories and skills, structure multi-phase courses, author JSON block lessons with validated YouTube videos, and manage 10-format assessments.
        </p>
        <div style="display:flex; gap:10px; flex-wrap:wrap;">
          <a href="/admin/content" data-link class="btn btn-secondary btn-sm">Courses &amp; Lessons</a>
          <a href="/admin/quizzes" data-link class="btn btn-secondary btn-sm">Assessments</a>
          <a href="/admin/opportunities" data-link class="btn btn-secondary btn-sm">Opportunities</a>
          <a href="/admin/governance" data-link class="btn btn-secondary btn-sm">Governance &amp; Audit</a>
        </div>
      </div>
    </div>
  `;

  return {
    html: renderAdminLayout({ currentPath, innerHtml }),
    bind() {},
  };
}
