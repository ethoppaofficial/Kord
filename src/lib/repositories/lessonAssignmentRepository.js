/**
 * Repository (Supabase data access): lessonAssignmentRepository.js. Exports: mapLessonAssignment, mapLessonAssignmentFile, mapLessonAssignmentSubmission, getLessonAssignments, getCourseLessonAssignments, adminUpsertLessonAssignment.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
import { requireSupabaseClient, supabase } from '../supabase.js';
import { buildIdempotencyKey, runIdempotent } from '../idempotency.js';
import {
  sanitizeEvidenceFilename,
  validateLessonAssignmentFileContent,
} from '../validators.js';

/**
 * Maps a raw `lesson_assignments` row to camelCase domain shape.
 * @param {Record<string, any>} r
 * @returns {import('../../types/kord.d.ts').LessonAssignment}
 */
export function mapLessonAssignment(r) {
  return {
    id: String(r.id || ''),
    lessonId: String(r.lesson_id || r.lessonId || ''),
    position: Number(r.position || 1),
    title: String(r.title || ''),
    instructions: String(r.instructions || ''),
    expectedDeliverables: Array.isArray(r.expected_deliverables)
      ? r.expected_deliverables.map(String)
      : Array.isArray(r.expectedDeliverables)
        ? r.expectedDeliverables.map(String)
        : [],
    learnerGuidance: String(r.learner_guidance ?? r.learnerGuidance ?? ''),
    required: r.required !== false,
    publicationStatus: String(r.publication_status ?? r.publicationStatus ?? 'draft'),
    allowText: r.allow_text !== undefined ? Boolean(r.allow_text) : Boolean(r.allowText ?? true),
    allowFiles: r.allow_files !== undefined ? Boolean(r.allow_files) : Boolean(r.allowFiles ?? false),
    allowLinks: r.allow_links !== undefined ? Boolean(r.allow_links) : Boolean(r.allowLinks ?? false),
    requireExplanation:
      r.require_explanation !== undefined
        ? Boolean(r.require_explanation)
        : Boolean(r.requireExplanation ?? false),
    allowedMimeTypes: Array.isArray(r.allowed_mime_types)
      ? r.allowed_mime_types.map(String)
      : Array.isArray(r.allowedMimeTypes)
        ? r.allowedMimeTypes.map(String)
        : [],
    allowedExtensions: Array.isArray(r.allowed_extensions)
      ? r.allowed_extensions.map(String)
      : Array.isArray(r.allowedExtensions)
        ? r.allowedExtensions.map(String)
        : [],
    maxFileSizeBytes: Number(r.max_file_size_bytes ?? r.maxFileSizeBytes ?? 26214400),
    maxAttachments: Number(r.max_attachments ?? r.maxAttachments ?? 5),
    minTextLength: Number(r.min_text_length ?? r.minTextLength ?? 20),
    maxTextLength: Number(r.max_text_length ?? r.maxTextLength ?? 20000),
    maxScore: Number(r.max_score ?? r.maxScore ?? 20),
    rubric: Array.isArray(r.rubric) ? r.rubric : [],
    dueAt: r.due_at ? String(r.due_at) : r.dueAt ? String(r.dueAt) : null,
    versionNumber: Number(r.version_number ?? r.versionNumber ?? 1),
    createdBy: r.created_by ? String(r.created_by) : r.createdBy ? String(r.createdBy) : null,
    updatedBy: r.updated_by ? String(r.updated_by) : r.updatedBy ? String(r.updatedBy) : null,
    createdAt: r.created_at ? String(r.created_at) : r.createdAt ? String(r.createdAt) : undefined,
    updatedAt: r.updated_at ? String(r.updated_at) : r.updatedAt ? String(r.updatedAt) : undefined,
  };
}

/**
 * Maps a raw `lesson_assignment_submission_files` row or JSON payload.
 * @param {Record<string, any>} f
 * @returns {import('../../types/kord.d.ts').LessonAssignmentSubmissionFile}
 */
