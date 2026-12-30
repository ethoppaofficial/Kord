/**
 * Page module: LandingPage.js. Exports: renderLandingPage.
 * Full documentation: docs/codebase/01-PAGES-AND-ROUTES.md
 */
import { escapeHtml } from '../../lib/formatters.js';
import { icon } from '../../lib/icons.js';
import { renderSkillCoverHtml } from '../../lib/skillCovers.js';

const STAGES = [
  {
    key: 'learning',
    title: '1. Learning',
    summary: 'Complete structured modules and practical exercises at your own pace.',
    previewTitle: 'Activity: Guided Practical Exercise',
    previewDetail: 'Structured module notes · Practical application · Progress autosaved',
    level: 'Practising',
  },
  {
    key: 'understanding',
    title: '2. Understanding',
    summary: 'Pass module assessments and skill checks with explanations after grading.',
    previewTitle: 'Assessment: Verified Skill Check',
    previewDetail: 'Timed knowledge check · Explanations unlocked after submission',
    level: 'Demonstrated',
  },
  {
    key: 'demonstrating',
    title: '3. Demonstrating',
    summary: 'Submit real artifacts reviewed against a transparent rubric to earn Verified status.',
    previewTitle: 'Capstone: Applied Evidence Portfolio',
    previewDetail: 'Rubric-evaluated deliverable · Reviewer feedback · Skill verified',
    level: 'Verified',
  },
];

const FEATURED_PREVIEWS = [
  {
    category: 'Structured Study',
    level: 'Foundations',
    hours: 'Module Flow',
    title: 'Self-Contained Instructional Modules',
    summary: 'Work through connected explanations, worked demonstrations, practical exercises, and concise summaries in one focused reader.',
  },
  {
    category: 'Knowledge Verification',
    level: 'Multi-Format',
    hours: 'Graded Checks',
    title: 'Timed Assessments & Skill Checks',
    summary: 'Confirm conceptual mastery with scenario-based questions, automated scoring, and post-submission answer explanations.',
  },
  {
    category: 'Applied Proof',
    level: 'Rubric-Reviewed',
    hours: 'Portfolio Ready',
    title: 'Practical Deliverables & Feedback',
    summary: 'Submit files, repositories, or written briefs evaluated against structured criteria to unlock Verified competency status.',
  },
];

/**
 * @param {{ session: import('../../types/kord.d.ts').AuthSession | null }} params
 * @returns {Promise<import('../../types/kord.d.ts').PageView>}
 */
