/**
 * Legacy curriculum seed data (test-only; not the live catalogue): assessmentBankBuilder.js. Exports: computeLessonQuestionCount, enrichCurriculumAssessments.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
/**
 * Curriculum Assessment Bank Synthesis & Normalization Builder
 *
 * Ensures every course in Kord's seed has:
 * 1. A dedicated Lesson Assessment (`quizType: 'knowledge_check'`) for every lesson,
 *    with `questionCount` scaled between 20 and 40 based on lesson complexity,
 *    learning objectives, and instructional substance, backed by a larger
 *    published question bank (`questionCount + 8`) for repeat-minimizing random draws.
 * 2. A dedicated Final Course Assessment (`quizType: 'course_exam'`, `phaseId: null`,
 *    `lessonId: null`) presenting 50 questions drawn from a distinct 64+ published
 *    question bank testing cross-phase integration, practical decision-making, and
 *    course-level outcomes without copying individual lesson quiz questions.
 */

import { SECONDS_PER_QUESTION } from '../constants.js';

/** @param {string | undefined | null} text */
function normalizeKey(text) {
  return String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** @param {string | undefined | null} text @param {number} [maxLen] */
function compactPhrase(text, maxLen = 115) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  return (lastSpace > 40 ? sliced.slice(0, lastSpace) : sliced).replace(/[,:;.\-–]+$/, '') + '…';
}

/** @param {string | undefined | null} text */
function countWords(text) {
  const s = String(text || '').trim();
  if (!s) return 0;
  return s.split(/\s+/).length;
}

/**
 * Computes an authentic Lesson Assessment target question count in [20, 40]
 * proportional to lesson difficulty, learning objectives, instructional volume, and phase depth.
 *
 * @param {import('../../types/kord.d.ts').Course} course
 * @param {import('../../types/kord.d.ts').Phase} phase
 * @param {import('../../types/kord.d.ts').Lesson} lesson
 * @param {number} phaseIndex
 */
export function computeLessonQuestionCount(course, phase, lesson, phaseIndex = 0) {
  let score = 20;

  const diff = String(phase?.difficulty || course?.difficulty || 'Beginner').toLowerCase();
  if (diff.includes('advanced')) score += 6;
  else if (diff.includes('intermediate')) score += 3;

  const objCount = Array.isArray(lesson?.objectives) ? lesson.objectives.length : 0;
  if (objCount >= 4) score += 4;
  else if (objCount === 3) score += 2;
  else if (objCount === 2) score += 1;

  let words = countWords(lesson?.introduction) + countWords(lesson?.summary);
  for (const blk of lesson?.blocks || []) {
    words += countWords(blk.text) + countWords(blk.body) + countWords(blk.scenario);
    if (Array.isArray(blk.items)) {
      for (const item of blk.items) words += countWords(item);
    }
  }
  if (words >= 850) score += 5;
  else if (words >= 550) score += 3;
  else if (words >= 300) score += 1;

  if (phaseIndex >= 5) score += 3;
  else if (phaseIndex >= 2) score += 2;

  if (Number(lesson?.estMinutes || 0) >= 30) score += 2;

  return Math.max(20, Math.min(40, score));
}

/**
 * Rotates a 4-element options array so the correct answer lands at `targetIdx`,
 * eliminating positional bias in generated question banks.
 *
 * @param {string[]} options
 * @param {number} correctSourceIndex
 * @param {number} targetCorrectIndex
 */
function placeCorrectOption(options, correctSourceIndex, targetCorrectIndex) {
  const clean = options.slice();
  const desired = targetCorrectIndex % clean.length;
  if (desired !== correctSourceIndex) {
    const tmp = clean[desired];
    clean[desired] = clean[correctSourceIndex];
    clean[correctSourceIndex] = tmp;
  }
  return { options: clean, correctIndex: desired };
}

/**
 * Extracts structured instructional elements from a lesson for focused question synthesis.
 * @param {import('../../types/kord.d.ts').Lesson} lesson
 */
function extractLessonMaterials(lesson) {
  const definitions = [];
  const steps = [];
  const examples = [];
  const caseStudies = [];
  const callouts = [];
  const paragraphs = [];
  const legacyChecks = [];

  for (const blk of lesson?.blocks || []) {
    if (!blk) continue;
    if (blk.type === 'definition' && blk.term && (blk.text || blk.meaning)) {
      definitions.push({ term: blk.term, meaning: blk.text || blk.meaning || '' });
    } else if (blk.type === 'steps' && Array.isArray(blk.items) && blk.items.length > 0) {
      steps.push({ title: blk.title || lesson.title, items: blk.items });
    } else if (blk.type === 'example' && (blk.body || blk.text)) {
      examples.push({ title: blk.title || 'Worked Example', body: blk.body || blk.text || '' });
    } else if (blk.type === 'case_study' && (blk.text || blk.scenario)) {
      caseStudies.push({
        title: blk.title || 'Applied Scenario',
        scenario: blk.text || blk.scenario || '',
        takeaway: blk.takeaway || '',
      });
    } else if (blk.type === 'callout' && blk.text) {
      callouts.push({ title: blk.title || 'Key Practice Note', text: blk.text });
    } else if (blk.type === 'paragraph' && blk.text) {
      paragraphs.push(blk.text);
    } else if (blk.type === 'knowledge_check' && blk.prompt && Array.isArray(blk.options) && blk.options.length >= 2) {
      legacyChecks.push(blk);
    }
  }

  return {
    definitions,
    steps,
    examples,
    caseStudies,
    callouts,
    paragraphs,
    legacyChecks,
  };
}

