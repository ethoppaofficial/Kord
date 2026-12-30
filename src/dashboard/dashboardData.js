/**
 * Dashboard data shaping: dashboardData.js. Exports: buildTimeSeries, normalizeDashboardPayload, getDashboardData.
 * Full documentation: docs/codebase/02-COMPONENTS.md
 */
import { requireSupabaseClient, supabase } from '../lib/supabase.js';
import { listRankedOpportunities } from '../lib/repositories/opportunityRepository.js';

/** @param {Date} date */
function startOfIsoWeek(date) {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

/** @param {Array<{ completedAt?: string | null; minutes: number }>} [completedEntries] */
export function buildTimeSeries(completedEntries = []) {
  const now = new Date();
  const currentWeekStart = startOfIsoWeek(now);
  /** @type {import('../types/kord.d.ts').DashboardWeeklyMinute[]} */
  const weeks = [];
  for (let i = 8; i >= 0; i--) {
    const ws = new Date(currentWeekStart);
    ws.setDate(ws.getDate() - i * 7);
    const key = ws.toISOString().slice(0, 10);
    const label = ws.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    weeks.push({ key, label, minutes: 0 });
  }

  const hourlyBuckets = [
    { label: '06–09', start: 6, end: 9, minutes: 0 },
    { label: '09–12', start: 9, end: 12, minutes: 0 },
    { label: '12–15', start: 12, end: 15, minutes: 0 },
    { label: '15–18', start: 15, end: 18, minutes: 0 },
    { label: '18–21', start: 18, end: 21, minutes: 0 },
    { label: '21–24', start: 21, end: 24, minutes: 0 },
  ];

  for (const entry of completedEntries) {
    if (!entry.completedAt) continue;
    const dt = new Date(entry.completedAt);
    if (Number.isNaN(dt.getTime())) continue;
    const wkKey = startOfIsoWeek(dt).toISOString().slice(0, 10);
    const targetWeek = weeks.find((w) => w.key === wkKey);
    if (targetWeek) {
      targetWeek.minutes += entry.minutes;
    }

    const hr = dt.getHours();
    const bucket = hourlyBuckets.find((b) => hr >= b.start && hr < b.end);
    if (bucket) {
      bucket.minutes += entry.minutes;
    }
  }

  return { weeklyMinutes: weeks, hourlyDistribution: hourlyBuckets };
}

/**
 * @param {Record<string, any>} [data]
 * @param {import('../types/kord.d.ts').Opportunity[]} [recommendations]
 * @returns {import('../types/kord.d.ts').DashboardData}
 */
export function normalizeDashboardPayload(data = {}, recommendations = []) {
  const defaults = buildTimeSeries([]);
  const rawLearning = data?.learning || {};
  const rawUnderstanding = data?.understanding || {};
  const rawDemonstrating = data?.demonstrating || {};
  /** @type {import('../types/kord.d.ts').DashboardWeeklyMinute[]} */
  const weeklyMinutes =
    Array.isArray(data?.weeklyMinutes) && data.weeklyMinutes.length > 0
      ? data.weeklyMinutes.map((/** @type {any} */ w) => ({
          key: w.key || '',
          label: w.label || '',
          minutes: Number(w.minutes || 0),
        }))
      : defaults.weeklyMinutes;
  /** @type {import('../types/kord.d.ts').DashboardHourlyBucket[]} */
  const hourlyDistribution =
    Array.isArray(data?.hourlyDistribution) && data.hourlyDistribution.length > 0
      ? data.hourlyDistribution.map((/** @type {any} */ b) => ({
          label: b.label || '',
          start: Number(b.start || 0),
          end: Number(b.end || 0),
          minutes: Number(b.minutes || 0),
        }))
      : defaults.hourlyDistribution;

  const activeCourses = Number(rawLearning.activeCourses ?? rawLearning.activeRoadmaps ?? 0);
  const pausedCourses = Number(rawLearning.pausedCourses ?? rawLearning.pausedRoadmaps ?? 0);
  const completedCourses = Number(rawLearning.completedCourses ?? 0);

  return {
    learning: {
      activeCourses,
      pausedCourses,
      completedCourses,
      activeRoadmaps: Number(rawLearning.activeRoadmaps ?? activeCourses),
      pausedRoadmaps: Number(rawLearning.pausedRoadmaps ?? pausedCourses),
      completedLessons: Number(rawLearning.completedLessons ?? 0),
      completedActivities: Number(rawLearning.completedActivities ?? 0),
      minutesLearned: Number(rawLearning.minutesLearned ?? 0),
    },
    understanding: {
      passedQuizzes: Number(rawUnderstanding.passedQuizzes ?? 0),
      totalAttempts: Number(rawUnderstanding.totalAttempts ?? 0),
      averageScore: Number(rawUnderstanding.averageScore ?? 0),
    },
    demonstrating: {
      approvedSubmissions: Number(rawDemonstrating.approvedSubmissions ?? 0),
      pendingSubmissions: Number(rawDemonstrating.pendingSubmissions ?? 0),
      needsRevisionSubmissions: Number(rawDemonstrating.needsRevisionSubmissions ?? 0),
      totalSubmissions: Number(rawDemonstrating.totalSubmissions ?? 0),
    },
    enrolledCourses: Array.isArray(data?.enrolledCourses) ? data.enrolledCourses : [],
    archivedCourses: Array.isArray(data?.archivedCourses) ? data.archivedCourses : [],
    skillLevels: Array.isArray(data?.skillLevels) ? data.skillLevels : [],
    archivedSkillLevels: Array.isArray(data?.archivedSkillLevels) ? data.archivedSkillLevels : [],
    weeklyMinutes,
    hourlyDistribution,
    recommendations: Array.isArray(recommendations) ? recommendations : [],
  };
}

/**
 * @param {string} userId
 * @param {{ supabaseClient?: import('../types/kord.d.ts').AppSupabaseClient | null }} [opts]
 * @returns {Promise<import('../types/kord.d.ts').DashboardData>}
 */
export async function getDashboardData(userId, { supabaseClient = supabase } = {}) {
  const client = requireSupabaseClient(supabaseClient);
  const [{ data, error }, recommendations] = await Promise.all([
    client.rpc('get_dashboard'),
    listRankedOpportunities(userId, client),
  ]);
  if (error) throw error;
  return normalizeDashboardPayload(data || {}, recommendations.slice(0, 3));
}
