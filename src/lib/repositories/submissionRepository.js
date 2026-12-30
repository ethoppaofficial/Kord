/**
 * Repository (Supabase data access): submissionRepository.js. Exports: getUserSubmissions, submitChallengeEvidence, getSignedEvidenceUrl, adminListSubmissions, adminReviewSubmission.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
import { requireSupabaseClient, supabase } from '../supabase.js';
import { buildIdempotencyKey, runIdempotent } from '../idempotency.js';
import {
  validateEvidenceFileContent,
  validateSubmissionForm,
  sanitizeEvidenceFilename,
  isValidUrl,
} from '../validators.js';

/**
 * @param {string} userId
 * @param {string | null} [challengeId]
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<import('../../types/kord.d.ts').Submission[]>}
 */
export async function getUserSubmissions(userId, challengeId = null, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  let query = client
    .from('submissions')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (challengeId) query = query.eq('challenge_id', challengeId);
  const { data, error } = await query;
  if (error) throw error;
  return (data || []).map(mapSubmission);
}

/**
 * @param {{
 *   userId: string;
 *   challengeId: string;
 *   courseId?: string | null;
 *   evidenceUrl?: string | null;
 *   repoUrl?: string | null;
 *   file?: File | null;
 *   submissionText?: string;
 *   explanation: string;
 *   rubricMax?: number;
 *   challenge?: import('../../types/kord.d.ts').Challenge | null;
 *   idempotencyKey?: string;
 * }} payload
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function submitChallengeEvidence(
  {
    userId,
    challengeId,
    evidenceUrl,
    repoUrl = '',
    file,
    submissionText = '',
    explanation,
    challenge = null,
    idempotencyKey,
  },
  clientOverride = supabase
) {
  const client = requireSupabaseClient(clientOverride);
  const cleanExplanation = String(explanation || '').trim();
  if (cleanExplanation.length < 20) {
    throw new Error('Explain what you produced and how it meets the brief (at least 20 characters).');
  }
  const hasAnyDeliverable = Boolean(
    (evidenceUrl && evidenceUrl.trim()) ||
      (repoUrl && repoUrl.trim()) ||
      file ||
      (submissionText && submissionText.trim().length >= 20)
  );
  if (!hasAnyDeliverable) {
    throw new Error('Provide at least one permitted deliverable (URL, file upload, or written response).');
  }
  if (evidenceUrl && evidenceUrl.trim() && !isValidUrl(evidenceUrl)) {
    throw new Error('Evidence URL must begin with https:// or http://.');
  }
  if (repoUrl && repoUrl.trim() && !isValidUrl(repoUrl)) {
    throw new Error('Repository URL must begin with https:// or http://.');
  }
  if (challenge) {
    const formErrors = validateSubmissionForm({
      evidenceUrl: evidenceUrl || undefined,
      repoUrl: repoUrl || undefined,
      file,
      submissionText,
      explanation: cleanExplanation,
      challenge,
    });
    const deliverableErr =
      formErrors.evidenceUrl ||
      formErrors.repoUrl ||
      formErrors.submissionText ||
      formErrors.file ||
      formErrors.evidence;
    if (deliverableErr) {
      throw new Error(deliverableErr);
    }
  }
  if (file) {
    const fileErr = await validateEvidenceFileContent(file, challenge || {});
    if (fileErr) throw new Error(fileErr);
  }

  const effectiveKey =
    idempotencyKey ||
    buildIdempotencyKey(
      'challenge-submit',
      userId,
      challengeId,
      evidenceUrl || '',
      repoUrl || '',
      file?.name || '',
      submissionText || '',
      cleanExplanation
    );

  const inFlightKey = buildIdempotencyKey('challenge-submit-lock', userId, challengeId, effectiveKey);

  return runIdempotent(
    inFlightKey,
    async () => {
      let filePath = null;
      let fileName = null;
      if (file) {
        fileName = sanitizeEvidenceFilename(file.name);
        filePath = `${userId}/${challengeId}/${Date.now()}-${fileName}`;
        const { error: uploadErr } = await client.storage.from('evidence').upload(filePath, file);
        if (uploadErr) throw uploadErr;
      }

      const { data, error } = await client.rpc('submit_challenge_evidence', {
        p_challenge_id: challengeId,
        p_evidence_url: evidenceUrl?.trim() || null,
        p_repo_url: repoUrl?.trim() || null,
        p_file_path: filePath,
        p_file_name: fileName,
        p_submission_text: String(submissionText || '').trim(),
        p_explanation: cleanExplanation,
        p_idempotency_key: effectiveKey,
      });
      if (error) {
        if (filePath) {
          try {
            await client.storage.from('evidence').remove([filePath]);
          } catch {
            // Ignore secondary cleanup failure
          }
        }
        throw new Error(error.message);
      }
      return mapSubmission(data);
    },
    { cacheResult: false }
  );
}

/**
 * @param {string | null | undefined} filePath
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function getSignedEvidenceUrl(filePath, clientOverride = supabase) {
  if (!filePath) return null;
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client.storage.from('evidence').createSignedUrl(filePath, 120);
  if (error) throw error;
  return data.signedUrl;
}

/**
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminListSubmissions(clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client
    .from('submissions')
    .select('*, profiles!submissions_user_id_fkey(full_name, email), challenges!submissions_challenge_id_fkey(title, rubric, skill_id, course_id)')
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data || []).map((row) => ({
    ...mapSubmission(row),
    learnerName: row.profiles?.full_name || 'Learner',
    learnerEmail: row.profiles?.email || '',
    challenge: row.challenges,
  }));
}

/**
 * @param {{
 *   submissionId: string;
 *   reviewerId?: string;
 *   status: import('../../types/kord.d.ts').SubmissionStatus;
 *   rubricScores: Record<string, number>;
 *   rubricTotal: number;
 *   rubricMax: number;
 *   feedback: string;
 * }} payload
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminReviewSubmission(
  {
    submissionId,
    status,
    rubricScores,
    rubricTotal,
    rubricMax,
    feedback,
  },
  clientOverride = supabase
) {
  const cleanFeedback = String(feedback || '').trim();
  if (!cleanFeedback) {
    throw new Error('Reviewer feedback is required.');
  }
  if (status === 'needs_revision' && cleanFeedback.length < 10) {
    throw new Error('Actionable revision feedback (at least 10 characters) is required when requesting revision.');
  }

  const client = requireSupabaseClient(clientOverride);
  const key = buildIdempotencyKey('admin-review', submissionId, status, rubricTotal, cleanFeedback);
  return runIdempotent(key, async () => {
    const { data, error } = await client.rpc('review_submission', {
      p_submission_id: submissionId,
      p_status: status,
      p_rubric_scores: rubricScores,
      p_rubric_total: rubricTotal,
      p_rubric_max: rubricMax,
      p_feedback: cleanFeedback,
    });
    if (error) throw new Error(error.message);
    return mapSubmission(data);
  });
}

/**
 * @param {Record<string, unknown>} s
 * @returns {import('../../types/kord.d.ts').Submission}
 */
function mapSubmission(s) {
  return {
    id: String(s.id || ''),
    userId: String(s.user_id || ''),
    challengeId: String(s.challenge_id || ''),
    courseId: s.course_id ? String(s.course_id) : null,
    evidenceUrl: s.evidence_url ? String(s.evidence_url) : null,
    repoUrl: s.repo_url ? String(s.repo_url) : null,
    filePath: s.file_path ? String(s.file_path) : null,
    fileName: s.file_name ? String(s.file_name) : null,
    submissionText: String(s.submission_text || ''),
    explanation: String(s.explanation || ''),
    status: String(s.status || 'pending'),
    rubricScores: /** @type {Record<string, number>} */ (s.rubric_scores || {}),
    rubricTotal: s.rubric_total != null ? Number(s.rubric_total) : null,
    rubricMax: s.rubric_max != null ? Number(s.rubric_max) : undefined,
    feedback: String(s.feedback || ''),
    reviewedBy: s.reviewed_by ? String(s.reviewed_by) : null,
    reviewedAt: s.reviewed_at ? String(s.reviewed_at) : null,
    createdAt: String(s.created_at || ''),
  };
}
