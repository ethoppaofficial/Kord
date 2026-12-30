/**
 * Core library module: assessmentEngine.js. Exports: SECONDS_PER_QUESTION, isManualQuestionType, computeAssessmentDurationSeconds, formatTimerSeconds, resolveAssessmentBankReadiness, shuffleArray.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
/**
 * Unified assessment selection, option shuffling, timer calculation, and grading engine.
 * Auto-grades objective/structured question formats and routes written/practical items
 * into manual administrator review without exposing grading keys before submission.
 */

export const SECONDS_PER_QUESTION = 20;

const MANUAL_TYPES = new Set(['short_answer', 'long_form', 'practical_submission']);

/** @param {string} type */
export function isManualQuestionType(type) {
  return MANUAL_TYPES.has(type);
}

/**
 * Exact assessment timer duration in seconds (20 seconds per presented question).
 * @param {number} questionCount
 * @param {number} [secondsPerQuestion]
 */
export function computeAssessmentDurationSeconds(questionCount, secondsPerQuestion = SECONDS_PER_QUESTION) {
  const count = Math.max(1, Number(questionCount || 0));
  const perQ = Math.max(5, Number(secondsPerQuestion || SECONDS_PER_QUESTION));
  return count * perQ;
}

/**
 * @param {number} totalSeconds
 */
export function formatTimerSeconds(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds || 0)));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Evaluates whether an assessment has enough published questions in its bank
 * to safely serve its configured questionCount. Never shrinks or duplicates questions.
 * @param {import('../types/kord.d.ts').Quiz | null | undefined} quiz
 * @param {import('../types/kord.d.ts').QuizQuestion[]} questions
 */
export function resolveAssessmentBankReadiness(quiz, questions = []) {
  const list = Array.isArray(questions) ? questions : [];
  const publishedQuestions = list.filter((q) => (q.publicationStatus || 'published') === 'published');
  const draftCount = list.length - publishedQuestions.length;
  const configuredCount =
    quiz?.questionCount != null && Number(quiz.questionCount) > 0
      ? Number(quiz.questionCount)
      : publishedQuestions.length;

  const isCourseExam = quiz?.quizType === 'course_exam';
  const isLessonAssessment = quiz?.quizType === 'knowledge_check' && Boolean(quiz?.lessonId);
  const shortfall = Math.max(0, configuredCount - publishedQuestions.length);

  let meetsPolicyCount = true;
  let policyNote = '';
  if (isCourseExam && configuredCount !== 50) {
    meetsPolicyCount = false;
    policyNote = 'Final Course Assessments should present 50 questions.';
  } else if (isLessonAssessment && (configuredCount < 20 || configuredCount > 40)) {
    meetsPolicyCount = false;
    policyNote = 'Lesson Assessments should present between 20 and 40 questions.';
  }

  return {
    configuredCount,
    totalBankCount: list.length,
    publishedCount: publishedQuestions.length,
    draftCount,
    shortfall,
    canPublish: configuredCount > 0 && publishedQuestions.length >= configuredCount,
    meetsPolicyCount,
    policyNote,
  };
}

/**
 * Cryptographically fair Fisher-Yates shuffle helper (falls back cleanly in environments without crypto).
 * @template T
 * @param {T[]} items
 * @returns {T[]}
 */
