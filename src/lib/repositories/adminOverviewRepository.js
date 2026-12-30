/**
 * Repository (Supabase data access): adminOverviewRepository.js. Exports: getAdminOverviewStats.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
import { requireSupabaseClient } from '../supabase.js';

/**
 * Lightweight KPI counts for the admin overview.
 *
 * The overview previously downloaded every skill, course (with all phases,
 * lessons and activities embedded), submission, quiz and attempt just to
 * render a handful of counts. With 820 lessons carrying full content blocks
 * that payload is several megabytes and one failed query blanked the page.
 * These are head-only count queries, settled independently so a single
 * failure degrades one KPI instead of the whole overview.
 *
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<{ stats: Record<string, number | null>, failures: string[] }>}
 */
export async function getAdminOverviewStats(clientOverride) {
  const client = requireSupabaseClient(clientOverride);

  /** @type {Record<string, () => PromiseLike<{ count: number | null, error: unknown }>>} */
  const queries = {
    categories: () => client.from('categories').select('id', { count: 'exact', head: true }),
    skillsActive: () =>
      client
        .from('skills')
        .select('id', { count: 'exact', head: true })
        .neq('publication_status', 'archived')
        .or('is_catalogue_active.is.null,is_catalogue_active.eq.true'),
    skillsTotal: () => client.from('skills').select('id', { count: 'exact', head: true }),
    coursesPublished: () =>
      client
        .from('courses')
        .select('id', { count: 'exact', head: true })
        .eq('publication_status', 'published'),
    coursesNonArchived: () =>
      client
        .from('courses')
        .select('id', { count: 'exact', head: true })
        .neq('publication_status', 'archived'),
    coursesTotal: () => client.from('courses').select('id', { count: 'exact', head: true }),
    quizzesNonArchived: () =>
      client
        .from('quizzes')
        .select('id', { count: 'exact', head: true })
        .or('publication_status.is.null,publication_status.neq.archived'),
    opportunities: () =>
      client.from('public_opportunities').select('id', { count: 'exact', head: true }),
    learners: () =>
      client.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'learner'),
    pendingChallenges: () =>
      client.from('submissions').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    pendingWritten: () =>
      client
        .from('quiz_attempts')
        .select('id', { count: 'exact', head: true })
        .eq('review_status', 'pending_review'),
    pendingLessonAssignments: () =>
      client
        .from('lesson_assignment_submissions')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'submitted'),
    pendingUnlockRequests: () =>
      client
        .from('submission_attempt_unlocks')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'requested'),
    pendingOrganisationVerifications: () =>
      client
        .from('organisations')
        .select('id', { count: 'exact', head: true })
        .eq('verification_status', 'pending'),
    pendingListingReviews: () =>
      client
        .from('opportunities')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'pending_review'),
  };

  const entries = Object.entries(queries);
  const settled = await Promise.allSettled(entries.map(([, run]) => run()));

  /** @type {Record<string, number | null>} */
  const stats = {};
  /** @type {string[]} */
  const failures = [];
  settled.forEach((result, index) => {
    const key = entries[index][0];
    if (result.status === 'fulfilled' && !result.value.error && typeof result.value.count === 'number') {
      stats[key] = result.value.count;
    } else {
      stats[key] = null;
      failures.push(key);
    }
  });

  return { stats, failures };
}
