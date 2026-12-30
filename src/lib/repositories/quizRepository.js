/**
 * Repository (Supabase data access): quizRepository.js. Exports: listAssessmentsForCourse, listAllQuizzes, getUserAllQuizAttempts, getQuizForLearner, getQuizAttempts, startQuizSession.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
import { supabase, requireSupabaseClient } from '../supabase.js';
import { buildIdempotencyKey, runIdempotent } from '../idempotency.js';

/**
 * @param {string} courseId
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function listAssessmentsForCourse(courseId, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client
    .from('quizzes')
    .select(
      'id, skill_id, course_id, phase_id, lesson_id, quiz_type, title, description, pass_percent, time_limit_minutes, question_count, seconds_per_question, publication_status, max_attempts'
    )
    .eq('course_id', courseId);
  if (error) throw error;
  return (data || []).map((q) => ({
    id: q.id,
    skillId: q.skill_id,
    courseId: q.course_id,
    phaseId: q.phase_id,
    lessonId: q.lesson_id,
    quizType: q.quiz_type,
    title: q.title,
    description: q.description,
    passPercent: q.pass_percent ?? null,
    timeLimitMinutes: q.time_limit_minutes,
    questionCount: q.question_count ?? null,
    secondsPerQuestion: q.seconds_per_question ?? 20,
    publicationStatus: q.publication_status || 'published',
    maxAttempts: q.max_attempts,
  }));
}

/**
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | {
 *   includeDrafts?: boolean;
 *   includeArchived?: boolean;
 *   client?: import('../../types/kord.d.ts').AppSupabaseClient | null;
 * } | null} [optsOrClient]
 */
export async function listAllQuizzes(optsOrClient = supabase) {
  const isOptions =
    optsOrClient &&
    typeof optsOrClient === 'object' &&
    !('from' in optsOrClient) &&
    optsOrClient !== supabase;
  const includeDrafts = isOptions ? Boolean(/** @type {any} */ (optsOrClient).includeDrafts) : false;
  const includeArchived = isOptions ? Boolean(/** @type {any} */ (optsOrClient).includeArchived) : false;
  const client = requireSupabaseClient(
    isOptions ? /** @type {any} */ (optsOrClient).client ?? supabase : optsOrClient
  );
  const { data, error } = await client
    .from('quizzes')
    .select(
      'id, skill_id, course_id, phase_id, lesson_id, quiz_type, title, description, pass_percent, time_limit_minutes, publication_status, max_attempts'
    );
  if (error) throw error;
  return (data || [])
    .map((q) => ({
      id: q.id,
      skillId: q.skill_id,
      courseId: q.course_id,
      phaseId: q.phase_id,
      lessonId: q.lesson_id,
      quizType: q.quiz_type,
      title: q.title,
      description: q.description,
      passPercent: q.pass_percent ?? null,
      timeLimitMinutes: q.time_limit_minutes,
      publicationStatus: q.publication_status || 'published',
      maxAttempts: q.max_attempts,
    }))
    .filter(
      (q) =>
        q.publicationStatus === 'published' ||
        (includeDrafts && q.publicationStatus === 'draft') ||
        (includeArchived && q.publicationStatus === 'archived')
    );
}

/** @param {Record<string, any>} a */
function mapQuizAttemptRow(a) {
  return {
    id: a.id,
    userId: a.user_id,
    quizId: a.quiz_id,
    courseId: a.course_id,
    attemptNumber: a.attempt_number || 1,
    score: a.score,
    total: a.total,
    percentage: a.percentage,
    passed: a.passed ?? null,
    correctCount: a.correct_count ?? null,
    incorrectCount: a.incorrect_count ?? null,
    unansweredCount: a.unanswered_count ?? null,
    submissionMode: a.submission_mode || 'manual',
    startedAt: a.started_at || null,
    submittedAt: a.submitted_at || a.created_at,
    reviewStatus: a.review_status || 'auto_graded',
    manualFeedback: a.manual_feedback || '',
    createdAt: a.created_at,
  };
}

/**
 * @param {string | null | undefined} userId
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<import('../../types/kord.d.ts').QuizAttempt[]>}
 */
export async function getUserAllQuizAttempts(userId, clientOverride = supabase) {
  if (!userId) return [];
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client
    .from('quiz_attempts')
    .select(
      'id, user_id, quiz_id, course_id, attempt_number, score, total, percentage, passed, review_status, manual_feedback, created_at'
    )
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).map(mapQuizAttemptRow);
}

