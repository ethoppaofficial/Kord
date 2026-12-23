import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getAdminOverviewStats } from '../src/lib/repositories/adminOverviewRepository.js';

/** @param {Set<string>} [failTables] */
function fakeClient(failTables = new Set()) {
  return {
    from(/** @type {string} */ table) {
      const query = {
        select() { return query; },
        eq() { return query; },
        neq() { return query; },
        or() { return query; },
        then(/** @type {(v: any) => void} */ resolve) {
          if (failTables.has(table)) resolve({ count: null, error: { message: 'boom' } });
          else resolve({ count: 3, error: null });
        },
      };
      return query;
    },
  };
}

test('overview stats use head-only counts and settle independently', async () => {
  const { stats, failures } = await getAdminOverviewStats(/** @type {any} */ (fakeClient(new Set(['quizzes']))));
  assert.equal(stats.categories, 3);
  assert.equal(stats.opportunities, 3);
  assert.equal(stats.quizzesNonArchived, null);
  assert.deepEqual(failures, ['quizzesNonArchived']);
});

test('overview page no longer downloads full course/lesson content', () => {
  const page = readFileSync(new URL('../src/pages/admin/AdminOverviewPage.js', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /listAllCourses|listSkills|adminListAllQuizzes|adminListSubmissions/);
  assert.match(page, /getAdminOverviewStats/);
  const repo = readFileSync(new URL('../src/lib/repositories/adminOverviewRepository.js', import.meta.url), 'utf8');
  assert.match(repo, /head: true/);
  assert.match(repo, /Promise\.allSettled/);
  assert.doesNotMatch(repo, /lessons\(\*\)|activities\(\*\)/);
});