/**
 * Generates at least `bankSize` unique published questions specifically testing a single lesson.
 * @param {{
 *   course: import('../../types/kord.d.ts').Course;
 *   phase: import('../../types/kord.d.ts').Phase;
 *   lesson: import('../../types/kord.d.ts').Lesson;
 *   courseDefinitions: Array<{ term: string; meaning: string; lessonTitle: string }>;
 *   courseLessonTitles: string[];
 *   quizId: string;
 *   bankSize: number;
 * }} params
 */
function buildLessonQuestionBank({
  course,
  phase,
  lesson,
  courseDefinitions,
  courseLessonTitles,
  quizId,
  bankSize,
}) {
  const mat = extractLessonMaterials(lesson);
  const objectives = Array.isArray(lesson.objectives) ? lesson.objectives.filter(Boolean) : [];
  const takeaways = Array.isArray(lesson.takeaways) ? lesson.takeaways.filter(Boolean) : [];
  const siblingTitles = courseLessonTitles.filter((t) => t !== lesson.title);
  const otherDefs = courseDefinitions.filter(
    (d) => !mat.definitions.some((ld) => ld.term === d.term)
  );

  /** @type {Array<{ questionType: string; difficulty: string; marks: number; prompt: string; options: string[]; correctIndex: number; explanation: string }>} */
  const candidates = [];
  const seenPrompts = new Set();

  /** @param {typeof candidates[number]} item */
  const pushUnique = (item) => {
    const key = normalizeKey(item.prompt);
    if (!key || seenPrompts.has(key)) return;
    if (!Array.isArray(item.options) || item.options.length < 2) return;
    seenPrompts.add(key);
    candidates.push(item);
  };

  // 1. Existing authored knowledge checks embedded in the lesson
  for (let i = 0; i < mat.legacyChecks.length; i++) {
    const lc = mat.legacyChecks[i];
    const opts = Array.isArray(lc.options) ? lc.options.slice() : [];
    pushUnique({
      questionType: 'multiple_choice',
      difficulty: 'medium',
      marks: 1,
      prompt: String(lc.prompt || ''),
      options: opts,
      correctIndex: Math.min(Math.max(0, Number(lc.correctIndex ?? 0)), Math.max(0, opts.length - 1)),
      explanation:
        lc.explanation ||
        `This directly verifies a core concept taught in "${lesson.title}".`,
    });
  }

  // 2. Learning objective questions (what & why)
  objectives.forEach((obj, idx) => {
    const cleanObj = compactPhrase(obj, 105);
    const otherTitleA = siblingTitles[idx % Math.max(1, siblingTitles.length)] || 'Unrelated administrative routing';
    const otherTitleB = siblingTitles[(idx + 2) % Math.max(1, siblingTitles.length)] || 'Deferred post-delivery reporting';
    const arranged = placeCorrectOption(
      [
        cleanObj,
        `Skip ${compactPhrase(otherTitleA, 55)} in favour of unverified assumptions`,
        `Replace practical standards from "${lesson.title}" with ad-hoc guesswork`,
        `Postpone checking "${compactPhrase(otherTitleB, 55)}" until after final sign-off`,
      ],
      0,
      idx + 1
    );
    pushUnique({
      questionType: 'multiple_choice',
      difficulty: 'medium',
      marks: 1,
      prompt: `Which learning outcome is directly developed through "${lesson.title}" in ${phase.title}?`,
      options: arranged.options,
      correctIndex: arranged.correctIndex,
      explanation: `"${lesson.title}" explicitly targets the capability to ${cleanObj.toLowerCase()}.`,
    });

    const appArranged = placeCorrectOption(
      [
        `Apply structured principles from "${lesson.title}" to ${cleanObj.toLowerCase()}`,
        'Rely solely on memory without verifying evidence against stated criteria',
        'Copy an unrelated workflow without adapting to task constraints',
        'Ignore intermediate checks and evaluate only after stakeholder handoff',
      ],
      0,
      idx + 2
    );
    pushUnique({
      questionType: 'scenario',
      difficulty: 'medium',
      marks: 1,
      prompt: `While completing a real project tied to "${lesson.title}", what best demonstrates mastery of "${cleanObj}"?`,
      options: appArranged.options,
      correctIndex: appArranged.correctIndex,
      explanation: `Demonstrating "${cleanObj}" requires applying the lesson's explicit methods and verification steps rather than guessing.`,
    });
  });

  // 3. Definition / terminology discrimination questions
  mat.definitions.forEach((def, idx) => {
    const distractors = otherDefs.slice(idx, idx + 3).map((d) => compactPhrase(d.meaning, 105));
    while (distractors.length < 3) {
      distractors.push(
        [
          'An informal shortcut that bypasses quality verification and stakeholder review',
          'A purely decorative convention unrelated to operational execution',
          'A late-stage fix applied only when foundational requirements are omitted',
        ][distractors.length]
      );
    }
    const arranged = placeCorrectOption(
      [compactPhrase(def.meaning, 110), ...distractors],
      0,
      idx + 1
    );
    pushUnique({
      questionType: 'multiple_choice',
      difficulty: 'medium',
      marks: 1,
      prompt: `In the context of "${lesson.title}", how is "${def.term}" accurately defined?`,
      options: arranged.options,
      correctIndex: arranged.correctIndex,
      explanation: `${def.term}: ${def.meaning}`,
    });

    const termDistractors = otherDefs.slice(idx + 1, idx + 4).map((d) => d.term);
    while (termDistractors.length < 3) {
      termDistractors.push(
        ['Ad-hoc workaround', 'Scope drift', 'Unverified assumption'][termDistractors.length]
      );
    }
    const termArranged = placeCorrectOption([def.term, ...termDistractors], 0, idx + 3);
    pushUnique({
      questionType: 'multiple_choice',
      difficulty: 'medium',
      marks: 1,
      prompt: `Which concept taught in "${lesson.title}" corresponds to: "${compactPhrase(def.meaning, 110)}"?`,
      options: termArranged.options,
      correctIndex: termArranged.correctIndex,
      explanation: `"${def.term}" captures that exact principle in ${course.title}.`,
    });
  });

  // 4. Workflow steps & sequencing questions
  mat.steps.forEach((st, sIdx) => {
    const items = st.items.filter(Boolean);
    if (items.length >= 2) {
      const firstStep = compactPhrase(items[0], 100);
      const lastStep = compactPhrase(items[items.length - 1], 100);
      const midStep = compactPhrase(items[Math.min(1, items.length - 1)], 100);

      const firstArr = placeCorrectOption(
        [
          firstStep,
          lastStep,
          'Skip foundational framing and jump straight to final delivery',
          'Collect feedback only after publishing unreviewed outputs',
        ],
        0,
        sIdx + 1
      );
      pushUnique({
        questionType: 'scenario',
        difficulty: 'medium',
        marks: 1,
        prompt: `When executing "${st.title}" from "${lesson.title}", what should happen at the very start of the workflow?`,
        options: firstArr.options,
        correctIndex: firstArr.correctIndex,
        explanation: `Starting with "${firstStep}" establishes the conditions required for every downstream step.`,
      });

      const lastArr = placeCorrectOption(
        [
          lastStep,
          firstStep,
          'Discard intermediate checks once the initial draft looks plausible',
          'Delegate validation without stating acceptance criteria',
        ],
        0,
        sIdx + 2
      );
      pushUnique({
        questionType: 'multiple_choice',
        difficulty: 'hard',
        marks: 1,
        prompt: `Before marking "${st.title}" complete in "${lesson.title}", which closing step must be completed?`,
        options: lastArr.options,
        correctIndex: lastArr.correctIndex,
        explanation: `Completing "${lastStep}" confirms output quality and alignment before moving forward.`,
      });

      if (items.length >= 3) {
        const orderArr = placeCorrectOption(
          [
            `${compactPhrase(items[0], 45)} -> ${compactPhrase(items[1], 45)}`,
            `${compactPhrase(items[items.length - 1], 45)} -> ${compactPhrase(items[0], 45)}`,
            `Skip ${compactPhrase(midStep, 45)} completely`,
            'Execute final audit before preparing initial inputs',
          ],
          0,
          sIdx
        );
        pushUnique({
          questionType: 'multiple_choice',
          difficulty: 'hard',
          marks: 1,
          prompt: `Which step progression accurately preserves causal order in "${st.title}"?`,
          options: orderArr.options,
          correctIndex: orderArr.correctIndex,
          explanation: `Proper execution sequences ${compactPhrase(items[0], 60)} ahead of ${compactPhrase(items[1], 60)}.`,
        });
      }

      // Per-step diagnostic questions
      items.forEach((stepText, itemIdx) => {
        const cleanStep = compactPhrase(stepText, 100);
        const stepArr = placeCorrectOption(
          [
            `It keeps "${st.title}" verifiable and prevents downstream rework`,
            'It replaces the need for all subsequent review checkpoints',
            'It applies only when working completely without constraints',
            'It eliminates the need to state measurable outcomes',
          ],
          0,
          itemIdx + sIdx + 1
        );
        pushUnique({
          questionType: 'scenario',
          difficulty: 'medium',
          marks: 1,
          prompt: `During "${lesson.title}", why is step ${itemIdx + 1} ("${cleanStep}") critical within "${st.title}"?`,
          options: stepArr.options,
          correctIndex: stepArr.correctIndex,
          explanation: `Including "${cleanStep}" ensures quality control and predictable outcomes across the workflow.`,
        });
      });
    }
  });

  // 5. Case study & worked example questions
  mat.caseStudies.forEach((cs, cIdx) => {
    const takeaway = compactPhrase(cs.takeaway || cs.scenario, 110);
    const arr = placeCorrectOption(
      [
        takeaway,
        'Avoid diagnosing the underlying cause and repeat the initial flawed approach',
        'Rely on undocumented assumptions rather than observable evidence',
        'Treat early friction as permanent rather than an actionable signal',
      ],
      0,
      cIdx + 2
    );
    pushUnique({
      questionType: 'case_study',
      difficulty: 'hard',
      marks: 1,
      prompt: `In the "${cs.title}" scenario from "${lesson.title}", which key insight resolves the challenge?`,
      options: arr.options,
      correctIndex: arr.correctIndex,
      explanation: cs.takeaway || `The "${cs.title}" case study demonstrates applying disciplined diagnosis from "${lesson.title}".`,
    });
  });

  mat.examples.forEach((ex, eIdx) => {
    const arr = placeCorrectOption(
      [
        `It translates abstract guidance from "${lesson.title}" into an inspectable pattern you can reproduce and verify`,
        'It guarantees results without adapting parameters to real project constraints',
        'It replaces the need for practical testing or reflection',
        'It only works when previous lessons in the phase are ignored',
      ],
      0,
      eIdx + 1
    );
    pushUnique({
      questionType: 'scenario',
      difficulty: 'medium',
      marks: 1,
      prompt: `What is the main operational value of the "${ex.title}" illustration in "${lesson.title}"?`,
      options: arr.options,
      correctIndex: arr.correctIndex,
      explanation: `Worked examples like "${ex.title}" bridge conceptual principles and repeatable practical execution.`,
    });
  });

  // 6. Takeaways & Callouts
  takeaways.forEach((tk, tIdx) => {
    const cleanTk = compactPhrase(tk, 110);
    const arr = placeCorrectOption(
      [
        cleanTk,
        'Prioritize speed over accuracy by omitting verification steps',
        'Treat practitioner standards as optional unless errors escalate',
        'Separate planning from observable user or stakeholder outcomes',
      ],
      0,
      tIdx + 2
    );
    pushUnique({
      questionType: 'multiple_choice',
      difficulty: 'medium',
      marks: 1,
      prompt: `Which core takeaway best reflects the standards taught in "${lesson.title}"?`,
      options: arr.options,
      correctIndex: arr.correctIndex,
      explanation: `Key lesson takeaway: ${tk}`,
    });
  });

  mat.callouts.forEach((co, idx) => {
    const cleanCo = compactPhrase(co.text, 110);
    const arr = placeCorrectOption(
      [
        cleanCo,
        'Bypass review checklists whenever timelines appear tight',
        'Assume stakeholders share implicit terminology without confirmation',
        'Wait until after final submission to verify basic structural soundness',
      ],
      0,
      idx + 1
    );
    pushUnique({
      questionType: 'multiple_choice',
      difficulty: 'medium',
      marks: 1,
      prompt: `According to the "${co.title}" guidance in "${lesson.title}", which practice should you consistently follow?`,
      options: arr.options,
      correctIndex: arr.correctIndex,
      explanation: `${co.title}: ${co.text}`,
    });
  });

  // 7. Key lesson summary / paragraph synthesis / true-false items to always meet full bankSize cleanly
  if (lesson.summary) {
    const arr = placeCorrectOption(
      [
        compactPhrase(lesson.summary, 110),
        'Focus solely on surface formatting while leaving core mechanics unverified',
        `Ignore ${phase.title} alignment and optimise for isolated one-off outputs`,
        'Assume initial drafts require zero structured review or refinement',
      ],
      0,
      1
    );
    pushUnique({
      questionType: 'multiple_choice',
      difficulty: 'medium',
      marks: 1,
      prompt: `Which statement most accurately summarizes the central discipline of "${lesson.title}"?`,
      options: arr.options,
      correctIndex: arr.correctIndex,
      explanation: lesson.summary,
    });
  }

  // Deterministic competency / application variants anchored to this exact lesson until bankSize is satisfied
  const focusAngles = [
    {
      stem: `A teammate rushing through "${lesson.title}" skips explicit checks before submitting work. What risk does this create first?`,
      correct: 'Avoidable errors and misaligned assumptions surface later as expensive rework',
      distractors: [
        'Accuracy improves automatically through faster turnaround',
        'Downstream steps require less verification',
        'Stakeholders no longer need clear deliverables',
      ],
    },
    {
      stem: `When reviewing deliverables built using "${lesson.title}", what provides the strongest proof of readiness?`,
      correct: `Measurable alignment against the criteria and examples taught in "${lesson.title}"`,
      distractors: [
        'Personal confidence without checking against objective criteria',
        'Using complex terminology regardless of practical clarity',
        'Matching superficial styling while ignoring underlying constraints',
      ],
    },
    {
      stem: `True or False: Mastering "${lesson.title}" requires both conceptual understanding and verifiable practical application.`,
      qType: 'true_false',
      options: ['True', 'False'],
      correctIndex: 0,
      explanation: `Kord competency requires combining accurate mental models with practical execution across "${lesson.title}".`,
    },
    {
      stem: `True or False: In "${lesson.title}", skipping diagnostic verification when a deadline is tight guarantees higher long-term reliability.`,
      qType: 'true_false',
      options: ['True', 'False'],
      correctIndex: 1,
      explanation: 'Skipping verification hides defects until late stages where fixes are slower and costlier.',
    },
    {
      stem: `How does "${lesson.title}" prepare learners for subsequent work in "${phase.title}"?`,
      correct: `By establishing repeatable judgment and baseline quality habits needed in ${phase.title}`,
      distractors: [
        'By replacing hands-on execution with passive memorization alone',
        'By isolating concepts so they never connect to later modules',
        'By eliminating the need to inspect real edge cases',
      ],
    },
    {
      stem: `If two solutions satisfy a surface check in "${lesson.title}" but one fails under realistic edge cases, how should a practitioner respond?`,
      correct: 'Diagnose the root constraint and refine the solution until edge cases hold reliably',
      distractors: [
        'Ship the fragile option and document the failure as expected',
        'Remove the edge-case test so the check reports green',
        'Restart the entire project without inspecting what failed',
      ],
    },
  ];

  const applicationContexts = [
    ...objectives.map((o) => compactPhrase(o, 55)),
    ...mat.steps.flatMap((s) => s.items.map((it) => compactPhrase(it, 55))),
    ...mat.definitions.map((d) => compactPhrase(d.term, 55)),
    ...mat.callouts.map((c) => compactPhrase(c.title, 55)),
    ...takeaways.map((t) => compactPhrase(t, 55)),
  ].filter(Boolean);

  let pass = 0;
  while (candidates.length < bankSize && pass < 96) {
    const angleIdx = pass % focusAngles.length;
    const round = Math.floor(pass / focusAngles.length);
    const angle = focusAngles[angleIdx];
    const focusTopic =
      applicationContexts[pass % Math.max(1, applicationContexts.length)] || lesson.title;
    const suffix =
      round === 0
        ? ''
        : ` (Case ${round} — Focus: ${compactPhrase(focusTopic, 52)})`;

    if (angle.qType === 'true_false') {
      pushUnique({
        questionType: 'true_false',
        difficulty: 'easy',
        marks: 1,
        prompt: `${angle.stem}${suffix}`,
        options: (angle.options || ['True', 'False']).slice(),
        correctIndex: angle.correctIndex ?? 0,
        explanation: angle.explanation || '',
      });
    } else {
      const arranged = placeCorrectOption(
        [angle.correct || '', ...(angle.distractors || [])],
        0,
        (pass + 2) % 4
      );
      pushUnique({
        questionType: pass % 2 === 0 ? 'scenario' : 'multiple_choice',
        difficulty: pass % 3 === 0 ? 'hard' : 'medium',
        marks: 1,
        prompt: `${angle.stem}${suffix}`,
        options: arranged.options,
        correctIndex: arranged.correctIndex,
        explanation: `Grounded in "${lesson.title}": ${angle.correct}.`,
      });
    }
    pass += 1;
  }

  return candidates.slice(0, bankSize).map((item, idx) => ({
    id: `${quizId}-q-${idx + 1}`,
    position: idx + 1,
    questionType: item.questionType,
    difficulty: item.difficulty,
    marks: item.marks || 1,
    prompt: item.prompt,
    contextText: '',
    options: item.options,
    correctIndex: item.correctIndex,
    explanation: item.explanation,
    publicationStatus: 'published',
  }));
}