/**
 * Learner-safe assessment loader.
 * NEVER returns correctIndex, answerConfig, or explanation before submission.
 * Excludes draft/archived assessments and draft/archived bank questions unless includeDrafts is true.
 *
 * @param {string} quizId
 * @param {{
 *   userId?: string | null;
 *   includeDrafts?: boolean;
 *   client?: import('../../types/kord.d.ts').AppSupabaseClient | null;
 * }} [opts]
 */
export async function getQuizForLearner(
  quizId,
  { includeDrafts = false, client: clientOverride = supabase } = {}
) {
  const client = requireSupabaseClient(clientOverride);
  const { data: quiz, error } = await client
    .from('quizzes')
    .select(
      'id, skill_id, course_id, phase_id, lesson_id, quiz_type, title, description, pass_percent, time_limit_minutes, question_count, seconds_per_question, publication_status, max_attempts, shuffle_questions, requires_manual_review, skills!quizzes_skill_id_fkey(id, slug, title, publication_status), courses!quizzes_course_id_fkey(id, slug, title, publication_status)'
    )
    .eq('id', quizId)
    .single();
  if (error || !quiz) return null;
  const courseRel = Array.isArray(quiz.courses) ? quiz.courses[0] || null : quiz.courses || null;
  const skillRel = Array.isArray(quiz.skills) ? quiz.skills[0] || null : quiz.skills || null;
  if (!includeDrafts) {
    if (quiz.publication_status && quiz.publication_status !== 'published') return null;
    if (quiz.course_id && courseRel?.publication_status !== 'published') return null;
  }

  let qQuery = client
    .from('questions')
    .select('id, quiz_id, position, question_type, difficulty, marks, prompt, context_text, options, publication_status')
    .eq('quiz_id', quizId);
  if (!includeDrafts) {
    qQuery = qQuery.eq('publication_status', 'published');
  }
  const { data: questions, error: qErr } = await qQuery.order('position');
  if (qErr) throw qErr;

  const cleanQuestions = (questions || [])
    .filter((q) => includeDrafts || (q.publication_status || 'published') === 'published')
    .map((q) => ({
      id: q.id,
      position: q.position,
      questionType: q.question_type || 'multiple_choice',
      difficulty: q.difficulty || 'medium',
      marks: Number(q.marks || 1),
      prompt: q.prompt,
      contextText: q.context_text || '',
      options: q.options || [],
      publicationStatus: q.publication_status || 'published',
    }));

  return {
    id: quiz.id,
    skillId: quiz.skill_id,
    skill: skillRel
      ? /** @type {Partial<import('../../types/kord.d.ts').Skill>} */ ({
          id: skillRel.id,
          slug: skillRel.slug,
          title: skillRel.title,
          publicationStatus: skillRel.publication_status,
        })
      : null,
    courseId: quiz.course_id,
    course: courseRel
      ? /** @type {Partial<import('../../types/kord.d.ts').Course>} */ ({
          id: courseRel.id,
          slug: courseRel.slug,
          title: courseRel.title,
          publicationStatus: courseRel.publication_status,
        })
      : null,
    phaseId: quiz.phase_id,
    lessonId: quiz.lesson_id,
    quizType: quiz.quiz_type,
    title: quiz.title,
    description: quiz.description,
    passPercent: quiz.pass_percent ?? null,
    timeLimitMinutes: quiz.time_limit_minutes,
    questionCount: quiz.question_count ?? cleanQuestions.length,
    secondsPerQuestion: quiz.seconds_per_question ?? 20,
    publicationStatus: quiz.publication_status || 'published',
    maxAttempts: quiz.max_attempts,
    shuffleQuestions: Boolean(quiz.shuffle_questions),
    requiresManualReview: Boolean(quiz.requires_manual_review),
    questions: cleanQuestions,
  };
}

/**
 * @param {string} userId
 * @param {string} quizId
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<import('../../types/kord.d.ts').QuizAttempt[]>}
 */
export async function getQuizAttempts(userId, quizId, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client
    .from('quiz_attempts')
    .select('*')
    .eq('user_id', userId)
    .eq('quiz_id', quizId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).map(mapQuizAttemptRow);
}

/**
 * Starts or restores a server-persisted timed assessment session with random
 * repeat-minimizing question selection and per-question option shuffling.
 *
 * @param {string | null | undefined} _userId
 * @param {string} quizId
 * @param {{
 *   restartExpired?: boolean;
 *   forceNew?: boolean;
 *   client?: import('../../types/kord.d.ts').AppSupabaseClient | null;
 * }} [opts]
 * @returns {Promise<(import('../../types/kord.d.ts').QuizSession & { serverNow?: string }) | null>}
 */
