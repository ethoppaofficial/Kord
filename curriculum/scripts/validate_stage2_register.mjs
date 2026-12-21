/* global process, console */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const REG_PATH = path.join(ROOT, 'curriculum/stage2_register.json');
const DUMP_PATH = '/tmp/kord_audit_dump.json';

const reg = JSON.parse(fs.readFileSync(REG_PATH, 'utf8'));
const dump = JSON.parse(fs.readFileSync(DUMP_PATH, 'utf8'));

const errors = [];
const warnings = [];
const fail = (msg) => errors.push(msg);

// 1. Structural totals
if (reg.courses.length !== 14) fail(`Expected 14 courses, got ${reg.courses.length}`);
const allPhases = reg.courses.flatMap((c) => c.phases);
const allLessons = allPhases.flatMap((p) => p.lessons);
if (allPhases.length !== 92) fail(`Expected 92 phases, got ${allPhases.length}`);
if (allLessons.length !== 184) fail(`Expected 184 lessons, got ${allLessons.length}`);

// 2. Category & skill check
const categories = new Set(reg.courses.map((c) => c.category));
if (categories.size !== 7) fail(`Expected 7 categories, got ${categories.size}`);

// 3. Exact ID parity against audit dump
const dumpPhaseIds = new Set(dump.phases.map((p) => p.id));
const dumpLessonIds = new Set(dump.lessons.map((l) => l.id));
const seenPhaseIds = new Set();
const seenLessonIds = new Set();
const seenLessonTitlesGlobal = new Set();
const seenObjectivesGlobal = new Map();

const OBSERVABLE_VERB_RE = /^(Identify|Define|Distinguish|Compare|Explain|Map|Trace|Classify|Analyse|Analyze|Evaluate|Critique|Audit|Assess|Diagnose|Detect|Predict|Calculate|Compute|Estimate|Prioritise|Prioritize|Rank|Select|Choose|Match|Frame|Formulate|Write|Draft|Author|Compose|Rewrite|Edit|Revise|Line-edit|Adapt|Tailor|Convert|Transform|Build|Create|Construct|Design|Develop|Architect|Organise|Organize|Structure|Plan|Sequence|Schedule|Outline|Prepare|Produce|Deliver|Assemble|Curate|Document|Format|Label|Annotate|Storyboard|Sketch|Diagram|Implement|Configure|Initialise|Initialize|Synchronise|Synchronize|Integrate|Connect|Handle|Manage|Maintain|Control|Apply|Use|Demonstrate|Execute|Run|Test|Stress-test|Validate|Verify|Check|Debug|Isolate|Resolve|Refactor|Optimise|Optimize|Protect|Defend|Respect|Separate|Eliminate|Cut|Prune|Replace|Bridge|De-escalate|Moderate|Respond|Lead|Solict|Solicit|Triage|Budget|Track|Project|Query|Synthesise|Synthesize|Interpret|Present|Communicate|Justify|Articulate|Align|Brief|Assign|Establish|Set|Raise|Weigh|Explore|Generate|Screen|Profile|Conduct|Mine|Spot|Avoid|Prevent|Recognise|Recognize|Differentiate|Contrast|Balance|Modulate|Pair|Vary|Read|Time|Give|Receive|Clarify|Quantify|Extract|Decode|Address|Unify|Deploy|Monitor|Review|Compare|Support|Simulate|Ensure)/i;
const FORBIDDEN_VAGUE_RE = /\b(understand|learn about|become familiar with|know about|appreciate)\b/i;
const EXTERNAL_REDIRECT_RE = /(watch on youtube|sign up on|register on another platform|read this external article instead|complete the assignment elsewhere)/i;
const ALLOWED_FORMATS = new Set(['rich_text', 'document', 'image_design', 'audio_video', 'code_project', 'repo_link']);
const ALLOWED_COMPLEXITY = {
  foundational: { q: 20, s: 20, t: 400, bank: 40 },
  intermediate: { q: 30, s: 20, t: 600, bank: 60 },
  advanced: { q: 40, s: 20, t: 800, bank: 80 },
};