export async function renderLandingPage({ session }) {
  const isSignedIn = Boolean(session?.user);

  return {
    html: `
      <section class="hero-grid">
        <div style="display:flex; flex-direction:column; gap:18px;">
          <div style="font-size:13px; font-weight:600; color:var(--color-blue);">
            Learn · Practise · Demonstrate
          </div>

          <h1 class="display-headline">Build evidence, not just intentions.</h1>

          <p style="font-size:1.05rem; color:var(--color-text-secondary); max-width:56ch;">
            Kord turns structured learning into verifiable proof. Sign in or create an account to unlock focused skill roadmaps, pass secure quizzes, submit challenge work, and match with real opportunities.
          </p>

          <div style="display:flex; gap:12px; flex-wrap:wrap; align-items:center;">
            ${
              isSignedIn
                ? `
                  <a href="/dashboard" data-link class="btn btn-primary btn-lg">
                    Open your dashboard ${icon('arrowRight', 18)}
                  </a>
                  <a href="/explore" data-link class="btn btn-secondary btn-lg">
                    Explore skill roadmaps
                  </a>
                `
                : `
                  <a href="/signup" data-link class="btn btn-primary btn-lg">
                    Create free account ${icon('arrowRight', 18)}
                  </a>
                  <a href="/login" data-link class="btn btn-secondary btn-lg">
                    Sign in to unlock catalog
                  </a>
                `
            }
          </div>

          <p style="font-size:13px; color:var(--color-text-muted);">
            ${isSignedIn ? 'Your workspace is unlocked and ready.' : 'Sign in or register first to explore skills and opportunities.'}
          </p>
        </div>

        <aside class="card-navy" style="display:flex; flex-direction:column; gap:14px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <span style="font-size:12px; font-weight:600; color:var(--color-hero-kicker);">3-Stage Proof Engine</span>
            <span style="font-size:12px; color:var(--color-hero-muted);">Select a stage</span>
          </div>

          <div style="display:flex; flex-direction:column; gap:8px;" id="hero-stage-list">
            ${STAGES.map(
              (st, idx) => `
              <button type="button" class="stage-btn ${idx === 2 ? 'is-active' : ''}" data-stage-btn="${st.key}">
                <div style="font-weight:700; font-size:14px;">${escapeHtml(st.title)}</div>
                <div style="font-size:13px; opacity:0.9; margin-top:2px;">${escapeHtml(st.summary)}</div>
              </button>
            `
            ).join('')}
          </div>

          <div id="hero-stage-preview" class="pop-in" style="padding:14px; border-radius:var(--radius-md); background:var(--color-hero-surface); border:1px solid var(--color-hero-surface-border);">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px;">
              <span style="font-size:12px; color:var(--color-hero-kicker); font-weight:600;">Resulting evidence</span>
              <span style="font-size:12px; color:var(--color-hero-positive); font-weight:600;" id="hero-stage-level">Verified</span>
            </div>
            <div style="font-size:14px; font-weight:700; color:var(--color-text-inverse);" id="hero-stage-title">${escapeHtml(STAGES[2].previewTitle)}</div>
            <div style="font-size:12px; color:var(--color-hero-muted); margin-top:3px;" id="hero-stage-detail">${escapeHtml(STAGES[2].previewDetail)}</div>
          </div>
        </aside>
      </section>

      <section style="margin-top:36px; padding-top:32px; border-top:1px solid var(--color-border);">
        <div class="page-header">
          <div>
            <h2 style="font-size:var(--text-section); font-weight:700;">How Kord tracks your mastery</h2>
            <p class="page-subtitle">Each skill track combines guided practice, secure knowledge checks, and rubric-reviewed proof.</p>
          </div>
          <a href="${isSignedIn ? '/explore' : '/signup'}" data-link class="btn btn-secondary btn-sm">
            ${isSignedIn ? 'Open full catalog' : 'Sign up to explore'}
          </a>
        </div>

        <div class="lab-grid-3">
          ${FEATURED_PREVIEWS.map(
            (item) => `
            <article class="skill-card">
              ${renderSkillCoverHtml(item)}
              <div class="skill-card-body">
                <div style="display:flex; flex-direction:column; gap:8px;">
                  <div class="meta-line">
                    <span>${escapeHtml(item.category)}</span>
                    <span class="meta-sep" aria-hidden="true">·</span>
                    <span>${escapeHtml(item.level)}</span>
                    <span class="meta-sep" aria-hidden="true">·</span>
                    <span class="mono-num">${escapeHtml(item.hours)}</span>
                  </div>
                  <h3 style="font-size:1.1rem;">${escapeHtml(item.title)}</h3>
                  <p class="line-clamp-2" style="font-size:14px; color:var(--color-text-secondary);">${escapeHtml(item.summary)}</p>
                </div>
                <div style="display:flex; flex-direction:column; gap:12px;">
                  <div style="font-size:12px; color:var(--color-text-muted);">Guided lessons · Skill check · Practical rubric</div>
                  <a href="${isSignedIn ? '/explore' : '/login'}" data-link class="btn btn-secondary btn-sm">
                    ${isSignedIn ? 'Open roadmap' : 'Sign in to start'} ${icon('arrowRight', 14)}
                  </a>
                </div>
              </div>
            </article>
          `
          ).join('')}
        </div>
      </section>
    `,
    /** @param {HTMLElement} root */
    bind(root) {
      const titleEl = root.querySelector('#hero-stage-title');
      const detailEl = root.querySelector('#hero-stage-detail');
      const levelEl = root.querySelector('#hero-stage-level');
      const previewEl = /** @type {HTMLElement | null} */ (root.querySelector('#hero-stage-preview'));

      root.querySelectorAll('[data-stage-btn]').forEach((node) => {
        const btn = /** @type {HTMLElement} */ (node);
        btn.addEventListener('click', () => {
          const stage = STAGES.find((s) => s.key === btn.dataset.stageBtn);
          if (!stage) return;
          root.querySelectorAll('[data-stage-btn]').forEach((b) => b.classList.toggle('is-active', b === btn));
          if (titleEl) titleEl.textContent = stage.previewTitle;
          if (detailEl) detailEl.textContent = stage.previewDetail;
          if (levelEl) levelEl.textContent = stage.level;
          if (previewEl) {
            previewEl.classList.remove('pop-in');
            void previewEl.offsetWidth;
            previewEl.classList.add('pop-in');
          }
        });
      });
    },
  };
}