export async function startQuizSession(
  _userId,
  quizId,
  { restartExpired = false, forceNew = false, client: clientOverride = supabase } = {}
) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client.rpc('start_quiz_session', {
    p_quiz_id: quizId,
    p_restart_expired: Boolean(restartExpired),
    p_force_new: Boolean(forceNew),
  });
  if (error) throw new Error(error.message);
  return /** @type {any} */ (data);
}

/**
 * Persists in-progress draft answers on the active quiz_session so page
 * reloads and navigation preserve learner progress seamlessly.
 *
 * @param {string} sessionId
 * @param {Record<string, unknown>} answersMap
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function saveQuizDraftAnswers(sessionId, answersMap, clientOverride = supabase) {
  if (!sessionId) return null;
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client.rpc('save_quiz_draft_answers', {
    p_session_id: sessionId,
    p_answers: answersMap || {},
  });
  if (error) throw new Error(error.message);
  return data;
}

/**
 * @param {string} userId
 * @param {string} quizId
 * @param {Record<string, unknown>} answersMap
 * @param {string | null} [idempotencyKey]
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @param {{ sessionId?: string | null; submissionMode?: 'manual' | 'auto_timeout' }} [opts]
 */
export async function submitQuiz(
  userId,
  quizId,
  answersMap,
  idempotencyKey = null,
  clientOverride = supabase,
  { sessionId = null, submissionMode = 'manual' } = {}
) {
  const client = requireSupabaseClient(clientOverride);
  const effectiveKey =
    idempotencyKey || buildIdempotencyKey('quiz-submit', userId, quizId, JSON.stringify(answersMap));
  const inFlightKey = buildIdempotencyKey('quiz-submit-lock', userId, quizId, effectiveKey);

  return runIdempotent(
    inFlightKey,
    async () => {
      const { data, error } = await client.rpc('submit_quiz', {
        p_quiz_id: quizId,
        p_answers: answersMap,
        p_idempotency_key: effectiveKey,
        p_session_id: sessionId || null,
        p_submission_mode: submissionMode || 'manual',
      });
      if (error) throw new Error(error.message);
      return data;
    },
    { cacheResult: false }
  );
}

// =========================================================================
// Protected Admin Assessment & Grading APIs
// =========================================================================
/**
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | {
 *   includeDrafts?: boolean;
 *   includeArchived?: boolean;
 *   client?: import('../../types/kord.d.ts').AppSupabaseClient | null;
 * } | null} [optsOrClient]
 */
export async function adminListAllQuizzes(optsOrClient = supabase) {
  const isOptions =
    optsOrClient &&
    typeof optsOrClient === 'object' &&
    !('from' in optsOrClient) &&
    optsOrClient !== supabase;
  const includeDrafts = isOptions ? /** @type {any} */ (optsOrClient).includeDrafts !== false : true;
  const includeArchived = isOptions ? Boolean(/** @type {any} */ (optsOrClient).includeArchived) : false;
  const client = requireSupabaseClient(
    isOptions ? /** @type {any} */ (optsOrClient).client ?? supabase : optsOrClient
  );
  const { data, error } = await client
    .from('quizzes')
    .select(
      'id, skill_id, course_id, phase_id, lesson_id, quiz_type, title, description, pass_percent, time_limit_minutes, question_count, seconds_per_question, publication_status, max_attempts, shuffle_questions, requires_manual_review, skills!quizzes_skill_id_fkey(title, slug), courses!quizzes_course_id_fkey(title, slug)'
    )
    .order('title');
  if (error) throw error;
  return (data || [])
    .map((q) => {
      const skillRel = Array.isArray(q.skills) ? q.skills[0] || null : q.skills || null;
      const courseRel = Array.isArray(q.courses) ? q.courses[0] || null : q.courses || null;
      return {
        id: q.id,
        skillId: q.skill_id,
        courseId: q.course_id,
        phaseId: q.phase_id,
        lessonId: q.lesson_id,
        quizType: q.quiz_type,
        title: q.title,
        description: q.description,
        passPercent: q.pass_percent ?? null,
        timeLimitMinutes: q.time_limit_minutes,
        questionCount: q.question_count ?? null,
        secondsPerQuestion: q.seconds_per_question ?? 20,
        publicationStatus: q.publication_status || 'published',
        maxAttempts: q.max_attempts,
        shuffleQuestions: Boolean(q.shuffle_questions),
        requiresManualReview: Boolean(q.requires_manual_review),
        skillTitle: skillRel?.title || 'Skill',
        courseTitle: courseRel?.title || '',
      };
    })
    .filter(
      (q) =>
        q.publicationStatus === 'published' ||
        (includeDrafts && q.publicationStatus === 'draft') ||
        (includeArchived && q.publicationStatus === 'archived')
    );
}

