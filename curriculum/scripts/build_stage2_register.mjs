/* global process, console */
import fs from 'node:fs';
import path from 'node:path';
import { cat1Courses } from './data/cat1_communication.mjs';
import { cat2Courses } from './data/cat2_writing.mjs';
import { cat3Courses } from './data/cat3_business.mjs';
import { cat4Courses } from './data/cat4_marketing.mjs';
import { cat5Courses } from './data/cat5_design.mjs';
import { cat6Courses } from './data/cat6_tech.mjs';
import { cat7Courses } from './data/cat7_career.mjs';

const ROOT = process.cwd();
const SQL_PATH = path.join(ROOT, 'supabase/proposals/20261221_pdf_92p_184l_curriculum_alignment.sql');
const DUMP_PATH = '/tmp/kord_audit_dump.json';
const OUT_JSON = path.join(ROOT, 'curriculum/stage2_register.json');
const OUT_MD = path.join(ROOT, 'curriculum/STAGE2_CONTENT_PLANNING_REGISTER.md');

const ALL_AUTHORED = {
  ...cat1Courses,
  ...cat2Courses,
  ...cat3Courses,
  ...cat4Courses,
  ...cat5Courses,
  ...cat6Courses,
  ...cat7Courses,
};

const ASSESSMENT_SPEC = {
  foundational: { question_count: 20, seconds_per_question: 20, total_seconds: 400, total_label: '6m 40s', min_bank_questions: 40 },
  intermediate: { question_count: 30, seconds_per_question: 20, total_seconds: 600, total_label: '10m 00s', min_bank_questions: 60 },
  advanced: { question_count: 40, seconds_per_question: 20, total_seconds: 800, total_label: '13m 20s', min_bank_questions: 80 },
};

const PRACTICAL_LEVEL_LABELS = {
  1: 'Level 1: Guided practice (no formal submission)',
  2: 'Level 2: Independent practice (optional submission)',
  3: 'Level 3: Required practical assignment (admin approval gate)',
};

const DEFAULT_REVISION_CONDITIONS =
  'Resubmit addressing every item marked incomplete or incorrect in the rubric feedback. Prior submission versions and review history are preserved. Lesson unlock requires Approved status.';

// Parse exact Section 3 from authoritative 92p/184l alignment SQL
const sql = fs.readFileSync(SQL_PATH, 'utf8');
const dump = JSON.parse(fs.readFileSync(DUMP_PATH, 'utf8'));

const sec3Start = sql.indexOf('-- 3. Align exact 14 course titles');
const sec3End = sql.indexOf('-- 4. Inside-transaction post-condition');
if (sec3Start === -1 || sec3End === -1) {
  throw new Error('Could not locate Section 3 inside 20261221_pdf_92p_184l_curriculum_alignment.sql');
}
const sec3 = sql.slice(sec3Start, sec3End);
const unesc = (s) => s.replace(/''/g, "'");