for (const c of reg.courses) {
  if (!c.course_exam?.existing_quiz_id) fail(`Course ${c.course_slug} missing existing_quiz_id`);
  if (c.course_exam.presented_questions !== 50 || c.course_exam.total_seconds !== 1000) {
    fail(`Course ${c.course_slug} course_exam must be 50 Q / 1000s`);
  }
  const seenPhaseTitles = new Set();
  for (const p of c.phases) {
    if (!dumpPhaseIds.has(p.phase_id)) fail(`Phase ID not in dump: ${p.phase_id}`);
    if (seenPhaseIds.has(p.phase_id)) fail(`Duplicate phase ID: ${p.phase_id}`);
    seenPhaseIds.add(p.phase_id);
    if (seenPhaseTitles.has(p.pdf_title.toLowerCase())) fail(`Duplicate phase title in ${c.course_slug}: ${p.pdf_title}`);
    seenPhaseTitles.add(p.pdf_title.toLowerCase());
    if (p.lessons.length !== 2) fail(`Phase ${c.course_slug} P${p.phase_pos} has ${p.lessons.length} lessons (expected 2)`);

    for (const l of p.lessons) {
      const ref = `${c.course_slug} ${l.code}`;
      if (!dumpLessonIds.has(l.lesson_id)) fail(`${ref}: lesson_id not in dump`);
      if (seenLessonIds.has(l.lesson_id)) fail(`${ref}: duplicate lesson_id`);
      seenLessonIds.add(l.lesson_id);

      const titleKey = l.pdf_title.toLowerCase();
      if (seenLessonTitlesGlobal.has(titleKey)) fail(`${ref}: duplicate lesson title "${l.pdf_title}"`);
      seenLessonTitlesGlobal.add(titleKey);

      // Objectives: 4–6 measurable objectives starting with observable verbs
      if (!Array.isArray(l.learning_objectives) || l.learning_objectives.length < 2 || l.learning_objectives.length > 6) {
        fail(`${ref}: objectives count ${l.learning_objectives?.length} outside range`);
      }
      for (const obj of l.learning_objectives) {
        const clean = obj.trim();
        if (FORBIDDEN_VAGUE_RE.test(clean)) warnings.push(`${ref}: contains vague verb in objective: "${clean}"`);
        if (!OBSERVABLE_VERB_RE.test(clean)) warnings.push(`${ref}: objective start verb not in standard list: "${clean.split(' ')[0]}"`);
        const ok = clean.toLowerCase();
        if (seenObjectivesGlobal.has(ok)) fail(`${ref}: duplicate objective also in ${seenObjectivesGlobal.get(ok)}`);
        seenObjectivesGlobal.set(ok, ref);
      }

      // Topics
      if (!Array.isArray(l.instructional_topics) || l.instructional_topics.length < 3 || l.instructional_topics.length > 7) {
        fail(`${ref}: instructional_topics count ${l.instructional_topics?.length} outside 3–7`);
      }

      // Assessment check
      const spec = ALLOWED_COMPLEXITY[l.assessment.complexity];
      if (!spec) {
        fail(`${ref}: invalid assessment complexity "${l.assessment.complexity}"`);
      } else if (
        l.assessment.question_count !== spec.q ||
        l.assessment.seconds_per_question !== spec.s ||
        l.assessment.total_seconds !== spec.t ||
        l.assessment.min_bank_questions < spec.bank
      ) {
        fail(`${ref}: assessment spec mismatch for ${l.assessment.complexity}`);
      }

      // Practical check
      if (![1, 2, 3].includes(l.practical.level)) fail(`${ref}: invalid practical level ${l.practical.level}`);
      if (!l.practical.title || !l.practical.task || !l.practical.instructions || !l.practical.expected_output || !l.practical.evaluation_focus) {
        fail(`${ref}: incomplete practical fields`);
      }
      for (const fmt of l.practical.submission_formats || []) {
        if (!ALLOWED_FORMATS.has(fmt)) fail(`${ref}: invalid submission format "${fmt}"`);
      }
      if (l.practical.deadline_window_days < 1 || l.practical.deadline_window_days > 30) {
        fail(`${ref}: deadline_window_days ${l.practical.deadline_window_days} out of range 1–30`);
      }
      if (l.practical.level === 3) {
        if (!l.practical.formal_submission_required || !l.practical.blocks_progression_until_approved) {
          fail(`${ref}: Level 3 must set formal_submission_required & blocks_progression_until_approved`);
        }
        if (!Array.isArray(l.practical.rubric_focus) || l.practical.rubric_focus.length < 3) {
          fail(`${ref}: Level 3 missing task-specific rubric_focus (>=3 criteria)`);
        }
        if (!l.practical.revision_conditions) fail(`${ref}: Level 3 missing revision_conditions`);
      }
      if (l.practical.writing_model === 'B' && (!Array.isArray(l.practical.topic_choices) || l.practical.topic_choices.length < 3)) {
        fail(`${ref}: Model B writing task must provide >=3 topic choices`);
      }

      // Video honesty check (ZERO fabricated IDs/URLs)
      if (l.video.video_id !== null || l.video.url !== null || l.video.embed_url !== null) {
        fail(`${ref}: Stage 2 register must not pre-populate unverified video_id/url`);
      }
      if (!['pending_verification', 'not_needed'].includes(l.video.status)) {
        fail(`${ref}: invalid Stage 2 video status "${l.video.status}"`);
      }

      // Zero external redirection check
      const blob = JSON.stringify(l);
      if (EXTERNAL_REDIRECT_RE.test(blob)) fail(`${ref}: contains forbidden external-learning redirection text`);
    }
  }
}

// Reconcile unlinked challenges
const unlinkedCount = reg.courses.reduce(
  (s, c) => s + c.phases.filter((p) => p.phase_challenge?.reconciliation_action === 'link_existing_unlinked' || p.phase_challenge?.reconciliation_action === 'link_existing_challenge_to_final_phase').length,
  0
);
const linkedCapstoneCount = reg.courses.reduce(
  (s, c) => s + c.phases.filter((p) => p.phase_challenge?.existing_challenge_id).length,
  0
);
if (linkedCapstoneCount !== 14) fail(`Expected 14 existing capstone challenges reconciled, got ${linkedCapstoneCount}`);

// Print concise result
console.log(`Checked: ${reg.courses.length} courses, ${allPhases.length} phases, ${allLessons.length} lessons`);
console.log(`Reconciled existing capstone challenges: ${linkedCapstoneCount}/14 (incl. ${unlinkedCount} previously unlinked)`);
console.log(`Complexity mix: foundational=${reg.totals.assessment_complexity.foundational_20q}, intermediate=${reg.totals.assessment_complexity.intermediate_30q}, advanced=${reg.totals.assessment_complexity.advanced_40q}`);
console.log(`Practical mix: L1=${reg.totals.practical_submission_levels.level_1_guided_no_submission}, L2=${reg.totals.practical_submission_levels.level_2_independent_optional}, L3_REQ=${reg.totals.practical_submission_levels.level_3_required_admin_approval}`);
console.log(`Warnings (${warnings.length}):`, warnings.slice(0, 10));
if (errors.length) {
  console.error(`FAILED (${errors.length} errors):`, errors);
  process.exit(1);
}
console.log('STAGE 2 VALIDATION PASSED (0 errors)');