/**
 * @param {Partial<import('../../types/kord.d.ts').Quiz> & { skillId: string; title: string }} payload
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminUpsertAssessment(payload, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const rawPass = /** @type {unknown} */ (payload.passPercent);
  const resolvedPassPercent =
    rawPass === null || rawPass === undefined || String(rawPass).trim() === ''
      ? null
      : Number(rawPass);
  const rawQCount = /** @type {unknown} */ (payload.questionCount);
  const resolvedQuestionCount =
    rawQCount === null || rawQCount === undefined || String(rawQCount).trim() === ''
      ? null
      : Math.max(1, Number(rawQCount));
  const resolvedStatus = payload.publicationStatus || 'published';

  if (payload.id && resolvedStatus === 'published' && resolvedQuestionCount !== null) {
    const existingQuestions = await adminGetQuizQuestions(payload.id, client);
    const publishedCount = existingQuestions.filter((q) => (q.publicationStatus || 'published') === 'published').length;
    if (publishedCount < resolvedQuestionCount) {
      throw new Error(
        `Cannot publish assessment: ${publishedCount} published question(s) in bank, but ${resolvedQuestionCount} required.`
      );
    }
  }

  const key = buildIdempotencyKey(
    'admin-quiz',
    payload.id || payload.title,
    payload.skillId,
    payload.courseId || '',
    String(resolvedQuestionCount ?? ''),
    String(resolvedPassPercent ?? 'none'),
    resolvedStatus
  );
  return runIdempotent(key, async () => {
    const { data, error } = await client
      .from('quizzes')
      .upsert({
        id: payload.id || undefined,
        skill_id: payload.skillId,
        course_id: payload.courseId || null,
        phase_id: payload.phaseId || null,
        lesson_id: payload.lessonId || null,
        quiz_type: payload.quizType || 'phase',
        title: String(payload.title || '').trim(),
        description: String(payload.description || '').trim(),
        pass_percent: resolvedPassPercent,
        time_limit_minutes: payload.timeLimitMinutes ? Number(payload.timeLimitMinutes) : null,
        question_count: resolvedQuestionCount,
        seconds_per_question: Number(payload.secondsPerQuestion || 20),
        publication_status: resolvedStatus,
        // Policy cap is 3 attempts; blank means 3, never unlimited.
        max_attempts: Math.min(3, Math.max(1, Math.round(Number(payload.maxAttempts)) || 3)),
        shuffle_questions: payload.shuffleQuestions !== false,
        requires_manual_review: Boolean(payload.requiresManualReview),
      })
      .select()
      .single();
    if (error) throw error;
    return data;
  });
}

/**
 * @param {string} quizId
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminGetQuizQuestions(quizId, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client.rpc('admin_get_quiz_questions', { p_quiz_id: quizId });
  if (error) throw error;
  return (/** @type {Record<string, unknown>[]} */ (data || [])).map((q) => {
    const cfg = /** @type {import('../../types/kord.d.ts').QuizAnswerKey} */ (q.answer_config || {});
    return {
      id: String(q.id || ''),
      quizId: String(q.quiz_id || ''),
      position: Number(q.position || 1),
      questionType: String(q.question_type || 'multiple_choice'),
      difficulty: String(q.difficulty || 'medium'),
      marks: Number(q.marks || 1),
      prompt: String(q.prompt || ''),
      contextText: String(q.context_text || ''),
      options: /** @type {string[]} */ (q.options || []),
      correctIndex: /** @type {number | null} */ (q.correct_index ?? null),
      correctIndices: cfg.correctIndices || null,
      acceptedAnswers: cfg.acceptedAnswers || null,
      correctOrder: cfg.correctOrder || null,
      answerConfig: cfg,
      explanation: String(q.explanation || ''),
      publicationStatus: String(q.publication_status || 'published'),
    };
  });
}

