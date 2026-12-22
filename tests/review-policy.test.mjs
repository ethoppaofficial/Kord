import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MAX_ATTEMPTS,
  attemptSummary,
  businessDaysBetween,
  queueAge,
} from '../src/lib/reviewPolicy.js';
import { renderLessonAssignmentWorkspace } from '../src/components/LessonAssignmentWorkspace.js';
import { adminReviewSubmission } from '../src/lib/repositories/submissionRepository.js';

test('attempt summary: 3 attempts, unlock grant adds exactly one', () => {
  assert.equal(MAX_ATTEMPTS, 3);
  assert.deepEqual(attemptSummary(0), {
    used: 0, allowance: 3, remaining: 3, exhausted: false,
    label: 'Attempt 1 of 3 · 3 remaining',
  });
  assert.equal(attemptSummary(3).exhausted, true);
  assert.equal(attemptSummary(3, 4).remaining, 1);
  assert.equal(attemptSummary(4, 4).exhausted, true);
});

test('business days skip weekends; queue age flags approaching/overdue', () => {
  // Fri 2026-12-18 -> Mon 2026-12-21 is 1 business day.
  assert.equal(businessDaysBetween('2026-12-18T10:00:00', '2026-12-21T10:00:00'), 1);
  assert.equal(queueAge('2026-12-14T10:00:00', '2026-12-18T10:00:00').level, 'approaching');
  assert.equal(queueAge('2026-12-11T10:00:00', '2026-12-21T10:00:00').level, 'overdue');
  assert.equal(queueAge('2026-12-21T10:00:00', '2026-12-21T12:00:00').label, 'Submitted today');
});

test('migration enforces attempt cap, unlock RPCs and oldest-first queue', () => {
  const sql = readFileSync(
    new URL('../supabase/migrations/20261222000018_resubmission_turnaround_policy.sql', import.meta.url),
    'utf8'
  );
  assert.match(sql, /create table if not exists public\.submission_attempt_unlocks/);
  assert.match(sql, /trg_lesson_assignment_attempt_limit/);
  assert.match(sql, /trg_challenge_attempt_limit/);
  assert.match(sql, /Attempt limit reached/);
  assert.match(sql, /request_attempt_unlock/);
  assert.match(sql, /admin_decide_attempt_unlock/);
  assert.match(sql, /Actionable revision feedback \(at least 10 characters\)/);
  assert.match(sql, /submitted_at asc nulls last/);
  assert.doesNotMatch(sql, /submitted_at desc/);
});

test('workspace shows attempts remaining, turnaround and unlock request when exhausted', () => {
  const assignment = {
    id: 'a1', lessonId: 'l1', position: 1, title: 'Task', instructions: 'Do it',
    expectedDeliverables: [], learnerGuidance: '', required: true,
    publicationStatus: 'published', allowText: true, allowFiles: false, allowLinks: false,
    requireExplanation: false, allowedMimeTypes: [], allowedExtensions: [],
    maxFileSizeBytes: 1000, maxAttachments: 1, minTextLength: 20, maxTextLength: 20000,
    maxScore: 20, rubric: [], dueAt: null, versionNumber: 1, createdBy: null, updatedBy: null,
  };
  const versions = [1, 2, 3].map((v) => ({
    id: `s${v}`, assignmentId: 'a1', userId: 'u1', courseId: 'c1', lessonId: 'l1',
    versionNumber: v, status: 'needs_revision', responseText: 'work', externalLinks: [],
    explanation: 'explained at length here', assignmentSnapshot: {}, rubricScores: {},
    scoreTotal: 10, scoreMax: 20, feedback: 'Improve the evidence section please.',
    files: [],
  }));
  const html = renderLessonAssignmentWorkspace({
    assignments: [assignment],
    submissions: versions,
    attemptStatuses: { a1: { attemptsUsed: 3, allowance: 3, unlockPending: false } },
  });
  assert.match(html, /All 3 attempts used/);
  assert.match(html, /Expect feedback within 2 business days \(maximum 5 business days\)/);
  assert.match(html, /data-la-request-unlock="a1"/);
  assert.doesNotMatch(html, /Start Revision/);
});

test('challenge review rejection requires actionable feedback client-side (rubric enforced in DB)', async () => {
  await assert.rejects(
    adminReviewSubmission({
      submissionId: 's1', status: 'needs_revision', rubricScores: { r1: 2 },
      rubricTotal: 2, rubricMax: 20, feedback: 'short',
    }),
    /at least 10 characters/
  );
});