const sqlCourses = [];
const courseRe = /update public\.courses set title = '((?:[^']|'')*)', publication_status = 'published', updated_at = now\(\) where slug = '([^']+)';/g;
let m;
while ((m = courseRe.exec(sec3))) {
  sqlCourses.push({ title: unesc(m[1]), slug: m[2] });
}

const sqlPhases = [];
const phaseRe = /update public\.phases p\s+set title = '((?:[^']|'')*)',\s+summary = '((?:[^']|'')*)',\s+publication_status = 'published'\s+from public\.courses c\s+where p\.course_id = c\.id\s+and c\.slug = '([^']+)'\s+and p\.position = (\d+)/g;
while ((m = phaseRe.exec(sec3))) {
  sqlPhases.push({ course_slug: m[3], position: Number(m[4]), pdf_title: unesc(m[1]), pdf_summary: unesc(m[2]) });
}

const sqlLessons = [];
const lessonRe = /update public\.lessons l\s+set title = '((?:[^']|'')*)',\s+objectives = '((?:[^']|'')*)'::jsonb,\s+publication_status = 'published'\s+from public\.phases p\s+join public\.courses c on c\.id = p\.course_id\s+where l\.phase_id = p\.id\s+and c\.slug = '([^']+)'\s+and p\.position = (\d+)\s+and l\.position = (\d+)/g;
while ((m = lessonRe.exec(sec3))) {
  sqlLessons.push({
    course_slug: m[3],
    phase_pos: Number(m[4]),
    position: Number(m[5]),
    pdf_title: unesc(m[1]),
    pdf_objective: JSON.parse(unesc(m[2]))[0],
  });
}

// Build fast lookup maps from /tmp/kord_audit_dump.json
const dumpCourseBySlug = new Map(dump.courses.map((c) => [c.slug, c]));
const dumpPhaseByKey = new Map(dump.phases.map((p) => [`${p.course_slug}:${p.position}`, p]));
const dumpLessonByKey = new Map(dump.lessons.map((l) => [`${l.course_slug}:${l.phase_pos}:${l.position}`, l]));
const skillBySlug = new Map(dump.skills.map((s) => [s.slug, s]));
const courseSkillsByCourse = new Map();
for (const cs of dump.courseSkills) {
  if (!courseSkillsByCourse.has(cs.course_slug)) courseSkillsByCourse.set(cs.course_slug, []);
  courseSkillsByCourse.get(cs.course_slug).push(cs);
}
const activitiesByLesson = new Map();
const activitiesByPhase = new Map();
for (const a of dump.activities) {
  if (a.lesson_id) {
    if (!activitiesByLesson.has(a.lesson_id)) activitiesByLesson.set(a.lesson_id, []);
    activitiesByLesson.get(a.lesson_id).push(a);
  }
  if (!activitiesByPhase.has(a.phase_id)) activitiesByPhase.set(a.phase_id, []);
  activitiesByPhase.get(a.phase_id).push(a);
}
const challengesByCourse = new Map();
for (const ch of dump.challenges) {
  if (!challengesByCourse.has(ch.course_slug)) challengesByCourse.set(ch.course_slug, []);
  challengesByCourse.get(ch.course_slug).push(ch);
}
const quizzesByCourse = new Map();
for (const q of dump.quizzes) {
  if (!quizzesByCourse.has(q.course_slug)) quizzesByCourse.set(q.course_slug, []);
  quizzesByCourse.get(q.course_slug).push(q);
}

const courses = sqlCourses.map((sc) => {
  const dc = dumpCourseBySlug.get(sc.slug);
  const authored = ALL_AUTHORED[sc.slug];
  if (!dc) throw new Error(`Missing course in audit dump: ${sc.slug}`);
  if (!authored) throw new Error(`Missing authored Stage 2 data module for: ${sc.slug}`);

  const primarySkill = skillBySlug.get(dc.primary_skill_slug);
  const cQuizzes = quizzesByCourse.get(sc.slug) || [];
  const examQuiz = cQuizzes.find((q) => q.quiz_type === 'course_exam');
  const cChallenges = challengesByCourse.get(sc.slug) || [];
  const unlinkedChallenge = cChallenges.find((ch) => !ch.phase_id) || null;

  const cPhases = sqlPhases
    .filter((p) => p.course_slug === sc.slug)
    .sort((a, b) => a.position - b.position)
    .map((sp) => {
      const dp = dumpPhaseByKey.get(`${sp.course_slug}:${sp.position}`);
      if (!dp) throw new Error(`Missing phase in dump: ${sp.course_slug}:${sp.position}`);

      const phaseChallengePlan = authored.phase_challenges?.[sp.position] || null;
      const existingPhaseChallenge = cChallenges.find((ch) => ch.phase_id === dp.id) || null;
      const phaseQuizzes = cQuizzes
        .filter((q) => q.phase_id === dp.id)
        .map((q) => ({ id: q.id, title: q.title, quiz_type: q.quiz_type, existing_bank_q_count: q.bank_q_count }));

      const resolvedChallenge = phaseChallengePlan
        ? {
            ...phaseChallengePlan,
            existing_challenge_id:
              phaseChallengePlan.existing_challenge_id === 'phase_linked'
                ? existingPhaseChallenge?.id || null
                : phaseChallengePlan.existing_challenge_id === 'link_existing_unlinked'
                ? unlinkedChallenge?.id || null
                : null,
            reconciliation_action:
              phaseChallengePlan.existing_challenge_id === 'phase_linked'
                ? 'preserve_and_align_spec'
                : phaseChallengePlan.existing_challenge_id === 'link_existing_unlinked'
                ? 'link_existing_challenge_to_final_phase'
                : 'create_new_phase_challenge_in_stage_5',
          }
        : null;

      const pLessons = sqlLessons
        .filter((l) => l.course_slug === sc.slug && l.phase_pos === sp.position)
        .sort((a, b) => a.position - b.position)
        .map((sl) => {
          const dl = dumpLessonByKey.get(`${sl.course_slug}:${sl.phase_pos}:${sl.position}`);
          if (!dl) throw new Error(`Missing lesson in dump: ${sl.course_slug}:${sl.phase_pos}:${sl.position}`);
          const key = `${sp.position}.${sl.position}`;
          const al = authored.lessons?.[key];
          if (!al) throw new Error(`Missing authored lesson ${sc.slug} ${key}`);

          const assess = ASSESSMENT_SPEC[al.complexity];
          if (!assess) throw new Error(`Invalid complexity "${al.complexity}" on ${sc.slug} ${key}`);

          const isReq = al.practical.level === 3;
          const deadlineCategory =
            al.practical.deadline_days >= 14
              ? 'course_capstone'
              : al.practical.deadline_days >= 5
              ? 'substantial_lesson_assignment'
              : al.practical.deadline_days >= 3
              ? 'standard_lesson_assignment'
              : 'short_exercise';

          return {
            lesson_id: dl.id,
            phase_id: dp.id,
            course_slug: sc.slug,
            phase_pos: sp.position,
            lesson_pos: sl.position,
            code: key,
            pdf_title: sl.pdf_title,
            pdf_objective: sl.pdf_objective,
            db_title_before: dl.title,
            est_minutes: dl.est_minutes,
            is_required: dl.is_required,
            existing_activity_ids: (activitiesByLesson.get(dl.id) || []).map((a) => a.id),
            learning_objectives: al.objectives,
            instructional_topics: al.topics,
            word_targets: {
              introduction: '80–150 words',
              main_lecture: '900–1,600 words',
              practical_application: '200–450 words',
              summary: '100–180 words',
              assessment_instructions: '40–100 words',
            },
            assessment: {
              complexity: al.complexity,
              ...assess,
              composition_percent: {
                concept_terminology: 20,
                understanding_interpretation: 20,
                application_problem_solving: 30,
                scenario_judgement: 20,
                error_identification_evaluation: 10,
              },
              existing_lesson_quiz_id: null,
              action: 'create_new_lesson_quiz_and_bank',
            },
            practical: {
              level: al.practical.level,
              level_label: PRACTICAL_LEVEL_LABELS[al.practical.level],
              formal_submission_required: isReq,
              blocks_progression_until_approved: isReq,
              title: al.practical.title,
              task: al.practical.task,
              instructions: al.practical.instructions,
              expected_output: al.practical.expected_output,
              evaluation_focus: al.practical.evaluation_focus,
              submission_formats: al.practical.submission_formats,
              deadline_window_days: al.practical.deadline_days,
              deadline_category: deadlineCategory,
              writing_model: al.practical.writing_model || null,
              word_length_target: al.practical.word_length_target || null,
              topic_choices: al.practical.topic_choices || null,
              rubric_focus: al.practical.rubric_focus || null,
              revision_conditions: isReq ? DEFAULT_REVISION_CONDITIONS : null,
            },
            video: {
              requirement: al.video.requirement,
              intended_topic_focus: al.video.topic_focus,
              status: al.video.requirement === 'not_needed' ? 'not_needed' : 'pending_verification',
              embeddable: al.video.requirement === 'not_needed' ? 'not_applicable' : 'unverified',
              video_id: null,
              url: null,
              embed_url: null,
            },
          };
        });

      return {
        phase_id: dp.id,
        phase_pos: sp.position,
        pdf_title: sp.pdf_title,
        pdf_summary: sp.pdf_summary,
        db_title_before: dp.title,
        existing_phase_quizzes: phaseQuizzes,
        existing_unlinked_activities: (activitiesByPhase.get(dp.id) || [])
          .filter((a) => !a.lesson_id)
          .map((a) => ({ id: a.id, title: a.title, is_required: a.is_required })),
        phase_challenge: resolvedChallenge,
        lessons: pLessons,
      };
    });

  const activeSkills = (courseSkillsByCourse.get(sc.slug) || [])
    .filter((cs) => cs.is_catalogue_active)
    .map((cs) => ({
      skill_slug: cs.skill_slug,
      skill_title: cs.skill_title,
      is_primary: cs.is_primary,
    }));

  return {
    course_slug: sc.slug,
    pdf_title: sc.title,
    db_title_before: dc.title,
    category: primarySkill.category,
    primary_skill_slug: dc.primary_skill_slug,
    primary_skill_title: dc.primary_skill_title,
    active_skill_links: activeSkills,
    difficulty: dc.difficulty,
    development_batch: authored.batch,
    course_role_note: authored.course_role_note || null,
    phase_count: cPhases.length,
    lesson_count: cPhases.reduce((s, p) => s + p.lessons.length, 0),
    course_exam: {
      existing_quiz_id: examQuiz?.id || null,
      existing_title: examQuiz?.title || null,
      existing_bank_q_count: examQuiz?.bank_q_count || 0,
      presented_questions: 50,
      seconds_per_question: 20,
      total_seconds: 1000,
      total_label: '16m 40s',
      target_bank_questions: 100,
    },
    phases: cPhases,
  };
});

// Compute authoritative summary stats
const allLessons = courses.flatMap((c) => c.phases.flatMap((p) => p.lessons));
const allPhases = courses.flatMap((c) => c.phases);

const stats = {
  categories: new Set(courses.map((c) => c.category)).size,
  approved_active_skills: 14,
  active_courses: courses.length,
  phases: allPhases.length,
  lessons: allLessons.length,
  archived_courses_preserved: dump.archivedAL.map((a) => a.slug),
  existing_db_records_reconciled: {
    quizzes: dump.quizzes.length,
    challenges: dump.challenges.length,
    activities: dump.activities.length,
  },
  assessment_complexity: {
    foundational_20q: allLessons.filter((l) => l.assessment.complexity === 'foundational').length,
    intermediate_30q: allLessons.filter((l) => l.assessment.complexity === 'intermediate').length,
    advanced_40q: allLessons.filter((l) => l.assessment.complexity === 'advanced').length,
  },
  planned_question_bank: {
    lesson_kc_presented_total: allLessons.reduce((s, l) => s + l.assessment.question_count, 0),
    lesson_kc_min_bank_total: allLessons.reduce((s, l) => s + l.assessment.min_bank_questions, 0),
    course_exam_presented_total: courses.reduce((s, c) => s + c.course_exam.presented_questions, 0),
    course_exam_target_bank_total: courses.reduce((s, c) => s + c.course_exam.target_bank_questions, 0),
    grand_total_bank_questions_planned:
      allLessons.reduce((s, l) => s + l.assessment.min_bank_questions, 0) +
      courses.reduce((s, c) => s + c.course_exam.target_bank_questions, 0),
  },
  practical_submission_levels: {
    level_1_guided_no_submission: allLessons.filter((l) => l.practical.level === 1).length,
    level_2_independent_optional: allLessons.filter((l) => l.practical.level === 2).length,
    level_3_required_admin_approval: allLessons.filter((l) => l.practical.level === 3).length,
  },
  phase_challenges: {
    total_planned_including_capstones: allPhases.filter((p) => p.phase_challenge).length,
    mid_course_phase_challenges: allPhases.filter((p) => p.phase_challenge && p.phase_challenge.type === 'phase_practical_challenge').length,
    course_capstones: allPhases.filter((p) => p.phase_challenge && p.phase_challenge.type === 'course_capstone').length,
  },
  video_slots: {
    recommended_pending_verification: allLessons.filter((l) => l.video.requirement === 'recommended').length,
    optional_pending_verification: allLessons.filter((l) => l.video.requirement === 'optional').length,
    not_needed: allLessons.filter((l) => l.video.requirement === 'not_needed').length,
    verified_embeddable_so_far: allLessons.filter((l) => l.video.status === 'verified').length,
  },
  writing_models: {
    model_a_fixed: allLessons.filter((l) => l.practical.writing_model === 'A').length,
    model_b_topic_choice: allLessons.filter((l) => l.practical.writing_model === 'B').length,
    model_c_learner_proposed: allLessons.filter((l) => l.practical.writing_model === 'C').length,
    non_writing_code_or_design: allLessons.filter((l) => !l.practical.writing_model).length,
  },
};

const register = {
  schema_version: '1.0.0',
  generated_at: new Date().toISOString(),
  baseline_source: 'supabase/proposals/20261221_pdf_92p_184l_curriculum_alignment.sql',
  policy_source: 'public/assets/aistudio/Paste_December_21__2026_-_4_37PM_75f07fd9',
  totals: stats,
  courses,
};

fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
fs.writeFileSync(OUT_JSON, JSON.stringify(register, null, 2));

// Build human-scannable Markdown summary
const mdLines = [];
mdLines.push('# Kord Stage 2: Complete Content Planning Register');
mdLines.push('');
mdLines.push(`> Authoritative baseline: **${stats.categories} categories · ${stats.approved_active_skills} approved flagship skills · ${stats.active_courses} active courses · ${stats.phases} phases · ${stats.lessons} lessons**`);
mdLines.push(`> Source structure: \`supabase/proposals/20261221_pdf_92p_184l_curriculum_alignment.sql\` (zero deletions; \`active-listening-diagnostic-inquiry\` preserved as archived).`);
mdLines.push(`> Machine-readable register: \`curriculum/stage2_register.json\`.`);
mdLines.push('');
mdLines.push('## 1. Portfolio Summary Totals');
mdLines.push('');
mdLines.push('| Metric | Count | Notes |');
mdLines.push('|---|---:|---|');
mdLines.push(`| Categories | ${stats.categories} | Official catalogue hierarchy |`);
mdLines.push(`| Approved active skills | ${stats.approved_active_skills} | Active Listening shares Communication & Public Speaking |`);
mdLines.push(`| Active courses | ${stats.active_courses} | 4 courses (8p/16l) + 10 courses (6p/12l) |`);
mdLines.push(`| Phases | ${stats.phases} | ${stats.phase_challenges.mid_course_phase_challenges} mid-course phase challenges + ${stats.phase_challenges.course_capstones} capstones |`);
mdLines.push(`| Lessons | ${stats.lessons} | 2 lessons per phase; 4–5 measurable objectives each |`);
mdLines.push(`| Foundational KCs (20 Q / 6m 40s) | ${stats.assessment_complexity.foundational_20q} | Min bank: 40 unique Q each |`);
mdLines.push(`| Intermediate KCs (30 Q / 10m 00s) | ${stats.assessment_complexity.intermediate_30q} | Min bank: 60 unique Q each |`);
mdLines.push(`| Advanced KCs (40 Q / 13m 20s) | ${stats.assessment_complexity.advanced_40q} | Min bank: 80 unique Q each |`);
mdLines.push(`| Planned lesson KC bank questions | ${stats.planned_question_bank.lesson_kc_min_bank_total.toLocaleString()} | Plus ${stats.planned_question_bank.course_exam_target_bank_total.toLocaleString()} across 14 × 50-Q course exams |`);
mdLines.push(`| Grand total question bank planned | ${stats.planned_question_bank.grand_total_bank_questions_planned.toLocaleString()} | Zero duplicates; server-side key withholding |`);
mdLines.push(`| Level 1 Guided Practice | ${stats.practical_submission_levels.level_1_guided_no_submission} | In-lesson practice; no admin marking queue |`);
mdLines.push(`| Level 2 Independent Practice | ${stats.practical_submission_levels.level_2_independent_optional} | Optional/non-blocking submission |`);
mdLines.push(`| Level 3 Required Assignments | ${stats.practical_submission_levels.level_3_required_admin_approval} | Formal submission + admin approval unlock gate |`);
mdLines.push(`| Video slots: recommended | ${stats.video_slots.recommended_pending_verification} | \`pending_verification\` (zero invented IDs) |`);
mdLines.push(`| Video slots: optional | ${stats.video_slots.optional_pending_verification} | \`pending_verification\` (zero invented IDs) |`);
mdLines.push(`| Video slots: not needed | ${stats.video_slots.not_needed} | Capstone/assembly lessons |`);
mdLines.push('');
mdLines.push('## 2. Batch Execution Plan (Stages 3–6)');
mdLines.push('');
mdLines.push('| Batch | Courses | Lessons |');
mdLines.push('|---:|---|---:|');
for (let b = 1; b <= 7; b++) {
  const bCourses = courses.filter((c) => c.development_batch === b);
  const bLessons = bCourses.reduce((s, c) => s + c.lesson_count, 0);
  mdLines.push(`| Batch ${b} | ${bCourses.map((c) => `\`${c.course_slug}\``).join(', ')} | ${bLessons} |`);
}
mdLines.push('');
mdLines.push('## 3. Course-by-Course Register (14 Courses · 92 Phases · 184 Lessons)');
mdLines.push('');

for (const c of courses) {
  mdLines.push(`### ${c.pdf_title} (\`${c.course_slug}\`)`);
  mdLines.push(`- **Category / Primary Skill:** ${c.category} → ${c.primary_skill_title} (\`${c.primary_skill_slug}\`)`);
  mdLines.push(`- **Structure:** ${c.phase_count} phases, ${c.lesson_count} lessons · **Batch:** ${c.development_batch}`);
  mdLines.push(`- **Course Final Exam:** 50 Q / 16m 40s (existing quiz \`${c.course_exam.existing_quiz_id}\`, currently ${c.course_exam.existing_bank_q_count} Q → target ${c.course_exam.target_bank_questions} Q)`);
  if (c.course_role_note) mdLines.push(`- **Scope Note:** ${c.course_role_note}`);
  mdLines.push('');
  mdLines.push('| Code | Lesson Title | Obj | KC Level (Bank) | Practical Level | Formats | Deadline | Model | Video |');
  mdLines.push('|---|---|---:|---|---|---|---|---|---|');
  for (const p of c.phases) {
    for (const l of p.lessons) {
      const mLabel = l.practical.writing_model ? `Model ${l.practical.writing_model}` : 'Artefact';
      mdLines.push(
        `| ${l.code} | ${l.pdf_title} | ${l.learning_objectives.length} | ${l.assessment.complexity} (${l.assessment.question_count}/${l.assessment.min_bank_questions}) | L${l.practical.level}${l.practical.formal_submission_required ? ' **REQ**' : ''} | ${l.practical.submission_formats.join(', ')} | ${l.practical.deadline_window_days}d | ${mLabel} | ${l.video.requirement} |`
      );
    }
    if (p.phase_challenge) {
      mdLines.push(
        `| P${p.phase_pos}⚡ | *Phase Challenge:* ${p.phase_challenge.title} | — | — | **Challenge** (${p.phase_challenge.type === 'course_capstone' ? 'Capstone' : 'Phase'}) | ${p.phase_challenge.submission_formats.join(', ')} | ${p.phase_challenge.deadline_window_days}d | — | — |`
      );
    }
  }
  mdLines.push('');
}

fs.writeFileSync(OUT_MD, mdLines.join('\n'));
console.log('Built Stage 2 Register:', JSON.stringify(stats, null, 2));