/**
 * Generates a distinct 64+ question bank for a Course Final Exam (50 questions drawn per attempt),
 * explicitly excluding any prompts already used in that course's lesson assessments.
 *
 * @param {{
 *   course: import('../../types/kord.d.ts').Course;
 *   challenge: import('../../types/kord.d.ts').Challenge | null | undefined;
 *   existingQuestions: Array<Record<string, any>>;
 *   lessonPromptSet: Set<string>;
 *   quizId: string;
 *   bankSize: number;
 * }} params
 */
function buildCourseFinalQuestionBank({
  course,
  challenge,
  existingQuestions,
  lessonPromptSet,
  quizId,
  bankSize,
}) {
  /** @type {Array<Record<string, any>>} */
  const candidates = [];
  const seenPrompts = new Set();

  /** @param {Record<string, any>} item */
  const pushDistinct = (item) => {
    const key = normalizeKey(item.prompt);
    if (!key || seenPrompts.has(key) || lessonPromptSet.has(key)) return;
    if (!Array.isArray(item.options) || item.options.length < 2) return;
    seenPrompts.add(key);
    candidates.push(item);
  };

  // Preserve existing course-final authored questions first (assuming not duplicates of lesson questions)
  for (const eq of existingQuestions || []) {
    pushDistinct({
      id: eq.id,
      questionType: eq.questionType || 'multiple_choice',
      difficulty: eq.difficulty || 'medium',
      marks: eq.marks || 1,
      prompt: eq.prompt,
      contextText: eq.contextText || '',
      options: eq.options || [],
      correctIndex: eq.correctIndex ?? 0,
      correctIndices: eq.correctIndices || null,
      acceptedAnswers: eq.acceptedAnswers || null,
      correctOrder: eq.correctOrder || null,
      explanation: eq.explanation || `Assesses cross-module mastery in ${course.title}.`,
      publicationStatus: 'published',
    });
  }

  const phases = course.phases || [];
  const outcomes = course.outcomes || [];
  const rubric = challenge?.rubric || [];

  // 1. Cross-phase integration & architecture questions (every pair of adjacent phases)
  for (let i = 0; i < phases.length; i++) {
    const pA = phases[i];
    const pB = phases[(i + 1) % Math.max(1, phases.length)];
    const arr = placeCorrectOption(
      [
        `Foundations built in "${pA.title}" supply the quality criteria and structure required for "${pB.title}" to hold under real constraints`,
        `"${pB.title}" replaces everything learned in "${pA.title}" so earlier habits should be discarded`,
        `Practitioners should evaluate "${pA.title}" only after completing unrelated external tasks`,
        `Both phases operate independently without sharing definitions, constraints, or quality criteria`,
      ],
      0,
      i + 1
    );
    pushDistinct({
      questionType: 'scenario',
      difficulty: 'hard',
      marks: 1,
      prompt: `Across ${course.title}, how does mastery in Phase ${pA.position} ("${pA.title}") directly govern success in "${pB.title}"?`,
      options: arr.options,
      correctIndex: arr.correctIndex,
      explanation: `Course mastery links phases cumulatively: "${pA.title}" establishes inputs and standards consumed by "${pB.title}".`,
    });

    // Phase-level tradeoff decision
    const pObj = (pA.objectives && pA.objectives[0]) || pA.summary || pA.title;
    const tradeArr = placeCorrectOption(
      [
        `Prioritize verifiable alignment with "${compactPhrase(pObj, 85)}" before expanding scope`,
        'Add extra unrequested surface polish while leaving core phase objectives untested',
        'Defer all verification from this phase until the final course deadline',
        'Treat phase deliverables as optional when confident in earlier lessons',
      ],
      0,
      i + 2
    );
    pushDistinct({
      questionType: 'case_study',
      difficulty: 'hard',
      marks: 1,
      prompt: `A practitioner under time pressure in ${course.title} faces a trade-off during "${pA.title}". Which decision preserves long-term competency?`,
      options: tradeArr.options,
      correctIndex: tradeArr.correctIndex,
      explanation: `Protecting "${compactPhrase(pObj, 85)}" preserves structural integrity across downstream course phases.`,
    });
  }

  // 2. Course-level outcome synthesis questions (3 questions per course outcome)
  outcomes.forEach((outcome, oIdx) => {
    const cleanOut = compactPhrase(outcome, 105);
    const arr = placeCorrectOption(
      [
        `Combined multi-phase evidence showing you can ${cleanOut.toLowerCase()}`,
        'Memorizing isolated definitions without applying them in realistic workflows',
        'Completing only the first introductory reading in the course',
        'Submitting unreviewed work without verifying against acceptance standards',
      ],
      0,
      oIdx + 1
    );
    pushDistinct({
      questionType: 'multiple_choice',
      difficulty: 'medium',
      marks: 1,
      prompt: `Which learner evidence best proves overall attainment of the ${course.title} outcome: "${cleanOut}"?`,
      options: arr.options,
      correctIndex: arr.correctIndex,
      explanation: `Course outcomes measure applied integration across phases: ${outcome}`,
    });

    const diagArr = placeCorrectOption(
      [
        `Audit earlier phase constraints and fix the root gap blocking "${compactPhrase(outcome, 60)}"`,
        'Ignore the failing signal and proceed immediately to stakeholder delivery',
        'Rewrite cosmetic details without examining workflow structure',
        'Wait for post-launch complaints to identify missing requirements',
      ],
      0,
      oIdx + 3
    );
    pushDistinct({
      questionType: 'scenario',
      difficulty: 'hard',
      marks: 1,
      prompt: `Near the end of ${course.title}, an audit shows your project falls short on "${cleanOut}". What is the strongest corrective step?`,
      options: diagArr.options,
      correctIndex: diagArr.correctIndex,
      explanation: `Tracing failures back to foundational phase constraints fixes defects cleanly rather than masking symptoms.`,
    });
  });

  // 3. Capstone challenge rubric & verification judgment questions
  rubric.forEach((crit, rIdx) => {
    const arr = placeCorrectOption(
      [
        compactPhrase(crit.description || crit.label, 110),
        'Completing only surface aesthetics without fulfilling functional or structural requirements',
        'Skipping practical verification because theoretical concepts were read earlier',
        'Relying on default boilerplate without adapting to the stated brief',
      ],
      0,
      rIdx + 2
    );
    pushDistinct({
      questionType: 'multiple_choice',
      difficulty: 'medium',
      marks: 1,
      prompt: `For the ${course.title} capstone evaluation criterion "${crit.label}", what satisfies full competency expectations?`,
      options: arr.options,
      correctIndex: arr.correctIndex,
      explanation: `${crit.label}: ${crit.description || 'Verified through reviewed practical execution.'}`,
    });
  });

  // 4. Whole-course problem-solving & competency distinction pool until bankSize (64+) is reached
  const courseDimensions = [
    {
      prompt: `In ${course.title}, why does Kord distinguish conceptual assessment mastery from Verified practical competence?`,
      correct: 'Passing exams verifies conceptual understanding, whereas Verified status also requires approved real-world capstone execution',
      distractors: [
        'Because final exams alone automatically unlock Verified status without practical work',
        'Because practical capstones skip all conceptual reasoning',
        'Because assessments are purely optional once a user enrolls',
      ],
    },
    {
      prompt: `When integrating skills from all ${phases.length} phases of ${course.title} on a client or team project, which sequencing rule prevents late-stage failure?`,
      correct: 'Lock foundational requirements, structure, and verification checks before investing in advanced refinements',
      distractors: [
        'Finalize advanced refinements first and retroactively adjust core requirements',
        'Work through phases in random order to save planning overhead',
        'Skip intermediate milestones and test only once at final sign-off',
      ],
    },
    {
      prompt: `True or False: Passing the ${course.title} Final Course Assessment proves you have completed all approved practical capstone deliverables.`,
      qType: 'true_false',
      options: ['True', 'False'],
      correctIndex: 1,
      explanation: 'Practical verification additionally requires completing and earning approval on the practical project submission.',
    },
    {
      prompt: `If an audit reveals conflicting trade-offs between speed and quality standards learned across ${course.title}, what should guide the practitioner?`,
      correct: 'Preserve core safety, clarity, and stakeholder accuracy while scoping non-essential additions cleanly',
      distractors: [
        'Sacrifice accuracy and accessibility first so delivery stays fast',
        'Conceal known flaws from reviewers to meet an arbitrary milestone',
        'Abandon structured processes altogether during time-constrained work',
      ],
    },
  ];

  for (const dim of courseDimensions) {
    if (dim.qType === 'true_false') {
      pushDistinct({
        questionType: 'true_false',
        difficulty: 'easy',
        marks: 1,
        prompt: dim.prompt,
        options: dim.options,
        correctIndex: dim.correctIndex,
        explanation: dim.explanation,
      });
    } else {
      const arr = placeCorrectOption([dim.correct || '', ...(dim.distractors || [])], 0, candidates.length % 4);
      pushDistinct({
        questionType: 'scenario',
        difficulty: 'hard',
        marks: 1,
        prompt: dim.prompt,
        options: arr.options,
        correctIndex: arr.correctIndex,
        explanation: dim.correct,
      });
    }
  }

  // Synthesize rich phase-pair & cross-lesson integration scenarios until bankSize is comfortably met
  let iter = 0;
  const allLessons = phases.flatMap((p) => (p.lessons || []).map((l) => ({ phase: p, lesson: l })));
  while (candidates.length < bankSize && iter < 120) {
    const a = allLessons[iter % Math.max(1, allLessons.length)];
    const b = allLessons[(iter + Math.max(2, Math.floor(allLessons.length / 2))) % Math.max(1, allLessons.length)];
    const c = outcomes[iter % Math.max(1, outcomes.length)] || course.description;
    const scenarioFocus = [
      `When combining principles from "${a?.lesson?.title || course.title}" with "${b?.lesson?.title || course.title}", what signals a production-ready workflow?`,
      `During a comprehensive review of a ${course.title} project spanning "${a?.phase?.title || 'early modules'}" and "${b?.phase?.title || 'later modules'}", which defect requires immediate remediation?`,
      `A cross-functional stakeholder asks why practices from "${a?.lesson?.title || course.title}" are still enforced during "${b?.phase?.title || 'final delivery'}". What is the soundest explanation?`,
      `Which integration decision best connects "${a?.lesson?.title || course.title}" to achieving "${compactPhrase(c, 75)}" across the full course?`,
    ][iter % 4];

    const correctOpt = [
      `Verifying inputs from "${compactPhrase(a?.lesson?.title, 45)}" explicitly satisfy constraints in "${compactPhrase(b?.lesson?.title, 45)}"`,
      `Critical breakdown where foundational standards from "${compactPhrase(a?.phase?.title, 45)}" were bypassed before "${compactPhrase(b?.phase?.title, 45)}"`,
      `Because downstream quality in "${compactPhrase(b?.phase?.title, 45)}" depends directly on disciplined habits from "${compactPhrase(a?.lesson?.title, 45)}"`,
      `Applying "${compactPhrase(a?.lesson?.title, 45)}" as an ongoing quality gate rather than a one-time checkbox`,
    ][iter % 4];

    const arr = placeCorrectOption(
      [
        correctOpt,
        'Treating each module as isolated so earlier constraints never inform later decisions',
        'Relying on unverified intuition when integrating multi-stage deliverables',
        'Removing validation checkpoints to shorten handoff documentation',
      ],
      0,
      (iter + 1) % 4
    );

    pushDistinct({
      questionType: iter % 2 === 0 ? 'scenario' : 'case_study',
      difficulty: iter % 3 === 0 ? 'hard' : 'medium',
      marks: 1,
      prompt: `${scenarioFocus} [Synthesis #${iter + 1}]`.replace(/ \[Synthesis #\d+\]$/, iter >= 32 ? ` (Scenario Case ${iter + 1})` : ''),
      options: arr.options,
      correctIndex: arr.correctIndex,
      explanation: `Comprehensive course decision-making in ${course.title} connects "${a?.lesson?.title}" with "${b?.lesson?.title}".`,
    });
    iter += 1;
  }

  return candidates.slice(0, bankSize).map((item, idx) => ({
    id: item.id || `${quizId}-q-${idx + 1}`,
    position: idx + 1,
    questionType: String(item.questionType || 'multiple_choice'),
    difficulty: String(item.difficulty || 'medium'),
    marks: Number(item.marks || 1),
    prompt: String(item.prompt || ''),
    contextText: String(item.contextText || ''),
    options: Array.isArray(item.options) ? item.options : [],
    correctIndex: Number(item.correctIndex ?? 0),
    correctIndices: Array.isArray(item.correctIndices) ? item.correctIndices : null,
    acceptedAnswers: Array.isArray(item.acceptedAnswers) ? item.acceptedAnswers : null,
    correctOrder: Array.isArray(item.correctOrder) ? item.correctOrder : null,
    explanation: String(item.explanation || ''),
    publicationStatus: 'published',
  }));
}

/**
 * Enriches the full seeded curriculum with:
 * - Scaled 20-40q Lesson Assessments (+ bank buffer) for every lesson in every course.
 * - Distinct 50q Final Course Assessments (64-question bank, `phaseId: null, lessonId: null`) for every course.
 *
 * @param {{
 *   courses: import('../../types/kord.d.ts').Course[];
 *   quizzes: import('../../types/kord.d.ts').Quiz[];
 *   privateQuizAnswers: Record<string, import('../../types/kord.d.ts').QuizAnswerKey>;
 *   challenges: import('../../types/kord.d.ts').Challenge[];
 * }} seed
 */
export function enrichCurriculumAssessments({ courses, quizzes, privateQuizAnswers, challenges }) {
  const challengeByCourseId = new Map();
  for (const ch of challenges || []) {
    if (ch?.courseId) challengeByCourseId.set(ch.courseId, ch);
  }

  /** @type {Record<string, Set<string>>} */
  const lessonPromptsByCourse = {};

  for (const course of courses || []) {
    const courseLessons = [];
    const courseDefs = [];
    for (const phase of course.phases || []) {
      for (const lesson of phase.lessons || []) {
        courseLessons.push({ phase, lesson });
        for (const blk of lesson.blocks || []) {
          if (blk?.type === 'definition' && blk.term && (blk.text || blk.meaning)) {
            courseDefs.push({
              term: blk.term,
              meaning: blk.text || blk.meaning || '',
              lessonTitle: lesson.title,
            });
          }
        }
      }
    }
    const courseLessonTitles = courseLessons.map((x) => x.lesson.title);
    const lessonPromptSet = new Set();
    lessonPromptsByCourse[course.id] = lessonPromptSet;

    // 1. Ensure every lesson has a dedicated Lesson Assessment (20-40 questions drawn from larger bank)
    const phases = course.phases || [];
    for (let pIdx = 0; pIdx < phases.length; pIdx++) {
      const phase = phases[pIdx];
      for (const lesson of phase.lessons || []) {
        const existingLessonQuiz = quizzes.find(
          (q) => q.lessonId === lesson.id && q.quizType === 'knowledge_check'
        );
        if (existingLessonQuiz) {
          existingLessonQuiz.secondsPerQuestion = existingLessonQuiz.secondsPerQuestion || SECONDS_PER_QUESTION;
          existingLessonQuiz.publicationStatus = existingLessonQuiz.publicationStatus || 'published';
          existingLessonQuiz.shuffleQuestions = true;
          if (!existingLessonQuiz.questionCount) {
            existingLessonQuiz.questionCount = (existingLessonQuiz.questions || []).length;
          }
          for (const q of existingLessonQuiz.questions || []) {
            q.publicationStatus = q.publicationStatus || 'published';
            lessonPromptSet.add(normalizeKey(q.prompt));
          }
          continue;
        }

        const quizId = `quiz-${lesson.id}`;
        const targetCount = computeLessonQuestionCount(course, phase, lesson, pIdx);
        const bankSize = targetCount + 8;
        const rawBank = buildLessonQuestionBank({
          course,
          phase,
          lesson,
          courseDefinitions: courseDefs,
          courseLessonTitles,
          quizId,
          bankSize,
        });

        const cleanQuestions = rawBank.map((q) => {
          lessonPromptSet.add(normalizeKey(q.prompt));
          privateQuizAnswers[q.id] = {
            correctIndex: q.correctIndex ?? 0,
            correctIndices: null,
            acceptedAnswers: null,
            correctOrder: null,
            explanation: q.explanation || '',
          };
          return {
            id: q.id,
            position: q.position,
            questionType: q.questionType,
            difficulty: q.difficulty,
            marks: q.marks,
            prompt: q.prompt,
            contextText: q.contextText || '',
            options: q.options,
            publicationStatus: 'published',
          };
        });

        quizzes.push({
          id: quizId,
          skillId: course.skillId,
          courseId: course.id,
          phaseId: phase.id,
          lessonId: lesson.id,
          quizType: 'knowledge_check',
          title: `${lesson.title} — Lesson Assessment`,
          description: `Assess your mastery of "${lesson.title}" (${targetCount} questions drawn from a ${cleanQuestions.length}-question bank; 20 seconds per question).`,
          passPercent: 70,
          questionCount: targetCount,
          secondsPerQuestion: SECONDS_PER_QUESTION,
          timeLimitMinutes: Math.ceil((targetCount * SECONDS_PER_QUESTION) / 60),
          publicationStatus: 'published',
          maxAttempts: null,
          shuffleQuestions: true,
          requiresManualReview: false,
          questions: cleanQuestions,
        });
      }
    }

    // 2. Ensure every course has a Final Course Assessment with 50 questions drawn from a distinct 64+ bank
    let finalExam = quizzes.find((q) => q.courseId === course.id && q.quizType === 'course_exam');
    const finalQuizId = finalExam?.id || `quiz-${course.id}-final`;
    const existingWithKeys = (finalExam?.questions || []).map((q) => ({
      ...q,
      ...(privateQuizAnswers[q.id] || {}),
    }));

    const fullFinalBank = buildCourseFinalQuestionBank({
      course,
      challenge: challengeByCourseId.get(course.id),
      existingQuestions: existingWithKeys,
      lessonPromptSet,
      quizId: finalQuizId,
      bankSize: 64,
    });

    const cleanFinalQuestions = fullFinalBank.map((q) => {
      privateQuizAnswers[q.id] = {
        correctIndex: q.correctIndex ?? 0,
        correctIndices: q.correctIndices || null,
        acceptedAnswers: q.acceptedAnswers || null,
        correctOrder: q.correctOrder || null,
        explanation: q.explanation || '',
      };
      return {
        id: q.id,
        position: q.position,
        questionType: q.questionType,
        difficulty: q.difficulty,
        marks: q.marks,
        prompt: q.prompt,
        contextText: q.contextText || '',
        options: q.options,
        publicationStatus: 'published',
      };
    });

    if (finalExam) {
      finalExam.phaseId = null;
      finalExam.lessonId = null;
      finalExam.questionCount = 50;
      finalExam.secondsPerQuestion = SECONDS_PER_QUESTION;
      finalExam.timeLimitMinutes = Math.ceil((50 * SECONDS_PER_QUESTION) / 60);
      finalExam.shuffleQuestions = true;
      finalExam.publicationStatus = 'published';
      finalExam.description = `Comprehensive 50-question Final Course Assessment covering all phases, applied scenarios, and course-level outcomes of ${course.title}.`;
      finalExam.questions = cleanFinalQuestions;
    } else {
      quizzes.push({
        id: finalQuizId,
        skillId: course.skillId,
        courseId: course.id,
        phaseId: null,
        lessonId: null,
        quizType: 'course_exam',
        title: `${course.title} — Final Course Assessment`,
        description: `Comprehensive 50-question Final Course Assessment covering all phases, applied scenarios, and course-level outcomes of ${course.title}.`,
        passPercent: 75,
        questionCount: 50,
        secondsPerQuestion: SECONDS_PER_QUESTION,
        timeLimitMinutes: Math.ceil((50 * SECONDS_PER_QUESTION) / 60),
        publicationStatus: 'published',
        maxAttempts: null,
        shuffleQuestions: true,
        requiresManualReview: false,
        questions: cleanFinalQuestions,
      });
    }
  }

  // Ensure any remaining phase assessments also carry explicit bank/timer defaults
  for (const q of quizzes || []) {
    if (!q.secondsPerQuestion) q.secondsPerQuestion = SECONDS_PER_QUESTION;
    if (!q.publicationStatus) q.publicationStatus = 'published';
    if (!q.questionCount) q.questionCount = (q.questions || []).length || 1;
    for (const item of q.questions || []) {
      if (!item.publicationStatus) item.publicationStatus = 'published';
    }
  }
}