export function mapLessonAssignmentFile(f) {
  return {
    id: String(f.id || ''),
    submissionId: String(f.submission_id ?? f.submissionId ?? ''),
    assignmentId: f.assignment_id ? String(f.assignment_id) : f.assignmentId ? String(f.assignmentId) : undefined,
    userId: f.user_id ? String(f.user_id) : f.userId ? String(f.userId) : undefined,
    storageBucket: String(f.storage_bucket ?? f.storageBucket ?? 'evidence'),
    storagePath: String(f.storage_path ?? f.storagePath ?? ''),
    originalFilename: String(f.original_filename ?? f.originalFilename ?? 'attachment'),
    safeFilename: String(f.safe_filename ?? f.safeFilename ?? f.original_filename ?? 'attachment'),
    detectedMimeType: String(f.detected_mime_type ?? f.detectedMimeType ?? ''),
    fileSizeBytes: Number(f.file_size_bytes ?? f.fileSizeBytes ?? 0),
    checksum: String(f.checksum ?? ''),
    uploadedAt: String(f.uploaded_at ?? f.uploadedAt ?? ''),
  };
}

/**
 * Maps a raw `lesson_assignment_submissions` row or RPC submission JSON object.
 * @param {Record<string, any>} s
 * @param {import('../../types/kord.d.ts').LessonAssignmentSubmissionFile[]} [files]
 * @returns {import('../../types/kord.d.ts').LessonAssignmentSubmission}
 */
export function mapLessonAssignmentSubmission(s, files) {
  const mappedFiles = Array.isArray(files)
    ? files
    : Array.isArray(s.files)
      ? s.files.map(mapLessonAssignmentFile)
      : [];
  return {
    id: String(s.id || ''),
    assignmentId: String(s.assignment_id ?? s.assignmentId ?? ''),
    userId: String(s.user_id ?? s.userId ?? ''),
    courseId: String(s.course_id ?? s.courseId ?? ''),
    lessonId: String(s.lesson_id ?? s.lessonId ?? ''),
    versionNumber: Number(s.version_number ?? s.versionNumber ?? 0),
    status: String(s.status || 'draft'),
    responseText: String(s.response_text ?? s.responseText ?? ''),
    externalLinks: Array.isArray(s.external_links)
      ? s.external_links.map(String)
      : Array.isArray(s.externalLinks)
        ? s.externalLinks.map(String)
        : [],
    explanation: String(s.explanation ?? ''),
    assignmentSnapshot: /** @type {import('../../types/kord.d.ts').LessonAssignmentSnapshot} */ (
      s.assignment_snapshot ?? s.assignmentSnapshot ?? {}
    ),
    rubricScores: /** @type {Record<string, number>} */ (s.rubric_scores ?? s.rubricScores ?? {}),
    scoreTotal:
      s.score_total !== undefined && s.score_total !== null
        ? Number(s.score_total)
        : s.scoreTotal !== undefined && s.scoreTotal !== null
          ? Number(s.scoreTotal)
          : null,
    scoreMax:
      s.score_max !== undefined && s.score_max !== null
        ? Number(s.score_max)
        : s.scoreMax !== undefined && s.scoreMax !== null
          ? Number(s.scoreMax)
          : null,
    feedback: String(s.feedback ?? ''),
    reviewedBy: s.reviewed_by ? String(s.reviewed_by) : s.reviewedBy ? String(s.reviewedBy) : null,
    reviewerName: s.reviewer_name ? String(s.reviewer_name) : s.reviewerName ? String(s.reviewerName) : null,
    reviewedAt: s.reviewed_at ? String(s.reviewed_at) : s.reviewedAt ? String(s.reviewedAt) : null,
    decisionAt: s.decision_at ? String(s.decision_at) : s.decisionAt ? String(s.decisionAt) : null,
    submittedAt: s.submitted_at ? String(s.submitted_at) : s.submittedAt ? String(s.submittedAt) : null,
    idempotencyKey: s.idempotency_key ? String(s.idempotency_key) : s.idempotencyKey ? String(s.idempotencyKey) : null,
    createdAt: s.created_at ? String(s.created_at) : s.createdAt ? String(s.createdAt) : undefined,
    updatedAt: s.updated_at ? String(s.updated_at) : s.updatedAt ? String(s.updatedAt) : undefined,
    files: mappedFiles,
  };
}

