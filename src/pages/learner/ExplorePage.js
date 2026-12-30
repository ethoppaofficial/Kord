/**
 * Page module: ExplorePage.js. Exports: renderExplorePage.
 * Full documentation: docs/codebase/01-PAGES-AND-ROUTES.md
 */
import {
  listCategories,
  listSkills,
  listAllCourses,
} from '../../lib/repositories/contentRepository.js';
import {
  getCourseEnrollments,
  getLessonProgress,
  getActivityProgress,
} from '../../lib/repositories/progressRepository.js';
import { getUserAllQuizAttempts } from '../../lib/repositories/quizRepository.js';
import { getUserSubmissions } from '../../lib/repositories/submissionRepository.js';
import { getLearnerCourseAssignmentSubmissions } from '../../lib/repositories/lessonAssignmentRepository.js';
import { getUserSkills } from '../../lib/repositories/skillsRepository.js';
import { SKILL_LEVELS } from '../../lib/constants.js';
import { computeCourseProgress, computeOverallSkillCourseProgress } from '../../lib/progressionEngine.js';
import { escapeHtml } from '../../lib/formatters.js';
import { renderSkillCard, renderEmptyState } from '../../components/Common.js';

/**
 * @param {import('../../types/kord.d.ts').RouteContext} ctx
 * @returns {Promise<import('../../types/kord.d.ts').PageView>}
 */