export function shuffleArray(items) {
  const arr = (items || []).slice();
  for (let i = arr.length - 1; i > 0; i--) {
    let rand = Math.random();
    if (typeof globalThis.crypto?.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      globalThis.crypto.getRandomValues(buf);
      rand = buf[0] / 4294967296;
    }
    const j = Math.floor(rand * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Selects up to `targetCount` unique published questions, prioritizing unseen questions
 * from prior attempts before dipping into previously seen questions so repeats are minimized.
 * Throws if published bank size is strictly less than explicit `targetCount`.
 *
 * @param {{
 *   publishedQuestions: import('../types/kord.d.ts').QuizQuestion[];
 *   targetCount?: number | null;
 *   priorAttemptQuestionIds?: Iterable<string>;
 * }} params
 */
export function selectAttemptQuestions({
  publishedQuestions = [],
  targetCount = null,
  priorAttemptQuestionIds = [],
}) {
  const pool = (publishedQuestions || []).filter(
    (q) => (q.publicationStatus || 'published') === 'published'
  );
  const desired =
    targetCount != null && Number(targetCount) > 0 ? Number(targetCount) : pool.length;

  if (desired > pool.length) {
    throw new Error(
      `Assessment bank has only ${pool.length} published question(s), fewer than the required ${desired}.`
    );
  }
  if (desired === 0) return [];

  const seen = new Set(priorAttemptQuestionIds || []);
  const unseen = shuffleArray(pool.filter((q) => !seen.has(q.id)));
  const previouslySeen = shuffleArray(pool.filter((q) => seen.has(q.id)));

  const combined = [...unseen, ...previouslySeen].slice(0, desired);
  return shuffleArray(combined);
}

/**
 * Builds a shuffled option permutation `[canonicalIndexForDisplaySlot0, ...]` for a question.
 * Returns identity `[0..n-1]` for true_false or non-choice questions when appropriate,
 * and shuffles options for multiple_choice / multiple_select / scenario / case_study / ordering.
 *
 * @param {import('../types/kord.d.ts').QuizQuestion} question
 * @returns {{ options: string[]; optionOrder: number[] }}
 */
export function shuffleQuestionOptions(question) {
  const opts = Array.isArray(question?.options) ? question.options : [];
  if (opts.length <= 1) {
    return { options: opts.slice(), optionOrder: opts.map((_, i) => i) };
  }
  const qType = question?.questionType || 'multiple_choice';
  if (qType === 'true_false') {
    const identity = opts.map((_, i) => i);
    return { options: opts.slice(), optionOrder: identity };
  }
  const indices = opts.map((_, i) => i);
  const permuted = shuffleArray(indices);
  return {
    options: permuted.map((canonIdx) => opts[canonIdx]),
    optionOrder: permuted,
  };
}

/**
 * Maps a learner's answer expressed in shuffled display indices back into canonical option indices.
 *
 * @param {string} qType
 * @param {unknown} rawAnswer
 * @param {number[] | null | undefined} optionOrder
 */
export function unmapSubmittedAnswer(qType, rawAnswer, optionOrder) {
  if (!Array.isArray(optionOrder) || optionOrder.length === 0) return rawAnswer;
  if (rawAnswer === undefined || rawAnswer === null || rawAnswer === '') return rawAnswer;

  if (qType === 'multiple_select' || qType === 'ordering') {
    if (!Array.isArray(rawAnswer)) return rawAnswer;
    return rawAnswer.map((displayVal) => {
      const idx = Number(displayVal);
      if (displayVal === null || displayVal === '' || !Number.isInteger(idx) || idx < 0 || idx >= optionOrder.length) {
        return -1;
      }
      return optionOrder[idx];
    });
  }

  if (qType === 'fill_blank' || isManualQuestionType(qType)) {
    return rawAnswer;
  }

  const parsed = Number(rawAnswer);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed >= optionOrder.length) {
    return -1;
  }
  return optionOrder[parsed];
}

/**
 * @param {string} qType
 * @param {unknown} val
 */
export function isAnswerProvided(qType, val) {
  if (val === undefined || val === null || val === '') return false;
  if (qType === 'multiple_select' || qType === 'ordering') {
    return Array.isArray(val) && val.length > 0;
  }
  if (qType === 'fill_blank' || isManualQuestionType(qType)) {
    return String(val).trim().length > 0;
  }
  const num = Number(val);
  return Number.isInteger(num) && num >= 0;
}

/** @param {unknown} val */
function normalizeText(val) {
  return String(val ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/**
 * @param {unknown[]} a
 * @param {unknown[]} b
 */
function arraysEqual(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  return a.every((v, i) => v === b[i]);
}

/**
 * Grades an attempt against canonical keys. If `optionOrders` is supplied (from an active session),
 * automatically unmaps display indices back to canonical indices before grading.
 * Respects nullable `quiz.passPercent` (sets `passed = null` instead of fabricating 70%).
 *
 * @param {{
 *   quiz: import('../types/kord.d.ts').Quiz;
 *   questions: import('../types/kord.d.ts').QuizQuestion[];
 *   answerKeysByQuestionId: Record<string, import('../types/kord.d.ts').QuizAnswerKey>;
 *   answersMap: Record<string, unknown>;
 *   optionOrders?: Record<string, number[]> | null;
 * }} params
 */
export function gradeAssessmentAttempt({
  quiz,
  questions,
  answerKeysByQuestionId,
  answersMap,
  optionOrders = null,
}) {
  let score = 0;
  let total = 0;
  let hasManualItems = false;
  let correctCount = 0;
  let incorrectCount = 0;
  let unansweredCount = 0;

  const results = (questions || []).map((q) => {
    const qType = q.questionType || 'multiple_choice';
    const marks = Math.max(1, Number(q.marks || 1));
    total += marks;

    const key = answerKeysByQuestionId[q.id] || {};
    const rawDisplayAnswer = (answersMap || {})[q.id];
    const orderForQ = optionOrders && Array.isArray(optionOrders[q.id]) ? optionOrders[q.id] : null;
    const canonicalAnswer = orderForQ
      ? unmapSubmittedAnswer(qType, rawDisplayAnswer, orderForQ)
      : rawDisplayAnswer;
    const answered = isAnswerProvided(qType, rawDisplayAnswer);

    if (!answered) {
      unansweredCount += 1;
    }

    if (isManualQuestionType(qType)) {
      hasManualItems = true;
      return {
        questionId: q.id,
        questionType: qType,
        marks,
        earnedMarks: 0,
        submittedAnswer: rawDisplayAnswer ?? '',
        isCorrect: false,
        isUnanswered: !answered,
        pendingReview: true,
        correctIndex: null,
        answerConfig: null,
        explanation: key.explanation || 'Queued for administrator grading.',
      };
    }

    /** @type {boolean} */
    let isCorrect;
    const optCount = Array.isArray(q.options) ? q.options.length : 0;
    if (qType === 'multiple_select') {
      const validElems =
        Array.isArray(canonicalAnswer) &&
        canonicalAnswer.every((v) => {
          const n = Number(v);
          return v !== null && v !== '' && Number.isInteger(n) && n >= 0 && (optCount === 0 || n < optCount);
        });
      const selected = validElems
        ? Array.from(new Set(canonicalAnswer.map(Number))).sort((a, b) => a - b)
        : [];
      const expected = Array.isArray(key.correctIndices)
        ? Array.from(new Set(key.correctIndices.map(Number))).sort((a, b) => a - b)
        : [Number(key.correctIndex ?? 0)];
      isCorrect = validElems && expected.length > 0 && arraysEqual(selected, expected);
    } else if (qType === 'fill_blank') {
      const accepted = Array.isArray(key.acceptedAnswers) ? key.acceptedAnswers : [];
      const userNorm = normalizeText(canonicalAnswer);
      isCorrect = Boolean(userNorm) && accepted.some((ans) => normalizeText(ans) === userNorm);
    } else if (qType === 'ordering') {
      const expectedOrder = Array.isArray(key.correctOrder)
        ? key.correctOrder.map(Number)
        : (q.options || []).map((_, idx) => idx);
      const validOrder =
        Array.isArray(canonicalAnswer) &&
        canonicalAnswer.length === expectedOrder.length &&
        canonicalAnswer.every((v) => {
          const n = Number(v);
          return v !== null && v !== '' && Number.isInteger(n) && n >= 0 && (optCount === 0 || n < optCount);
        });
      const userOrder = validOrder ? canonicalAnswer.map(Number) : [];
      isCorrect = validOrder && arraysEqual(userOrder, expectedOrder);
    } else {
      // multiple_choice, true_false, scenario, case_study
      const parsed =
        canonicalAnswer === '' || canonicalAnswer === null || canonicalAnswer === undefined
          ? -1
          : Number(canonicalAnswer);
      const selectedIdx =
        Number.isInteger(parsed) && parsed >= 0 && (optCount === 0 || parsed < optCount) ? parsed : -1;
      isCorrect = selectedIdx === Number(key.correctIndex ?? 0);
    }

    if (answered) {
      if (isCorrect) correctCount += 1;
      else incorrectCount += 1;
    }

    const earnedMarks = isCorrect ? marks : 0;
    score += earnedMarks;

    return {
      questionId: q.id,
      questionType: qType,
      marks,
      earnedMarks,
      submittedAnswer: canonicalAnswer,
      selectedIndex: typeof canonicalAnswer === 'number' ? canonicalAnswer : null,
      isCorrect,
      isUnanswered: !answered,
      pendingReview: false,
      correctIndex: key.correctIndex ?? 0,
      answerConfig: {
        correctIndices: key.correctIndices || null,
        acceptedAnswers: key.acceptedAnswers || null,
        correctOrder: key.correctOrder || null,
      },
      explanation: key.explanation || '',
    };
  });

  const percentage = total > 0 ? Math.round((score / total) * 100) : 0;
  const requiresReview = hasManualItems || Boolean(quiz.requiresManualReview);
  const reviewStatus = requiresReview ? 'pending_review' : 'auto_graded';
  const hasPassThreshold =
    quiz?.passPercent !== null &&
    quiz?.passPercent !== undefined &&
    String(quiz.passPercent).trim() !== '' &&
    !Number.isNaN(Number(quiz.passPercent));
  const passed = !hasPassThreshold
    ? null
    : requiresReview
      ? false
      : percentage >= Number(quiz.passPercent);

  return {
    score,
    total,
    percentage,
    passed,
    correctCount,
    incorrectCount,
    unansweredCount,
    reviewStatus,
    hasManualItems: requiresReview,
    results,
  };
}
