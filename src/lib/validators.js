/**
 * Core library module: validators.js. Exports: MIN_PASSWORD_LENGTH, isValidEmail, isValidUrl, validateLoginForm, validateForgotPasswordForm, validateResetPasswordForm.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
// SEC-06: minimum length for NEW passwords (signup / reset / change).
// Sign-in deliberately does not enforce this, so existing accounts with
// shorter legacy passwords are not locked out client-side.
export const MIN_PASSWORD_LENGTH = 10;

/** @param {unknown} email */
export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

/** @param {unknown} url */
export function isValidUrl(url) {
  if (!url) return false;
  try {
    const parsed = new URL(String(url).trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/** @param {{ email?: string; password?: string }} input */
export function validateLoginForm({ email, password }) {
  /** @type {Record<string, string>} */
  const errors = {};
  if (!isValidEmail(email)) {
    errors.email = 'Enter a valid email address.';
  }
  if (!password) {
    errors.password = 'Enter your password.';
  }
  return errors;
}

/** @param {{ email?: string }} input */
export function validateForgotPasswordForm({ email }) {
  /** @type {Record<string, string>} */
  const errors = {};
  const cleanEmail = String(email || '').trim();
  if (!cleanEmail) {
    errors.email = 'Enter your email address.';
  } else if (cleanEmail.length > 254) {
    errors.email = 'Email address must be 254 characters or fewer.';
  } else if (!isValidEmail(cleanEmail)) {
    errors.email = 'Enter a valid email address.';
  }
  return errors;
}

/** @param {{ password?: string; confirmPassword?: string }} input */
export function validateResetPasswordForm({ password, confirmPassword }) {
  /** @type {Record<string, string>} */
  const errors = {};
  const rawPassword = String(password || '');
  const rawConfirm = String(confirmPassword || '');

  if (!rawPassword || rawPassword.length < MIN_PASSWORD_LENGTH) {
    errors.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  } else if (rawPassword.length > 128) {
    errors.password = 'Password must be 128 characters or fewer.';
  }

  if (!rawConfirm) {
    errors.confirmPassword = 'Confirm your new password.';
  } else if (rawPassword !== rawConfirm) {
    errors.confirmPassword = 'Passwords do not match.';
  }

  return errors;
}

/** @param {{ firstName?: string; lastName?: string; email?: string; password?: string; confirmPassword?: string }} input */
export function validateSignupForm({ firstName, lastName, email, password, confirmPassword }) {
  /** @type {Record<string, string>} */
  const errors = {};
  if (!firstName || String(firstName).trim().length < 2) {
    errors.firstName = 'Enter your first name (at least 2 characters).';
  }
  if (!lastName || String(lastName).trim().length < 1) {
    errors.lastName = 'Enter your last name.';
  }
  if (!isValidEmail(email)) {
    errors.email = 'Enter a valid email address.';
  }
  if (!password || String(password).length < MIN_PASSWORD_LENGTH) {
    errors.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (password !== confirmPassword) {
    errors.confirmPassword = 'Passwords do not match.';
  }
  return errors;
}

export const DEFAULT_ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/zip',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'audio/mpeg',
  'audio/wav',
  'audio/mp4',
  'audio/webm',
  'audio/ogg',
  'video/mp4',
  'video/webm',
  'video/quicktime',
];

/** @type {Record<string, string[]>} */
export const MIME_EXTENSION_MAP = {
  'application/pdf': ['pdf'],
  'image/png': ['png'],
  'image/jpeg': ['jpg', 'jpeg'],
  'image/webp': ['webp'],
  'text/plain': ['txt'],
  'text/markdown': ['md', 'markdown'],
  'text/csv': ['csv'],
  'application/zip': ['zip'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['docx'],
  'audio/mpeg': ['mp3'],
  'audio/wav': ['wav'],
  'audio/mp4': ['m4a', 'mp4'],
  'audio/webm': ['webm'],
  'audio/ogg': ['ogg'],
  'video/mp4': ['mp4'],
  'video/webm': ['webm'],
  'video/quicktime': ['mov'],
};

export const BLOCKED_EXTENSIONS = new Set([
  'exe', 'bat', 'cmd', 'sh', 'js', 'mjs', 'cjs', 'html', 'htm', 'svg', 'php', 'py', 'rb', 'dll', 'msi', 'app',
]);

export const EVIDENCE_ALLOWED_MIME_TYPES = [...DEFAULT_ALLOWED_MIME_TYPES];
export const EVIDENCE_ALLOWED_EXTENSIONS = Array.from(
  new Set(DEFAULT_ALLOWED_MIME_TYPES.flatMap((mime) => MIME_EXTENSION_MAP[mime] || []))
);

/** @param {unknown} fileName */
export function getFileExtension(fileName) {
  const clean = String(fileName || '').trim();
  const idx = clean.lastIndexOf('.');
  if (idx <= 0 || idx === clean.length - 1) return '';
  return clean.slice(idx + 1).toLowerCase();
}

/**
 * @param {{ name?: string; size?: number; type?: string } | null | undefined} file
 * @param {Partial<import('../types/kord.d.ts').Challenge>} [challenge]
 */
export function validateEvidenceFile(file, challenge = {}) {
  if (!file) return null;
  const maxMb = Number(challenge.maxFileSizeMb || 25);
  const maxBytes = maxMb * 1024 * 1024;
  if (Number(file.size || 0) <= 0) {
    return 'Uploaded file appears empty.';
  }
  if (Number(file.size || 0) > maxBytes) {
    return `File exceeds the ${maxMb} MB maximum upload size for this assignment.`;
  }

  const ext = getFileExtension(file.name);
  if (!ext || BLOCKED_EXTENSIONS.has(ext)) {
    return `File extension ".${ext || 'unknown'}" is not allowed for security reasons.`;
  }

  const allowedMimes =
    Array.isArray(challenge.allowedMimeTypes) && challenge.allowedMimeTypes.length > 0
      ? challenge.allowedMimeTypes
      : DEFAULT_ALLOWED_MIME_TYPES;

  const allowedExts = new Set(
    allowedMimes.flatMap((mime) => MIME_EXTENSION_MAP[mime] || [])
  );

  if (!allowedExts.has(ext)) {
    return `File extension ".${ext}" is not permitted for this assignment. Accepted extensions: ${Array.from(allowedExts).map((e) => `.${e}`).join(', ')}.`;
  }

  if (!file.type || !allowedMimes.includes(file.type)) {
    return `File MIME type (${file.type || 'missing'}) is not permitted for this assignment. Accepted types: ${allowedMimes.join(', ')}.`;
  }

  const mimeExts = MIME_EXTENSION_MAP[file.type] || [];
  if (mimeExts.length > 0 && !mimeExts.includes(ext)) {
    return `File extension ".${ext}" does not match declared MIME type "${file.type}".`;
  }

  return null;
}

/** @param {unknown} fileName */
export function sanitizeEvidenceFilename(fileName) {
  const base = String(fileName || 'evidence').split(/[\\/]/).pop() || 'evidence';
  const dotIdx = base.lastIndexOf('.');
  const rawStem = dotIdx > 0 ? base.slice(0, dotIdx) : base;
  const rawExt = dotIdx > 0 ? base.slice(dotIdx + 1) : '';
  const safeStem = rawStem
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'evidence';
  const safeExt = rawExt.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 12);
  return safeExt ? `${safeStem}.${safeExt}` : safeStem;
}

/**
 * @param {Uint8Array} bytes
 * @param {number} offset
 * @param {number[]} expected
 */
function bytesMatch(bytes, offset, expected) {
  if (!bytes || bytes.length < offset + expected.length) return false;
  for (let i = 0; i < expected.length; i += 1) {
    if (bytes[offset + i] !== expected[i]) return false;
  }
  return true;
}

/**
 * @param {Uint8Array} bytes
 * @param {number} offset
 * @param {number} length
 */
function asciiAt(bytes, offset, length) {
  if (!bytes || bytes.length < offset + length) return '';
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += String.fromCharCode(bytes[offset + i]);
  }
  return out;
}

/** @param {File | { name?: string; slice?: (start: number, end: number) => Blob | { arrayBuffer: () => Promise<ArrayBufferLike> }; arrayBuffer?: () => Promise<ArrayBufferLike> } | null | undefined} file */
export async function inspectEvidenceFileSignature(file) {
  if (!file) return null;
  const ext = getFileExtension(file.name);
  let buffer;
  try {
    const slice = typeof file.slice === 'function' ? file.slice(0, 512) : file;
    if (typeof slice?.arrayBuffer === 'function') {
      buffer = await slice.arrayBuffer();
    } else if (typeof file.arrayBuffer === 'function') {
      buffer = (await file.arrayBuffer()).slice(0, 512);
    } else {
      return null;
    }
  } catch {
    return 'Unable to inspect uploaded file header.';
  }

  const bytes = new Uint8Array(buffer);
  if (bytes.length === 0) {
    return 'Uploaded file appears empty.';
  }

  if (ext === 'pdf') {
    if (asciiAt(bytes, 0, 5) !== '%PDF-') {
      return 'File contents do not match a valid PDF document (%PDF- signature missing).';
    }
  } else if (ext === 'png') {
    if (!bytesMatch(bytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
      return 'File contents do not match a valid PNG image signature.';
    }
  } else if (ext === 'jpg' || ext === 'jpeg') {
    if (!bytesMatch(bytes, 0, [0xff, 0xd8, 0xff])) {
      return 'File contents do not match a valid JPEG image signature.';
    }
  } else if (ext === 'webp') {
    if (asciiAt(bytes, 0, 4) !== 'RIFF' || asciiAt(bytes, 8, 4) !== 'WEBP') {
      return 'File contents do not match a valid WebP image container.';
    }
  } else if (ext === 'zip' || ext === 'docx') {
    const isZip =
      bytesMatch(bytes, 0, [0x50, 0x4b, 0x03, 0x04]) ||
      bytesMatch(bytes, 0, [0x50, 0x4b, 0x05, 0x06]) ||
      bytesMatch(bytes, 0, [0x50, 0x4b, 0x07, 0x08]);
    if (!isZip) {
      return `File contents do not match a valid .${ext} archive container.`;
    }
  } else if (ext === 'wav') {
    if (asciiAt(bytes, 0, 4) !== 'RIFF' || asciiAt(bytes, 8, 4) !== 'WAVE') {
      return 'File contents do not match a valid WAV audio header.';
    }
  } else if (ext === 'ogg') {
    if (asciiAt(bytes, 0, 4) !== 'OggS') {
      return 'File contents do not match a valid Ogg container signature.';
    }
  } else if (ext === 'mp3') {
    const hasId3 = asciiAt(bytes, 0, 3) === 'ID3';
    const hasFrameSync = bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
    if (!hasId3 && !hasFrameSync) {
      return 'File contents do not match a valid MP3 audio header.';
    }
  } else if (ext === 'mp4' || ext === 'm4a' || ext === 'mov') {
    if (asciiAt(bytes, 4, 4) !== 'ftyp') {
      return `File contents do not match a valid .${ext} media container (ftyp box missing).`;
    }
  } else if (ext === 'webm') {
    if (!bytesMatch(bytes, 0, [0x1a, 0x45, 0xdf, 0xa3])) {
      return 'File contents do not match a valid WebM container signature.';
    }
  } else if (ext === 'txt' || ext === 'md' || ext === 'markdown' || ext === 'csv') {
    if (bytes.includes(0)) {
      return 'Binary data detected inside plain-text evidence file.';
    }
    if (bytesMatch(bytes, 0, [0x4d, 0x5a]) || bytesMatch(bytes, 0, [0x7f, 0x45, 0x4c, 0x46])) {
      return 'Executable binary payload disguised as a text file is not allowed.';
    }
    const sample = asciiAt(bytes, 0, Math.min(bytes.length, 256)).toLowerCase();
    if (
      sample.includes('<script') ||
      sample.includes('<!doctype html') ||
      sample.includes('<html') ||
      sample.includes('<svg')
    ) {
      return 'Active HTML or script markup inside text evidence files is blocked for security.';
    }
  }

  return null;
}

/**
 * @param {File | { name?: string; size?: number; type?: string; slice?: (start: number, end: number) => Blob | { arrayBuffer: () => Promise<ArrayBufferLike> }; arrayBuffer?: () => Promise<ArrayBufferLike> } | null | undefined} file
 * @param {Partial<import('../types/kord.d.ts').Challenge>} [challenge]
 */
export async function validateEvidenceFileContent(file, challenge = {}) {
  const syncError = validateEvidenceFile(file, challenge);
  if (syncError) return syncError;
  return inspectEvidenceFileSignature(file);
}

/**
 * @param {import('../types/kord.d.ts').RubricCriterion[]} [rubric]
 * @returns {{ valid: true; totalWeight: number; totalPoints: number; error: null } | { valid: false; totalWeight: number; totalPoints: number; error: string }}
 */
export function validateRubricWeights(rubric = []) {
  if (!Array.isArray(rubric) || rubric.length === 0) {
    return { valid: false, totalWeight: 0, totalPoints: 0, error: 'Rubric must include at least 1 criterion.' };
  }
  let totalWeight = 0;
  let totalPoints = 0;
  for (const item of rubric) {
    const label = String(item?.label || '').trim();
    const maxPts = Number(item?.maxPoints || 0);
    const weight = Number(item?.weightPercent ?? item?.weight ?? 0);
    if (!label) {
      return { valid: false, totalWeight, totalPoints, error: 'Every rubric criterion needs a label.' };
    }
    if (!Number.isFinite(maxPts) || maxPts <= 0) {
      return { valid: false, totalWeight, totalPoints, error: `Rubric criterion "${label}" must have maxPoints > 0.` };
    }
    if (!Number.isFinite(weight) || weight <= 0) {
      return { valid: false, totalWeight, totalPoints, error: `Rubric criterion "${label}" must have weightPercent > 0.` };
    }
    totalWeight += weight;
    totalPoints += maxPts;
  }
  if (Math.round(totalWeight) !== 100) {
    return {
      valid: false,
      totalWeight,
      totalPoints,
      error: `Rubric weights must total 100% (currently ${totalWeight}%).`,
    };
  }
  return { valid: true, totalWeight, totalPoints, error: null };
}

/**
 * @param {{
 *   evidenceUrl?: string;
 *   repoUrl?: string;
 *   file?: { name?: string; size?: number; type?: string } | null;
 *   submissionText?: string;
 *   explanation?: string;
 *   challenge?: Partial<import('../types/kord.d.ts').Challenge>;
 * }} input
 */
export function validateSubmissionForm({ evidenceUrl, repoUrl, file, submissionText, explanation, challenge = {} }) {
  /** @type {Record<string, string>} */
  const errors = {};
  const allowed =
    Array.isArray(challenge.allowedEvidenceTypes) && challenge.allowedEvidenceTypes.length > 0
      ? challenge.allowedEvidenceTypes
      : ['written', 'file', 'project_url', 'repo_url', 'screenshot', 'audio', 'video'];

  const hasUrl = Boolean(evidenceUrl && evidenceUrl.trim().length > 0);
  const hasRepo = Boolean(repoUrl && repoUrl.trim().length > 0);
  const hasFile = Boolean(file);
  const rawText = String(submissionText || '').trim();
  const hasWritten = rawText.length >= 20;

  if (!hasUrl && !hasRepo && !hasFile && !hasWritten) {
    errors.evidence =
      'Provide at least one permitted deliverable (project URL, repository link, uploaded file, or written response of 20+ characters).';
  }
  if (hasUrl) {
    if (!allowed.includes('project_url')) {
      errors.evidenceUrl = 'Project URLs are not listed in accepted evidence types for this assignment.';
    } else if (!isValidUrl(evidenceUrl)) {
      errors.evidenceUrl = 'Enter a full URL starting with https:// or http://.';
    }
  }
  if (hasRepo) {
    if (!allowed.includes('repo_url')) {
      errors.repoUrl = 'Repository links are not listed in accepted evidence types for this assignment.';
    } else if (!isValidUrl(repoUrl)) {
      errors.repoUrl = 'Enter a valid repository URL starting with https:// or http://.';
    }
  }
  if (rawText.length > 0 && !allowed.includes('written')) {
    errors.submissionText = 'Written text deliverables are not accepted for this assignment.';
  }
  if (file) {
    const acceptsAnyFile =
      allowed.includes('file') ||
      allowed.includes('screenshot') ||
      allowed.includes('audio') ||
      allowed.includes('video');
    if (!acceptsAnyFile) {
      errors.file = 'File uploads are not accepted for this assignment.';
    } else {
      const fileErr = validateEvidenceFile(file, challenge);
      if (fileErr) {
        errors.file = fileErr;
      } else if (!allowed.includes('file')) {
        const mime = String(file.type || '');
        const subtypeOk =
          (allowed.includes('screenshot') && mime.startsWith('image/')) ||
          (allowed.includes('audio') && mime.startsWith('audio/')) ||
          (allowed.includes('video') && mime.startsWith('video/'));
        if (!subtypeOk) {
          errors.file = 'Uploaded file category is not accepted for this assignment.';
        }
      }
    }
  }
  if (!explanation || explanation.trim().length < 20) {
    errors.explanation = 'Explain what you produced and how it meets the brief (at least 20 characters).';
  }
  return errors;
}

export const LESSON_ASSIGNMENT_MAX_FILE_SIZE_CAP_BYTES = 52428800;
export const LESSON_ASSIGNMENT_MAX_ATTACHMENTS_CAP = 10;

const BUCKET_ALLOWED_MIME_SET = new Set(DEFAULT_ALLOWED_MIME_TYPES);
const BUCKET_ALLOWED_EXT_SET = new Set(
  DEFAULT_ALLOWED_MIME_TYPES.flatMap((m) => MIME_EXTENSION_MAP[m] || [])
);

/**
 * Validates admin configuration for a lesson assignment before saving/publishing.
 * @param {Partial<import('../types/kord.d.ts').LessonAssignment>} config
 * @returns {{ valid: boolean; errors: Record<string, string> }}
 */
export function validateLessonAssignmentConfig(config = {}) {
  /** @type {Record<string, string>} */
  const errors = {};
  const title = String(config.title || '').trim();
  const instructions = String(config.instructions || '').trim();
  const pub = String(config.publicationStatus || 'draft');
  const allowText = Boolean(config.allowText);
  const allowFiles = Boolean(config.allowFiles);
  const allowLinks = Boolean(config.allowLinks);
  const maxBytes = Number(config.maxFileSizeBytes ?? 26214400);
  const maxAttach = Number(config.maxAttachments ?? 5);
  const minText = Number(config.minTextLength ?? 20);
  const maxText = Number(config.maxTextLength ?? 20000);
  const maxScore = Number(config.maxScore ?? 20);

  if (title.length < 3) {
    errors.title = 'Assignment title must be at least 3 characters.';
  }
  if (!['draft', 'published', 'archived'].includes(pub)) {
    errors.publicationStatus = 'Invalid publication status.';
  }
  if (pub === 'published' && instructions.length < 10) {
    errors.instructions = 'Published assignments require clear instructions (at least 10 characters).';
  }
  if (!allowText && !allowFiles && !allowLinks) {
    errors.methods = 'Enable at least one submission method (written text, file uploads, or external links).';
  }
  if (!Number.isFinite(maxBytes) || maxBytes <= 0 || maxBytes > LESSON_ASSIGNMENT_MAX_FILE_SIZE_CAP_BYTES) {
    errors.maxFileSizeBytes = 'Max file size must be between 1 byte and 50 MiB (52,428,800 bytes).';
  }
  if (!Number.isInteger(maxAttach) || maxAttach < 1 || maxAttach > LESSON_ASSIGNMENT_MAX_ATTACHMENTS_CAP) {
    errors.maxAttachments = 'Max attachments must be between 1 and 10.';
  }
  if (!Number.isInteger(minText) || minText < 0) {
    errors.minTextLength = 'Minimum text length must be 0 or greater.';
  }
  if (!Number.isInteger(maxText) || maxText < Math.max(0, minText) || maxText > 50000) {
    errors.maxTextLength = 'Maximum text length must be >= minimum text length and <= 50,000.';
  }

  const allowedExts = Array.isArray(config.allowedExtensions) ? config.allowedExtensions : [];
  for (const rawExt of allowedExts) {
    const ext = String(rawExt || '').trim().toLowerCase().replace(/^\./, '');
    if (ext && (BLOCKED_EXTENSIONS.has(ext) || !BUCKET_ALLOWED_EXT_SET.has(ext))) {
      errors.allowedExtensions = `Extension ".${ext}" is not permitted by private evidence storage policy.`;
      break;
    }
  }

  const allowedMimes = Array.isArray(config.allowedMimeTypes) ? config.allowedMimeTypes : [];
  for (const rawMime of allowedMimes) {
    const mime = String(rawMime || '').trim().toLowerCase();
    if (mime && !BUCKET_ALLOWED_MIME_SET.has(mime)) {
      errors.allowedMimeTypes = `MIME type "${mime}" is not permitted by private evidence storage policy.`;
      break;
    }
  }

  const rubric = Array.isArray(config.rubric) ? config.rubric : [];
  if (rubric.length > 0) {
    for (const item of rubric) {
      if (!String(item?.id || '').trim() || !String(item?.label || '').trim()) {
        errors.rubric = 'Every rubric criterion needs an id and label.';
        break;
      }
      const pts = Number(item?.maxPoints || 0);
      if (!Number.isInteger(pts) || pts <= 0) {
        errors.rubric = `Rubric criterion "${item.label}" must have positive integer maxPoints.`;
        break;
      }
    }
  } else if (!Number.isInteger(maxScore) || maxScore <= 0) {
    errors.maxScore = 'Maximum score must be a positive integer.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

/**
 * Validates a single uploaded file against a lesson assignment's configured allowlists & limits.
 * @param {{ name?: string; size?: number; type?: string } | null | undefined} file
 * @param {Partial<import('../types/kord.d.ts').LessonAssignment>} [assignment]
 * @returns {string | null}
 */
export function validateLessonAssignmentFile(file, assignment = {}) {
  if (!file) return null;
  if (assignment.allowFiles === false) {
    return 'File attachments are not enabled for this assignment.';
  }
  const maxBytes = Math.min(
    LESSON_ASSIGNMENT_MAX_FILE_SIZE_CAP_BYTES,
    Math.max(1, Number(assignment.maxFileSizeBytes || 26214400))
  );
  const maxMbLabel = Number((maxBytes / (1024 * 1024)).toFixed(1));
  const size = Number(file.size || 0);
  if (size <= 0) {
    return 'Uploaded file appears empty.';
  }
  if (size > maxBytes) {
    return `File exceeds the ${maxMbLabel} MB maximum upload size for this assignment.`;
  }

  const ext = getFileExtension(file.name);
  if (!ext || BLOCKED_EXTENSIONS.has(ext) || !BUCKET_ALLOWED_EXT_SET.has(ext)) {
    return `File extension ".${ext || 'unknown'}" is not allowed for security reasons.`;
  }

  const configuredExts =
    Array.isArray(assignment.allowedExtensions) && assignment.allowedExtensions.length > 0
      ? assignment.allowedExtensions.map((e) => String(e || '').trim().toLowerCase().replace(/^\./, '')).filter(Boolean)
      : null;
  if (configuredExts && !configuredExts.includes(ext)) {
    return `File extension ".${ext}" is not permitted for this assignment. Accepted: ${configuredExts.map((e) => `.${e}`).join(', ')}.`;
  }

  const configuredMimes =
    Array.isArray(assignment.allowedMimeTypes) && assignment.allowedMimeTypes.length > 0
      ? assignment.allowedMimeTypes.map((m) => String(m || '').trim().toLowerCase()).filter(Boolean)
      : DEFAULT_ALLOWED_MIME_TYPES;

  const declaredMime = String(file.type || '').trim().toLowerCase();
  if (!declaredMime || !configuredMimes.includes(declaredMime)) {
    return `File MIME type (${declaredMime || 'missing'}) is not permitted for this assignment.`;
  }

  const mimeExts = MIME_EXTENSION_MAP[declaredMime] || [];
  if (mimeExts.length > 0 && !mimeExts.includes(ext)) {
    return `File extension ".${ext}" does not match declared MIME type "${declaredMime}".`;
  }

  return null;
}

/**
 * Validates file metadata AND binary/text magic-byte signature for a lesson assignment upload.
 * @param {File | { name?: string; size?: number; type?: string; slice?: (start: number, end: number) => Blob | { arrayBuffer: () => Promise<ArrayBufferLike> }; arrayBuffer?: () => Promise<ArrayBufferLike> } | null | undefined} file
 * @param {Partial<import('../types/kord.d.ts').LessonAssignment>} [assignment]
 * @returns {Promise<string | null>}
 */
export async function validateLessonAssignmentFileContent(file, assignment = {}) {
  const syncErr = validateLessonAssignmentFile(file, assignment);
  if (syncErr) return syncErr;
  return inspectEvidenceFileSignature(file);
}

/**
 * Validates learner submission payload for a lesson assignment before calling submit RPC.
 * @param {{
 *   assignment: Partial<import('../types/kord.d.ts').LessonAssignment>;
 *   responseText?: string;
 *   externalLinks?: string[];
 *   files?: Array<unknown>;
 *   explanation?: string;
 * }} input
 * @returns {{ valid: boolean; errors: Record<string, string> }}
 */
export function validateLessonAssignmentSubmission({
  assignment = {},
  responseText = '',
  externalLinks = [],
  files = [],
  explanation = '',
}) {
  /** @type {Record<string, string>} */
  const errors = {};
  const allowText = Boolean(assignment.allowText);
  const allowFiles = Boolean(assignment.allowFiles);
  const allowLinks = Boolean(assignment.allowLinks);
  const minLen = Math.max(0, Number(assignment.minTextLength ?? 20));
  const maxLen = Math.max(minLen, Number(assignment.maxTextLength ?? 20000));
  const maxAttach = Math.min(10, Math.max(1, Number(assignment.maxAttachments ?? 5)));

  const cleanText = String(responseText || '').trim();
  const cleanLinks = (Array.isArray(externalLinks) ? externalLinks : [])
    .map((l) => String(l || '').trim())
    .filter(Boolean);
  const attachedFiles = Array.isArray(files) ? files : [];
  const cleanExplanation = String(explanation || '').trim();

  if (cleanText.length > 0 && !allowText) {
    errors.responseText = 'Written text responses are not enabled for this assignment.';
  } else if (allowText && cleanText.length > 0) {
    if (cleanText.length < minLen) {
      errors.responseText = `Written response must be at least ${minLen} characters.`;
    } else if (String(responseText || '').length > maxLen) {
      errors.responseText = `Written response cannot exceed ${maxLen} characters.`;
    }
  }

  if (cleanLinks.length > 0 && !allowLinks) {
    errors.externalLinks = 'External links are not enabled for this assignment.';
  } else if (cleanLinks.length > 10) {
    errors.externalLinks = 'A maximum of 10 external links is allowed.';
  } else {
    for (const url of cleanLinks) {
      if (!isValidUrl(url)) {
        errors.externalLinks = `Invalid external link "${url}". Enter a full URL starting with https:// or http://.`;
        break;
      }
    }
  }

  if (attachedFiles.length > 0 && !allowFiles) {
    errors.files = 'File attachments are not enabled for this assignment.';
  } else if (attachedFiles.length > maxAttach) {
    errors.files = `You can attach at most ${maxAttach} file(s) to this assignment.`;
  }

  const hasText = allowText && cleanText.length >= minLen && cleanText.length > 0;
  const hasFiles = allowFiles && attachedFiles.length > 0;
  const hasLinks = allowLinks && cleanLinks.length > 0;

  if (!hasText && !hasFiles && !hasLinks) {
    errors.deliverable = 'Provide at least one enabled deliverable (written response, uploaded file, or external link) before submitting.';
  }

  if (assignment.requireExplanation && cleanExplanation.length < 20) {
    errors.explanation = 'Provide an explanation note (at least 20 characters) describing your submission.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}


export const OPPORTUNITY_TYPE_VALUES = [
  'Internship', 'Junior Role', 'Apprenticeship', 'Fellowship', 'Project',
  'Graduate Role', 'Full-time Role', 'Part-time Role', 'Contract', 'Volunteer',
];
export const WORK_MODE_VALUES = ['Remote', 'Hybrid', 'On-site'];

/** @param {unknown} value */
function isHttpsUrl(value) {
  try {
    const parsed = new URL(String(value || '').trim());
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

/**
 * Employer organisation registration validation. Mirrors DB checks;
 * the database remains the authority.
 * @param {{ name?: string; websiteUrl?: string; contactEmail?: string; country?: string; description?: string; logoUrl?: string }} input
 */
export function validateOrganisationForm(input = {}) {
  /** @type {Record<string, string>} */
  const errors = {};
  const name = String(input.name || '').trim();
  if (name.length < 2 || name.length > 160) errors.name = 'Enter the organisation name (2–160 characters).';
  if (!isValidUrl(input.websiteUrl)) errors.websiteUrl = 'Enter the official website as a valid http(s) URL.';
  if (input.logoUrl && !isHttpsUrl(input.logoUrl)) errors.logoUrl = 'Logo must be an https URL.';
  if (!isValidEmail(input.contactEmail)) errors.contactEmail = 'Enter a valid contact email.';
  if (String(input.country || '').trim().length > 120) errors.country = 'Country is too long.';
  if (String(input.description || '').length > 4000) errors.description = 'Description must be 4,000 characters or fewer.';
  return { valid: Object.keys(errors).length === 0, errors };
}

/**
 * Employer/admin opportunity form validation. `requireApplyUrl` is true
 * for submit/publish (database requires https there too), false for drafts.
 * @param {{ title?: string; opportunityType?: string; workMode?: string; location?: string; summary?: string; aboutRole?: string; applyUrl?: string; compensation?: string | null; duration?: string | null; applicationDeadline?: string | null; requiredSkillSlugs?: string[] }} input
 * @param {{ requireApplyUrl?: boolean }} [opts]
 */
export function validateOpportunityForm(input = {}, { requireApplyUrl = false } = {}) {
  /** @type {Record<string, string>} */
  const errors = {};
  const title = String(input.title || '').trim();
  if (title.length < 3 || title.length > 200) errors.title = 'Enter a role title (3–200 characters).';
  if (!OPPORTUNITY_TYPE_VALUES.includes(String(input.opportunityType || ''))) {
    errors.opportunityType = 'Choose a valid opportunity type.';
  }
  if (!WORK_MODE_VALUES.includes(String(input.workMode || ''))) {
    errors.workMode = 'Choose Remote, Hybrid or On-site.';
  }
  if (String(input.location || '').length > 200) errors.location = 'Location is too long.';
  const summary = String(input.summary || '').trim();
  if (!summary || summary.length > 2000) errors.summary = 'Enter a summary (up to 2,000 characters).';
  if (String(input.aboutRole || '').length > 10000) errors.aboutRole = 'Role details must be 10,000 characters or fewer.';
  const applyUrl = String(input.applyUrl || '').trim();
  if (requireApplyUrl && !isHttpsUrl(applyUrl)) {
    errors.applyUrl = 'A valid https application URL is required to submit or publish.';
  } else if (applyUrl && !isValidUrl(applyUrl)) {
    errors.applyUrl = 'Application URL must be a valid http(s) URL.';
  }
  if (String(input.compensation || '').length > 200) errors.compensation = 'Compensation is too long.';
  if (String(input.duration || '').length > 200) errors.duration = 'Duration is too long.';
  if (input.applicationDeadline && Number.isNaN(Date.parse(String(input.applicationDeadline)))) {
    errors.applicationDeadline = 'Enter a valid deadline date.';
  }
  const slugs = input.requiredSkillSlugs || [];
  if (!Array.isArray(slugs) || slugs.length > 20
      || slugs.some((s) => !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(s)))) {
    errors.requiredSkillSlugs = 'Required skills must be selected from the Kord catalogue.';
  }
  return { valid: Object.keys(errors).length === 0, errors };
}