export async function renderExplorePage({ session, supabaseClient }) {
  if (!session?.user) {
    return { html: '', bind() {} };
  }
  let filterState = {
    search: '',
    category: 'All',
    level: 'All',
    courseFilter: 'all',
  };

  const userId = session.user.id;
  const [
    categories,
    skills,
    allCourses,
    enrollments,
    lessonProgress,
    activityProgress,
    quizAttempts,
    submissions,
    userSkills,
  ] = await Promise.all([
    listCategories(supabaseClient),
    listSkills({ client: supabaseClient }),
    // SEC-03: metadata + counts only; no all-quizzes/all-challenges scan.
    listAllCourses({ includeDrafts: false, client: supabaseClient }),
    getCourseEnrollments(userId, supabaseClient),
    getLessonProgress(userId, undefined, supabaseClient),
    getActivityProgress(userId, null, supabaseClient),
    getUserAllQuizAttempts(userId, supabaseClient),
    getUserSubmissions(userId, null, supabaseClient),
    getUserSkills(userId, supabaseClient),
  ]);

  const userSkillById = new Map(userSkills.map((us) => [us.skillId, us]));
  /** @type {Map<string, import('../../types/kord.d.ts').Course[]>} */
  const coursesBySkill = new Map();
  /** @type {Record<string, import('../../types/kord.d.ts').CourseProgressSummary>} */
  const courseProgressById = {};
  const enrollmentByCourseId = new Map(enrollments.map((e) => [e.courseId, e]));
  // Own assignment submissions are the numerator for the counts denominator.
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

  allCourses.forEach((course) => {
    const linkedIds = /** @type {string[]} */ (
      Array.from(new Set([course.skillId, ...(course.associatedSkillIds || [])].filter(Boolean)))
    );
    linkedIds.forEach((sid) => {
      const list = coursesBySkill.get(sid) || [];
      list.push(course);
      coursesBySkill.set(sid, list);
    });

    const enr = enrollmentByCourseId.get(course.id) || null;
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

  const categoryById = new Map(categories.map((category) => [String(category.id), category]));
  const categoryBySlug = new Map(categories.map((category) => [String(category.slug || '').toLowerCase(), category]));
  const categoryByName = new Map(categories.map((category) => [String(category.name || '').toLowerCase(), category]));

  /** @param {(import('../../types/kord.d.ts').Skill & { category_id?: string | null }) | null | undefined} skill */
  function getSkillCategory(skill) {
    if (!skill) return null;

    const categoryId = String(skill.categoryId || skill.category_id || '').trim();
    if (categoryId && categoryById.has(categoryId)) return categoryById.get(categoryId) || null;

    const directCategoryName = String(skill.categoryName || skill.category || '').trim().toLowerCase();
    if (directCategoryName) {
      return categoryBySlug.get(directCategoryName) || categoryByName.get(directCategoryName) || null;
    }

    return null;
  }

  function applyFilters() {
    const q = filterState.search.trim().toLowerCase();
    return skills.filter((skill) => {
      const category = getSkillCategory(skill);
      if (filterState.category !== 'All' && (!category || category.id !== filterState.category)) return false;
      if (filterState.level !== 'All' && skill.level !== filterState.level) return false;

      const skillCourses = coursesBySkill.get(skill.id) || [];
      if (filterState.courseFilter === 'with_courses' && skillCourses.length === 0) return false;
      if (filterState.courseFilter === 'no_courses' && skillCourses.length > 0) return false;

      if (q) {
        const linkedCourseText = skillCourses
          .map((course) => `${course.title || ''} ${course.description || ''}`)
          .join(' ');
        const matchesText = `${skill.title || ''} ${skill.summary || ''} ${skill.category || ''} ${category?.name || ''} ${category?.description || ''} ${linkedCourseText}`
          .toLowerCase()
          .includes(q);
        if (!matchesText) return false;
      }

      return true;
    });
  }

  /** @param {import('../../types/kord.d.ts').Skill[]} filtered */
  function renderCards(filtered) {
    const q = filterState.search.trim().toLowerCase();

    const categoryList = filterState.category === 'All'
      ? categories.slice().sort((a, b) => (a.position || 0) - (b.position || 0))
      : categories.filter((category) => category.id === filterState.category);

    /**
     * @param {import('../../types/kord.d.ts').Skill} skill
     * @param {number} index
     */
    const buildSkillCard = (skill, index) => {
      const skillCourses = coursesBySkill.get(skill.id) || [];
      const overall = computeOverallSkillCourseProgress({
        publishedCourses: skillCourses,
        courseProgressById,
      });
      const us = userSkillById.get(skill.id);

      const matchedCourseTitles = q
        ? skillCourses
            .filter((course) => `${course.title || ''} ${course.description || ''}`.toLowerCase().includes(q))
            .map((course) => course.title)
        : [];

      return renderSkillCard(skill, {
        index,
        completedCoursesCount: overall.completedCoursesCount,
        totalCoursesCount: skillCourses.length,
        averageCoursePct: overall.averagePercent,
        userLevel: us?.level || null,
        matchedCourseTitles,
      });
    };

    const sections = categoryList.map((category) => {
      const categorySkills = filtered.filter((skill) => getSkillCategory(skill)?.id === category.id);
      if (categorySkills.length === 0) return '';

      return `
        <section class="card" style="padding:18px; margin-bottom:24px;">
          <header style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px; margin-bottom:18px; flex-wrap:wrap;">
            <div>
              <h2 class="section-heading" style="margin:0 0 5px;">${escapeHtml(category.name)}</h2>
              ${category.description ? `<p style="font-size:13px; color:var(--color-text-muted); margin:0;">${escapeHtml(category.description)}</p>` : ''}
            </div>
            <span class="mono-num" style="font-size:12px; color:var(--color-text-muted);">
              ${categorySkills.length} ${categorySkills.length === 1 ? 'skill' : 'skills'}
            </span>
          </header>

          <div class="lab-grid-3">${categorySkills.map((skill, index) => buildSkillCard(skill, index)).join('')}</div>
        </section>
      `;
    }).join('');

    if (sections.trim()) return sections;

    if (skills.length === 0) {
      return renderEmptyState({
        title: 'New curriculum in preparation',
        message: 'No active skills are published yet while the updated curriculum is prepared.',
        actionHtml: `<a href="/dashboard" data-link class="btn btn-secondary btn-sm">Return to dashboard</a>`,
      });
    }

    return renderEmptyState({
      title: 'No matching skills',
      message: 'Try clearing your search term or adjusting the category, level, and course availability filters.',
      actionHtml: `<button type="button" class="btn btn-secondary btn-sm" id="reset-explore-filters">Clear filters</button>`,
    });
  }

  const initialFiltered = applyFilters();

  return {
    html: `
      <div class="page-header">
        <div>
          <h1 class="page-title">Explore Skills</h1>
          <p class="page-subtitle">Browse ${skills.length} ${skills.length === 1 ? 'skill' : 'skills'} across ${categories.length} ${categories.length === 1 ? 'category' : 'categories'}. Select any skill to explore its courses, modules, and lessons.</p>
        </div>
        <div style="display:flex; flex-direction:column; align-items:flex-end; gap:4px;">
          <span class="mono-num" id="explore-count" style="font-size:13px; color:var(--color-text-muted);">
            ${initialFiltered.length} of ${skills.length} ${skills.length === 1 ? 'skill' : 'skills'}
          </span>
        </div>
      </div>

      <div class="card" style="padding:16px; margin-bottom:22px; display:flex; flex-direction:column; gap:12px;">
        <div class="filter-bar" style="margin-bottom:0;">
          <div style="flex:1.4; min-width:220px;">
            <label class="sr-only" for="explore-search">Search skills or included courses</label>
            <input class="input" id="explore-search" type="search" placeholder="Search skills, categories, or courses within a skill…" value="${escapeHtml(filterState.search)}" />
          </div>

          <div style="min-width:220px;">
            <label class="sr-only" for="explore-cat-select">Filter by category</label>
            <select class="select" id="explore-cat-select">
              <option value="All" ${filterState.category === 'All' ? 'selected' : ''}>All categories (${categories.length})</option>
              ${categories
                .map(
                  (c) => `<option value="${escapeHtml(c.id)}" ${filterState.category === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`
                )
                .join('')}
            </select>
          </div>

          <div class="segmented" role="group" aria-label="Filter by level">
            ${SKILL_LEVELS.map(
              (lvl) => `<button type="button" class="segmented-btn ${filterState.level === lvl ? 'is-active' : ''}" data-lvl="${escapeHtml(lvl)}">${escapeHtml(lvl)}</button>`
            ).join('')}
          </div>

          <div class="segmented" role="group" aria-label="Filter by course availability">
            <button type="button" class="segmented-btn ${filterState.courseFilter === 'all' ? 'is-active' : ''}" data-course-filter="all">All skills</button>
            <button type="button" class="segmented-btn ${filterState.courseFilter === 'with_courses' ? 'is-active' : ''}" data-course-filter="with_courses">Courses available</button>
            <button type="button" class="segmented-btn ${filterState.courseFilter === 'no_courses' ? 'is-active' : ''}" data-course-filter="no_courses">Awaiting course</button>
          </div>
        </div>
      </div>

      <div id="explore-results">
        ${renderCards(initialFiltered)}
      </div>
    `,
    /** @param {HTMLElement} root */
    bind(root) {
      const resultsEl = root.querySelector('#explore-results');
      const countEl = root.querySelector('#explore-count');
      const catSelect = /** @type {HTMLSelectElement | null} */ (root.querySelector('#explore-cat-select'));
      const searchInput = /** @type {HTMLInputElement | null} */ (root.querySelector('#explore-search'));

      const refresh = () => {
        const filtered = applyFilters();
        if (countEl) countEl.textContent = `${filtered.length} of ${skills.length} ${skills.length === 1 ? 'skill' : 'skills'}`;
        if (resultsEl) resultsEl.innerHTML = renderCards(filtered);
        root.querySelector('#reset-explore-filters')?.addEventListener('click', () => {
          filterState = { search: '', category: 'All', level: 'All', courseFilter: 'all' };
          if (searchInput) searchInput.value = '';
          if (catSelect) catSelect.value = 'All';
          root.querySelectorAll('[data-lvl]').forEach((b) =>
            b.classList.toggle('is-active', /** @type {HTMLElement} */ (b).dataset.lvl === 'All')
          );
          root.querySelectorAll('[data-course-filter]').forEach((b) =>
            b.classList.toggle('is-active', /** @type {HTMLElement} */ (b).dataset.courseFilter === 'all')
          );
          refresh();
        });
      };

      searchInput?.addEventListener('input', (e) => {
        const target = /** @type {HTMLInputElement | null} */ (e.target);
        filterState.search = target?.value || '';
        refresh();
      });

      catSelect?.addEventListener('change', (e) => {
        const target = /** @type {HTMLSelectElement | null} */ (e.target);
        filterState.category = target?.value || 'All';
        refresh();
      });

      root.querySelectorAll('[data-lvl]').forEach((node) => {
        const btn = /** @type {HTMLElement} */ (node);
        btn.addEventListener('click', () => {
          filterState.level = btn.dataset.lvl || 'All';
          root.querySelectorAll('[data-lvl]').forEach((b) => b.classList.toggle('is-active', b === btn));
          refresh();
        });
      });

      root.querySelectorAll('[data-course-filter]').forEach((node) => {
        const btn = /** @type {HTMLElement} */ (node);
        btn.addEventListener('click', () => {
          filterState.courseFilter = btn.dataset.courseFilter || 'all';
          root.querySelectorAll('[data-course-filter]').forEach((b) => b.classList.toggle('is-active', b === btn));
          refresh();
        });
      });
    },
  };
}