/**
 * Loads assignments configured for a single lesson.
 * @param {string} lessonId
 * @param {{ includeDrafts?: boolean; client?: import('../../types/kord.d.ts').AppSupabaseClient | null }} [opts]
 * @returns {Promise<import('../../types/kord.d.ts').LessonAssignment[]>}
 */
export async function getLessonAssignments(lessonId, { includeDrafts = false, client = supabase } = {}) {
  if (!lessonId) return [];
  const sb = requireSupabaseClient(client);
  let q = sb
    .from('lesson_assignments')
    .select('*')
    .eq('lesson_id', lessonId)
    .order('position', { ascending: true });
  if (!includeDrafts) {
    q = q.eq('publication_status', 'published');
  }
  const { data, error } = await q;
  if (error) throw error;
  return (data || [])
    .map(mapLessonAssignment)
    .sort((a, b) => a.position - b.position || String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
}

/**
 * Loads assignments for a list of lesson IDs across a course.
 * @param {string[]} lessonIds
 * @param {{ includeDrafts?: boolean; client?: import('../../types/kord.d.ts').AppSupabaseClient | null }} [opts]
 * @returns {Promise<import('../../types/kord.d.ts').LessonAssignment[]>}
 */
export async function getCourseLessonAssignments(
  lessonIds = [],
  { includeDrafts = false, client = supabase } = {}
) {
  const cleanIds = Array.from(new Set((lessonIds || []).filter(Boolean)));
  if (cleanIds.length === 0) return [];
  const sb = requireSupabaseClient(client);
  let q = sb
    .from('lesson_assignments')
    .select('*')
    .in('lesson_id', cleanIds)
    .order('position', { ascending: true });
  if (!includeDrafts) {
    q = q.eq('publication_status', 'published');
  }
  const { data, error } = await q;
  if (error) throw error;
  return (data || [])
    .map(mapLessonAssignment)
    .sort((a, b) => a.position - b.position || String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
}

/**
 * Author/update a lesson assignment via admin RPC.
 * @param {Partial<import('../../types/kord.d.ts').LessonAssignment> & { lessonId: string }} payload
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<import('../../types/kord.d.ts').LessonAssignment>}
 */
export async function adminUpsertLessonAssignment(payload, clientOverride = supabase) {
  const sb = requireSupabaseClient(clientOverride);
  const { data, error } = await sb.rpc('admin_upsert_lesson_assignment', {
    p_payload: payload,
  });
  if (error) throw new Error(error.message);
  return mapLessonAssignment(/** @type {Record<string, any>} */ (data));
}

/**
 * Deletes an unused lesson assignment or archives it if learner submissions exist.
 * @param {string} assignmentId
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<{ action: 'archived' | 'deleted' | string; id: string }>}
 */
export async function adminDeleteOrArchiveLessonAssignment(assignmentId, clientOverride = supabase) {
  const sb = requireSupabaseClient(clientOverride);
  const { data, error } = await sb.rpc('admin_delete_or_archive_lesson_assignment', {
    p_assignment_id: assignmentId,
  });
  if (error) throw new Error(error.message);
  const obj = /** @type {Record<string, any>} */ (data || {});
  return { action: String(obj.action || 'archived'), id: String(obj.id || assignmentId) };
}

/**
 * Loads all assignment submissions (and attached files) for a learner inside a course.
 * @param {string} courseId
 * @param {string} userId
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<import('../../types/kord.d.ts').LessonAssignmentSubmission[]>}
 */
export async function getLearnerCourseAssignmentSubmissions(courseId, userId, clientOverride = supabase) {
  if (!courseId || !userId) return [];
  const sb = requireSupabaseClient(clientOverride);
  const { data: subs, error } = await sb
    .from('lesson_assignment_submissions')
    .select('*')
    .eq('course_id', courseId)
    .eq('user_id', userId)
    .order('version_number', { ascending: false });
  if (error) throw error;
  const rows = subs || [];
  if (rows.length === 0) return [];

  const subIds = rows.map((r) => String(r.id));
  const { data: files, error: fErr } = await sb
    .from('lesson_assignment_submission_files')
    .select('*')
    .in('submission_id', subIds)
    .order('uploaded_at', { ascending: true });
  if (fErr) throw fErr;

  /** @type {Map<string, import('../../types/kord.d.ts').LessonAssignmentSubmissionFile[]>} */
  const filesBySub = new Map();
  (files || []).forEach((raw) => {
    const mapped = mapLessonAssignmentFile(raw);
    const list = filesBySub.get(mapped.submissionId) || [];
    list.push(mapped);
    filesBySub.set(mapped.submissionId, list);
  });

  return rows.map((r) => mapLessonAssignmentSubmission(r, filesBySub.get(String(r.id)) || []));
}

/**
 * Loads the active draft, latest non-draft submission, and descending version history for one assignment.
 * @param {string} assignmentId
 * @param {string} userId
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<{
 *   draft: import('../../types/kord.d.ts').LessonAssignmentSubmission | null;
 *   latestSubmission: import('../../types/kord.d.ts').LessonAssignmentSubmission | null;
 *   versions: import('../../types/kord.d.ts').LessonAssignmentSubmission[];
 * }>}
 */
export async function getLearnerAssignmentState(assignmentId, userId, clientOverride = supabase) {
  if (!assignmentId || !userId) {
    return { draft: null, latestSubmission: null, versions: [] };
  }
  const sb = requireSupabaseClient(clientOverride);
  const { data: subs, error } = await sb
    .from('lesson_assignment_submissions')
    .select('*')
    .eq('assignment_id', assignmentId)
    .eq('user_id', userId)
    .order('version_number', { ascending: false });
  if (error) throw error;
  const rows = subs || [];
  if (rows.length === 0) {
    return { draft: null, latestSubmission: null, versions: [] };
  }

  const subIds = rows.map((r) => String(r.id));
  const { data: files, error: fErr } = await sb
    .from('lesson_assignment_submission_files')
    .select('*')
    .in('submission_id', subIds)
    .order('uploaded_at', { ascending: true });
  if (fErr) throw fErr;

  /** @type {Map<string, import('../../types/kord.d.ts').LessonAssignmentSubmissionFile[]>} */
  const filesBySub = new Map();
  (files || []).forEach((raw) => {
    const mapped = mapLessonAssignmentFile(raw);
    const list = filesBySub.get(mapped.submissionId) || [];
    list.push(mapped);
    filesBySub.set(mapped.submissionId, list);
  });

  const mapped = rows.map((r) => mapLessonAssignmentSubmission(r, filesBySub.get(String(r.id)) || []));
  const draft = mapped.find((m) => m.status === 'draft') || null;
  const versions = mapped
    .filter((m) => m.status !== 'draft')
    .sort((a, b) => b.versionNumber - a.versionNumber);
  return {
    draft,
    latestSubmission: versions[0] || null,
    versions,
  };
}

/**
 * Saves or updates a learner's assignment draft via hardened RPC.
 * @param {{
 *   assignmentId: string;
 *   responseText?: string;
 *   externalLinks?: string[];
 *   explanation?: string;
 * }} payload
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<import('../../types/kord.d.ts').LessonAssignmentSubmission>}
 */
export async function saveLessonAssignmentDraft(payload, clientOverride = supabase) {
  const sb = requireSupabaseClient(clientOverride);
  const { data, error } = await sb.rpc('save_lesson_assignment_draft', {
    p_payload: {
      assignmentId: payload.assignmentId,
      responseText: payload.responseText ?? '',
      externalLinks: Array.isArray(payload.externalLinks) ? payload.externalLinks : [],
      explanation: payload.explanation ?? '',
    },
  });
  if (error) throw new Error(error.message);
  const res = /** @type {Record<string, any>} */ (data || {});
  const files = Array.isArray(res.files) ? res.files.map(mapLessonAssignmentFile) : [];
  return mapLessonAssignmentSubmission(res.submission || {}, files);
}

/**
 * Validates, uploads to private evidence storage, and attaches a file to the active assignment draft.
 * Cleans up the storage object if the metadata RPC rejects the attachment.
 * @param {{
 *   userId: string;
 *   assignment: import('../../types/kord.d.ts').LessonAssignment;
 *   file: File | { name: string; size: number; type: string; slice?: any; arrayBuffer?: any };
 * }} params
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<import('../../types/kord.d.ts').LessonAssignmentSubmissionFile>}
 */
export async function uploadLessonAssignmentFile({ userId, assignment, file }, clientOverride = supabase) {
  const sb = requireSupabaseClient(clientOverride);
  const validationError = await validateLessonAssignmentFileContent(file, assignment);
  if (validationError) {
    throw new Error(validationError);
  }

  const safeName = sanitizeEvidenceFilename(file.name);
  const storagePath = `${userId}/lesson-assignments/${assignment.id}/${Date.now()}-${safeName}`;

  const { error: uploadErr } = await sb.storage
    .from('evidence')
    .upload(storagePath, /** @type {File} */ (file));
  if (uploadErr) {
    throw new Error(uploadErr.message || 'Unable to upload file to private storage.');
  }

  const { data, error } = await sb.rpc('attach_lesson_assignment_file', {
    p_payload: {
      assignmentId: assignment.id,
      storagePath,
      originalFilename: file.name,
      safeFilename: safeName,
      mimeType: file.type || '',
      fileSizeBytes: Number(file.size || 0),
    },
  });

  if (error) {
    try {
      await sb.storage.from('evidence').remove([storagePath]);
    } catch {
      // Ignore secondary cleanup failure
    }
    throw new Error(error.message);
  }

  return mapLessonAssignmentFile(/** @type {Record<string, any>} */ (data || {}));
}

/**
 * Removes an attachment from a draft assignment submission and removes the draft storage object.
 * @param {{ fileId: string; storagePath?: string }} params
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<boolean>}
 */
export async function removeLessonAssignmentDraftFile({ fileId, storagePath }, clientOverride = supabase) {
  const sb = requireSupabaseClient(clientOverride);
  const { data, error } = await sb.rpc('remove_lesson_assignment_draft_file', {
    p_file_id: fileId,
  });
  if (error) throw new Error(error.message);
  if (storagePath) {
    try {
      await sb.storage.from('evidence').remove([storagePath]);
    } catch {
      // Best-effort orphan cleanup for deleted draft file
    }
  }
  return Boolean(data);
}

/**
 * Submits an immutable versioned lesson assignment submission using idempotency protection.
 * @param {{
 *   userId: string;
 *   assignmentId: string;
 *   responseText?: string;
 *   externalLinks?: string[];
 *   explanation?: string;
 *   idempotencyKey?: string;
 * }} payload
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<import('../../types/kord.d.ts').LessonAssignmentSubmission>}
 */
export async function submitLessonAssignment(
  { userId, assignmentId, responseText, externalLinks, explanation, idempotencyKey },
  clientOverride = supabase
) {
  const sb = requireSupabaseClient(clientOverride);
  const effectiveKey =
    idempotencyKey ||
    buildIdempotencyKey(
      'lesson-assignment-submit',
      userId,
      assignmentId,
      responseText ?? '',
      JSON.stringify(externalLinks || []),
      explanation ?? ''
    );
  const lockKey = buildIdempotencyKey('lesson-assignment-lock', userId, assignmentId, effectiveKey);

  return runIdempotent(
    lockKey,
    async () => {
      /** @type {Record<string, any>} */
      const rpcPayload = {
        assignmentId,
        idempotencyKey: effectiveKey,
      };
      if (responseText !== undefined) rpcPayload.responseText = responseText;
      if (externalLinks !== undefined) rpcPayload.externalLinks = externalLinks;
      if (explanation !== undefined) rpcPayload.explanation = explanation;

      const { data, error } = await sb.rpc('submit_lesson_assignment', {
        p_payload: rpcPayload,
      });
      if (error) throw new Error(error.message);
      const res = /** @type {Record<string, any>} */ (data || {});
      const files = Array.isArray(res.files) ? res.files.map(mapLessonAssignmentFile) : [];
      return mapLessonAssignmentSubmission(res.submission || {}, files);
    },
    { cacheResult: false }
  );
}

/**
 * Issues a short-lived signed URL for an authorized learner/admin attachment preview/download.
 * @param {string | null | undefined} storagePath
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function getSignedLessonAssignmentFileUrl(storagePath, clientOverride = supabase) {
  if (!storagePath) return null;
  const sb = requireSupabaseClient(clientOverride);
  const { data, error } = await sb.storage.from('evidence').createSignedUrl(storagePath, 120);
  if (error) throw error;
  return data?.signedUrl || null;
}

/**
 * Lists lesson assignment submissions for the admin grading queue with filters and pagination.
 * @param {{
 *   courseId?: string;
 *   phaseId?: string;
 *   lessonId?: string;
 *   assignmentId?: string;
 *   status?: string;
 *   search?: string;
 *   dateFrom?: string;
 *   dateTo?: string;
 *   page?: number;
 *   pageSize?: number;
 * }} [filters]
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<{
 *   items: import('../../types/kord.d.ts').LessonAssignmentAdminItem[];
 *   totalCount: number;
 *   page: number;
 *   pageSize: number;
 * }>}
 */
export async function adminListLessonAssignmentSubmissions(filters = {}, clientOverride = supabase) {
  const sb = requireSupabaseClient(clientOverride);
  const { data, error } = await sb.rpc('admin_list_lesson_assignment_submissions', {
    p_filters: filters,
  });
  if (error) throw new Error(error.message);
  const res = /** @type {Record<string, any>} */ (data || {});
  const items = Array.isArray(res.items)
    ? res.items.map((item) => ({
        ...mapLessonAssignmentSubmission(item),
        assignmentTitle: String(item.assignmentTitle || 'Assignment'),
        assignmentRequired: item.assignmentRequired !== false,
        learnerName: String(item.learnerName || 'Learner'),
        learnerEmail: String(item.learnerEmail || ''),
        courseTitle: String(item.courseTitle || ''),
        courseSlug: String(item.courseSlug || ''),
        phaseId: String(item.phaseId || ''),
        phaseTitle: String(item.phaseTitle || ''),
        phasePosition: Number(item.phasePosition || 1),
        lessonTitle: String(item.lessonTitle || ''),
        lessonPosition: Number(item.lessonPosition || 1),
      }))
    : [];
  return {
    items,
    totalCount: Number(res.totalCount ?? items.length),
    page: Number(res.page || 1),
    pageSize: Number(res.pageSize || 20),
  };
}

/**
 * Loads full detail and full immutable version history for a submitted lesson assignment.
 * @param {string} submissionId
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<import('../../types/kord.d.ts').LessonAssignmentDetailResult>}
 */
export async function adminGetLessonAssignmentSubmissionDetail(submissionId, clientOverride = supabase) {
  const sb = requireSupabaseClient(clientOverride);
  const { data, error } = await sb.rpc('admin_get_lesson_assignment_submission_detail', {
    p_submission_id: submissionId,
  });
  if (error) throw new Error(error.message);
  const res = /** @type {Record<string, any>} */ (data || {});
  const sub = res.submission || {};
  return {
    submission: {
      ...mapLessonAssignmentSubmission(sub),
      assignmentTitle: String(sub.assignmentTitle || 'Assignment'),
      assignmentRequired: sub.assignmentRequired !== false,
      learnerName: String(sub.learnerName || 'Learner'),
      learnerEmail: String(sub.learnerEmail || ''),
      courseTitle: String(sub.courseTitle || ''),
      courseSlug: String(sub.courseSlug || ''),
      phaseId: String(sub.phaseId || ''),
      phaseTitle: String(sub.phaseTitle || ''),
      phasePosition: Number(sub.phasePosition || 1),
      lessonTitle: String(sub.lessonTitle || ''),
      lessonPosition: Number(sub.lessonPosition || 1),
    },
    versions: Array.isArray(res.versions)
      ? res.versions.map((v) => mapLessonAssignmentSubmission({ ...v, assignmentId: sub.assignmentId, userId: sub.userId, courseId: sub.courseId, lessonId: sub.lessonId }))
      : [],
  };
}

/**
 * Grades (approves or requests revision on) a submitted lesson assignment via authoritative RPC.
 * @param {{
 *   submissionId: string;
 *   status: 'approved' | 'needs_revision';
 *   rubricScores: Record<string, number>;
 *   feedback: string;
 * }} payload
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<import('../../types/kord.d.ts').LessonAssignmentSubmission>}
 */
export async function adminReviewLessonAssignment(
  { submissionId, status, rubricScores, feedback },
  clientOverride = supabase
) {
  const sb = requireSupabaseClient(clientOverride);
  const cleanFeedback = String(feedback || '').trim();
  const key = buildIdempotencyKey('la-review', submissionId, status, JSON.stringify(rubricScores), cleanFeedback);
  return runIdempotent(
    key,
    async () => {
      const { data, error } = await sb.rpc('admin_review_lesson_assignment', {
        p_submission_id: submissionId,
        p_status: status,
        p_rubric_scores: rubricScores || {},
        p_feedback: cleanFeedback,
      });
      if (error) throw new Error(error.message);
      const res = /** @type {Record<string, any>} */ (data || {});
      const files = Array.isArray(res.files) ? res.files.map(mapLessonAssignmentFile) : [];
      return mapLessonAssignmentSubmission(res.submission || {}, files);
    },
    { cacheResult: false }
  );
}

/**
 * Checks authoritative PostgreSQL progression gate for a specific lesson.
 * @param {string} lessonId
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<import('../../types/kord.d.ts').LessonAccessResult>}
 */
export async function canAccessLesson(lessonId, clientOverride = supabase) {
  const sb = requireSupabaseClient(clientOverride);
  const { data, error } = await sb.rpc('can_access_lesson', {
    p_lesson_id: lessonId,
  });
  if (error) throw new Error(error.message);
  const res = /** @type {Record<string, any>} */ (data || {});
  return {
    allowed: Boolean(res.allowed),
    reason: String(res.reason || 'ok'),
    courseId: res.courseId ? String(res.courseId) : null,
    blockingLessonId: res.blockingLessonId ? String(res.blockingLessonId) : null,
    blockingLessonTitle: res.blockingLessonTitle ? String(res.blockingLessonTitle) : null,
    blockingPhaseId: res.blockingPhaseId ? String(res.blockingPhaseId) : null,
    blockingAssignmentIds: Array.isArray(res.blockingAssignmentIds) ? res.blockingAssignmentIds.map(String) : [],
    unapprovedCurrentAssignmentIds: Array.isArray(res.unapprovedCurrentAssignmentIds)
      ? res.unapprovedCurrentAssignmentIds.map(String)
      : [],
  };
}