/**
 * @param {Partial<import('../../types/kord.d.ts').QuizQuestion> &
 *   Partial<import('../../types/kord.d.ts').QuizAnswerKey> & {
 *     quizId: string;
 *     prompt: string;
 *   }} payload
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminUpsertQuestion(
  {
    id,
    quizId,
    position = undefined,
    questionType = 'multiple_choice',
    difficulty = 'medium',
    marks = 1,
    prompt,
    contextText = '',
    options = [],
    correctIndex = 0,
    correctIndices = null,
    acceptedAnswers = null,
    correctOrder = null,
    explanation = '',
    publicationStatus = 'published',
  },
  clientOverride = supabase
) {
  const client = requireSupabaseClient(clientOverride);
  const key = buildIdempotencyKey('admin-question', id || quizId, questionType, prompt, publicationStatus);
  return runIdempotent(key, async () => {
    /** @type {Record<string, unknown>} */
    const answerConfig = {};
    if (Array.isArray(correctIndices)) answerConfig.correctIndices = correctIndices;
    if (Array.isArray(acceptedAnswers)) answerConfig.acceptedAnswers = acceptedAnswers;
    if (Array.isArray(correctOrder)) answerConfig.correctOrder = correctOrder;

    const { data, error } = await client.rpc('admin_upsert_question', {
      p_id: id || null,
      p_quiz_id: quizId,
      p_position: position ?? null,
      p_prompt: prompt,
      p_options: options,
      p_correct_index: Number(correctIndex || 0),
      p_explanation: explanation,
      p_question_type: questionType,
      p_difficulty: difficulty,
      p_marks: Number(marks || 1),
      p_context_text: contextText,
      p_answer_config: answerConfig,
      p_publication_status: publicationStatus || 'published',
    });
    if (error) throw error;
    return data;
  });
}

/**
 * @param {string} quizId
 * @param {string} questionId
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminDeleteQuestion(quizId, questionId, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const key = buildIdempotencyKey('admin-q-del', quizId, questionId);
  return runIdempotent(key, async () => {
    const { error } = await client.rpc('admin_delete_question', {
      p_quiz_id: quizId,
      p_question_id: questionId,
    });
    if (error) throw new Error(error.message);
  });
}

/**
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminListPendingAssessmentAttempts(clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client
    .from('quiz_attempts')
    .select(
      '*, profiles!quiz_attempts_user_id_fkey(full_name, email), quizzes!quiz_attempts_quiz_id_fkey(title, pass_percent, course_id, skill_id)'
    )
    // Oldest-first: this is a turnaround-bound review queue.
    .order('created_at', { ascending: true });
  if (error) throw error;
  const filtered = (data || []).filter(
    (a) => a.review_status === 'pending_review' || a.review_status === 'reviewed'
  );
  const uniqueQuizIds = Array.from(
    new Set(filtered.map((a) => String(a.quiz_id || '')).filter(Boolean))
  );
  /** @type {Map<string, Awaited<ReturnType<typeof adminGetQuizQuestions>>>} */
  const questionsByQuizId = new Map();
  if (uniqueQuizIds.length > 0) {
    const questionLists = await Promise.all(
      uniqueQuizIds.map(
        async (qid) => /** @type {const} */ ([qid, await adminGetQuizQuestions(qid, client)])
      )
    );
    questionLists.forEach(([qid, qList]) => questionsByQuizId.set(qid, qList));
  }
  return filtered.map((a) => {
    const profileRel = Array.isArray(a.profiles) ? a.profiles[0] || null : a.profiles || null;
    const quizRel = Array.isArray(a.quizzes) ? a.quizzes[0] || null : a.quizzes || null;
    return {
      id: a.id,
      userId: a.user_id,
      quizId: a.quiz_id,
      learnerName: profileRel?.full_name || 'Learner',
      learnerEmail: profileRel?.email || '',
      quizTitle: quizRel?.title || 'Assessment',
      passPercent: quizRel?.pass_percent ?? null,
      courseId: quizRel?.course_id || null,
      skillId: quizRel?.skill_id || null,
      answers: a.answers || {},
      score: a.score,
      total: a.total,
      percentage: a.percentage,
      passed: a.passed ?? null,
      reviewStatus: a.review_status,
      manualScores: a.manual_scores || {},
      manualFeedback: a.manual_feedback || '',
      questions: questionsByQuizId.get(a.quiz_id) || [],
      createdAt: a.created_at,
    };
  });
}

/**
 * @param {{
 *   attemptId: string;
 *   reviewerId?: string;
 *   manualScores: Record<string, number | string>;
 *   feedback: string;
 * }} payload
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminGradeAttempt(
  { attemptId, manualScores, feedback },
  clientOverride = supabase
) {
  const cleanFeedback = String(feedback || '').trim();
  if (!cleanFeedback) {
    throw new Error('Grading feedback is required.');
  }
  const client = requireSupabaseClient(clientOverride);
  const key = buildIdempotencyKey(
    'admin-grade-attempt',
    attemptId,
    JSON.stringify(manualScores),
    cleanFeedback
  );
  return runIdempotent(key, async () => {
    const { data, error } = await client.rpc('admin_grade_attempt', {
      p_attempt_id: attemptId,
      p_manual_scores: manualScores || {},
      p_feedback: cleanFeedback,
    });
    if (error) throw new Error(error.message);
    return data;
  });
}
