/**
 * Type definitions: kord.d.ts.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
import type { SupabaseClient } from '@supabase/supabase-js';

export type UserRole = 'learner' | 'admin';
export type AccountStatus = 'active' | 'suspended';
export type PublicationStatus = 'draft' | 'published' | 'archived';
export type SkillLevel = 'declared' | 'practising' | 'demonstrated' | 'verified';
export type CourseCompletionState =
  | 'not_started'
  | 'in_progress'
  | 'awaiting_practical_assessment'
  | 'completed'
  | 'completed_verified';
export type SubmissionStatus = 'pending' | 'approved' | 'needs_revision';
export type LessonAssignmentStatus = 'draft' | 'submitted' | 'needs_revision' | 'approved';
export type AssessmentReviewStatus = 'auto_graded' | 'pending_review' | 'reviewed';

export type ThemeMode = 'light' | 'dark';

export interface KordUser {
  id: string;
  email: string;
  firstName: string;
  lastName?: string;
  fullName: string;
  role: UserRole;
  accountStatus: AccountStatus;
  themePreference?: ThemeMode | null;
  createdAt?: string;
}

export interface AuthSession {
  user: KordUser;
}

/**
 * Result of verifying the current session. 'error' means the check
 * itself failed (network, token-refresh race, profile query) and the
 * sign-in state is unknown — it must never be treated as a sign-out.
 */
export interface SessionResolution {
  status: 'authenticated' | 'signed_out' | 'error';
  session: AuthSession | null;
  error: Error | null;
}

export interface AuthChangePayload {
  event: string;
  rawEvent?: string;
  session: AuthSession | null;
  crossTab?: boolean;
}

export interface RecoveryState {
  status: 'ready' | 'invalid_link' | 'missing_session';
  session: AuthSession | null;
  error: string | null;
}

export interface OAuthCallbackState {
  status: 'authenticated' | 'error' | 'missing_callback';
  session: AuthSession | null;
  error: string | null;
  kind?: 'oauth' | 'confirmation';
}

export interface SupabaseAuthErrorLike {
  message: string;
  status?: number;
  code?: string;
}

export interface SupabaseAuthUserLike {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
}

export interface SupabaseAuthSessionLike {
  user: SupabaseAuthUserLike;
  access_token?: string;
  refresh_token?: string;
}

export interface SupabaseAuthLike {
  getSession(): Promise<{ data: { session: SupabaseAuthSessionLike | null }; error: SupabaseAuthErrorLike | null }>;
  signInWithPassword(credentials: {
    email: string;
    password: string;
    options?: { captchaToken?: string };
  }): Promise<{
    data: { user: SupabaseAuthUserLike | null; session: SupabaseAuthSessionLike | null };
    error: SupabaseAuthErrorLike | null;
  }>;
  signUp(credentials: {
    email: string;
    password: string;
    options?: { data?: Record<string, unknown>; captchaToken?: string; emailRedirectTo?: string };
  }): Promise<{
    data: { user: SupabaseAuthUserLike | null; session: SupabaseAuthSessionLike | null };
    error: SupabaseAuthErrorLike | null;
  }>;
  resetPasswordForEmail?(
    email: string,
    options?: { redirectTo?: string; captchaToken?: string }
  ): Promise<{ data?: unknown; error: SupabaseAuthErrorLike | null }>;
  recoverPassword?(
    email: string,
    options?: { redirectTo?: string; captchaToken?: string }
  ): Promise<{ data?: unknown; error: SupabaseAuthErrorLike | null }>;
  resend?(params: { type: string; email: string; options?: { emailRedirectTo?: string; captchaToken?: string } }): Promise<{ data?: unknown; error: SupabaseAuthErrorLike | null }>;
  verifyOtp?(params: { token_hash: string; type: string }): Promise<{ data: { user: SupabaseAuthUserLike | null; session: SupabaseAuthSessionLike | null }; error: SupabaseAuthErrorLike | null }>;
  exchangeCodeForSession?(code: string, opts?: { flowId?: string }): Promise<{ data: { user?: SupabaseAuthUserLike | null; session: SupabaseAuthSessionLike | null }; error: SupabaseAuthErrorLike | null }>;
  mfa?: {
    enroll(params: { factorType: 'totp'; friendlyName?: string }): Promise<{
      data: {
        id: string;
        type: string;
        totp: { qr_code: string; secret: string; uri: string };
      } | null;
      error: SupabaseAuthErrorLike | null;
    }>;
    listFactors(): Promise<{
      data: {
        all: Array<Record<string, unknown>>;
        totp: Array<Record<string, unknown>>;
      } | null;
      error: SupabaseAuthErrorLike | null;
    }>;
    challenge(params: { factorId: string }): Promise<{
      data: { id: string } | null;
      error: SupabaseAuthErrorLike | null;
    }>;
    verify(params: { factorId: string; challengeId: string; code: string }): Promise<{
      data: unknown;
      error: SupabaseAuthErrorLike | null;
    }>;
    challengeAndVerify?(params: { factorId: string; code: string }): Promise<{
      data: unknown;
      error: SupabaseAuthErrorLike | null;
    }>;
    unenroll(params: { factorId: string }): Promise<{
      data: unknown;
      error: SupabaseAuthErrorLike | null;
    }>;
    getAuthenticatorAssuranceLevel?(): Promise<{
      data: { currentLevel: string | null; nextLevel: string | null } | null;
      error: SupabaseAuthErrorLike | null;
    }>;
  };
  signInWithOAuth?(options: {
    provider: 'google' | string;
    options?: {
      redirectTo?: string;
      queryParams?: Record<string, string>;
    };
  }): Promise<{ data: { url?: string | null; provider?: string } | null; error: SupabaseAuthErrorLike | null }>;
  exchangeCodeForSession?(
    authCode: string,
    options?: { flowId?: string }
  ): Promise<{
    data: { session: SupabaseAuthSessionLike | null; user?: SupabaseAuthUserLike | null };
    error: SupabaseAuthErrorLike | null;
  }>;
  verifyOtp?(params: {
    token_hash: string;
    type: string;
  }): Promise<{
    data: { session: SupabaseAuthSessionLike | null; user?: SupabaseAuthUserLike | null };
    error: SupabaseAuthErrorLike | null;
  }>;
  updateUser(attributes: { password?: string; data?: Record<string, unknown> }): Promise<{
    data: { user: SupabaseAuthUserLike | null };
    error: SupabaseAuthErrorLike | null;
  }>;
  signOut(options?: {
    scope?: 'global' | 'local' | 'others';
  }): Promise<{ error: SupabaseAuthErrorLike | null } | void>;
  onAuthStateChange(
    callback: (event: string, session: SupabaseAuthSessionLike | null) => void
  ): {
    data: {
      subscription: {
        unsubscribe: () => void;
      };
    };
  };
}

export interface SupabaseQueryResultLike<T = Record<string, unknown>> {
  data: T | null;
  error: SupabaseAuthErrorLike | null;
  count?: number | null;
}

export interface SupabaseFromBuilderLike {
  select(columns?: string, opts?: { count?: string; head?: boolean }): SupabaseFromBuilderLike;
  update(values: Record<string, unknown>): SupabaseFromBuilderLike;
  insert(values: Record<string, unknown> | Record<string, unknown>[]): SupabaseFromBuilderLike;
  upsert(values: Record<string, unknown> | Record<string, unknown>[]): SupabaseFromBuilderLike;
  delete(): SupabaseFromBuilderLike;
  eq(column: string, value: unknown): SupabaseFromBuilderLike;
  in(column: string, values: unknown[]): SupabaseFromBuilderLike;
  order(column: string, opts?: { ascending?: boolean }): SupabaseFromBuilderLike;
  limit(count: number): SupabaseFromBuilderLike;
  single<T = Record<string, unknown>>(): Promise<SupabaseQueryResultLike<T>>;
  maybeSingle<T = Record<string, unknown>>(): Promise<SupabaseQueryResultLike<T>>;
}

export interface SupabaseClientLike {
  auth: SupabaseAuthLike;
  from(table: string): SupabaseFromBuilderLike;
  rpc?(fn: string, params?: Record<string, unknown>): Promise<SupabaseQueryResultLike<unknown>>;
}

export type AppSupabaseClient = SupabaseClient | SupabaseClientLike;

export interface MfaFactor {
  id: string;
  factorType: string;
  friendlyName: string;
  status: string;
  createdAt?: string;
}

export interface MfaEnrollment {
  factorId: string;
  qrCode: string;
  secret: string;
  uri: string;
}

export interface AuthService {
  getCurrentSession: () => Promise<AuthSession | null>;
  getCurrentSessionResult?: () => Promise<SessionResolution>;
  signIn: (creds: {
    email: string;
    password: string;
    captchaToken?: string;
  }) => Promise<AuthSession | null>;
  signUp: (creds: {
    firstName: string;
    lastName: string;
    fullName?: string;
    email: string;
    password: string;
    captchaToken?: string;
  }) => Promise<any>;
  resendConfirmation: (email: string, opts?: { captchaToken?: string }) => Promise<{ sent: boolean; email: string; note: string }>;
  mfaListFactors?: () => Promise<MfaFactor[]>;
  mfaEnrollTotp?: (opts?: { friendlyName?: string }) => Promise<MfaEnrollment>;
  mfaChallenge?: (opts: { factorId: string }) => Promise<{ challengeId: string }>;
  mfaVerify?: (opts: {
    factorId: string;
    challengeId: string;
    code: string;
  }) => Promise<unknown>;
  mfaChallengeAndVerify?: (opts: { factorId: string; code: string }) => Promise<unknown>;
  mfaUnenroll?: (opts: { factorId: string }) => Promise<unknown>;
  mfaAssuranceLevel?: () => Promise<{
    currentLevel: string | null;
    nextLevel: string | null;
  }>;
  signInWithGoogle: () => Promise<{ provider: string; url: string; redirectTo: string }>;
  resolveOAuthCallback: () => Promise<OAuthCallbackState>;
  recoverPassword: (
    email: string,
    opts?: { captchaToken?: string }
  ) => Promise<{ sent: boolean; email: string; note: string }>;
  requestPasswordReset: (
    email: string,
    opts?: { captchaToken?: string }
  ) => Promise<{ sent: boolean; email: string; note: string }>;
  resolvePasswordRecoverySession: () => Promise<RecoveryState>;
  updatePassword: (newPassword: string) => Promise<AuthSession | null>;
  updateOwnProfile: (profile: {
    firstName?: string;
    fullName?: string;
    role?: string;
  }) => Promise<Omit<KordUser, 'accountStatus'> | null>;
  signOut: () => Promise<void>;
  saveThemePreference?: (theme: ThemeMode) => Promise<ThemeMode | null>;
  isPasswordRecoveryMode: () => boolean;
  subscribeAuthChanges: (listener: (payload: AuthChangePayload) => void) => () => void;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  position?: number;
}

export interface Skill {
  id: string;
  categoryId?: string | null;
  categoryName?: string;
  slug: string;
  title: string;
  category: string;
  level: string;
  summary: string;
  competencyExpectations?: string;
  prerequisites?: string[];
  supportedByCourseSlug?: string | null;
  publicationStatus?: PublicationStatus | string;
  isCatalogueActive?: boolean;
  retiredAt?: string | null;
  roadmapStatus?: string;
  estHours?: number;
  outcomes?: string[];
  courseCount?: number;
  draftCourseCount?: number;
  archivedCourseCount?: number;
  totalCourseCount?: number;
  courses?: Course[];
  skillCheckQuizId?: string | null;
  challengeId?: string | null;
  assessments?: Quiz[];
  challenges?: Challenge[];
}

export interface UserSkill {
  id?: string;
  userId: string;
  skillId: string;
  level: SkillLevel;
  updatedAt?: string;
}

export interface FurtherReadingItem {
  title: string;
  source?: string;
  url: string;
  resourceType?: string;
}

export interface VideoEntry {
  id?: string;
  provider?: string;
  videoId?: string;
  title?: string;
  url?: string;
  originalUrl?: string;
  embedUrl?: string;
  description?: string;
  duration?: string;
  transcript?: string;
  viewingInstructions?: string;
  embedRestricted?: boolean;
}

export interface LessonBlock {
  id?: string;
  type: string;
  level?: number;
  text?: string;
  title?: string;
  items?: string[];
  term?: string;
  meaning?: string;
  body?: string;
  scenario?: string;
  takeaway?: string;
  headers?: string[];
  rows?: string[][];
  variant?: string;
  instructions?: string;
  expectedOutcome?: string;
  language?: string;
  code?: string;
  url?: string;
  alt?: string;
  caption?: string;
  provider?: string;
  videoId?: string;
  description?: string;
  duration?: string;
  transcript?: string;
  viewingInstructions?: string;
  embedRestricted?: boolean;
  formatLabel?: string;
  prompt?: string;
  options?: string[];
  correctIndex?: number;
  explanation?: string;
}

export interface Lesson {
  id: string;
  phaseId?: string;
  position: number;
  title: string;
  introduction?: string;
  objectives?: string[];
  estMinutes?: number;
  blocks?: LessonBlock[];
  videos?: VideoEntry[];
  summary?: string;
  takeaways?: string[];
  furtherReading?: FurtherReadingItem[];
  isRequired?: boolean;
  completionCriteria?: string;
  publicationStatus?: PublicationStatus | string;
  assignments?: LessonAssignment[];
}

export interface PhaseActivity {
  id: string;
  phaseId: string;
  lessonId?: string | null;
  position: number;
  title: string;
  description?: string;
  estMinutes?: number;
  instructions?: string;
  expectedOutput?: string;
  isRequired?: boolean;
  resources?: FurtherReadingItem[];
}

export interface Phase {
  id: string;
  courseId?: string;
  position: number;
  title: string;
  summary?: string;
  objectives?: string[];
  difficulty?: string;
  estHours?: number;
  publicationStatus?: PublicationStatus | string;
  activities?: PhaseActivity[];
  lessons?: Lesson[];
  /** SEC-03 counts-only totals for this phase (no gated rows/titles). */
  contentCounts?: PhaseContentCounts | null;
}

/** SEC-03: aggregate counts from course_content_counts; null = not provided. */
export interface PhaseContentCounts {
  phaseId?: string;
  phases?: number | null;
  lessons?: number | null;
  assignments?: number | null;
  quizzes?: number | null;
  challenges?: number | null;
  activities?: number | null;
}

export interface CourseContentCounts extends PhaseContentCounts {
  perPhase?: Record<string, PhaseContentCounts>;
}

export interface CompletionRules {
  requireAllRequiredLessons?: boolean;
  requireAllActivities?: boolean;
  requireAllAssessments?: boolean;
  requireChallengeSubmission?: boolean;
  requireChallengeApproval?: boolean;
}

export interface Course {
  id: string;
  skillId: string;
  associatedSkillIds?: string[];
  categoryId?: string | null;
  categoryName?: string;
  skill?: Skill | null;
  slug: string;
  title: string;
  description: string;
  targetAudience?: string;
  outcomes?: string[];
  difficulty?: string;
  estimatedDurationWeeks?: number;
  estimatedDuration?: string;
  recommendedWeeklyHours?: number;
  recommendedSchedule?: string;
  prerequisites?: string[];
  thumbnailUrl?: string;
  authorName?: string;
  completionRules?: CompletionRules;
  publicationStatus?: PublicationStatus | string;
  version?: number;
  position?: number;
  createdAt?: string;
  updatedAt?: string;
  phases?: Phase[];
  assessments?: Quiz[];
  challenges?: Challenge[];
  associatedSkills?: Skill[];
  versions?: CourseVersion[];
  /** SEC-03 counts-only totals; denominators when gated rows are absent. */
  contentCounts?: CourseContentCounts | null;
}

export interface CourseVersion {
  id: string;
  courseId: string;
  versionNumber: number;
  snapshotType?: 'manual' | 'pre_import' | 'pre_restore' | string;
  snapshot?: Record<string, unknown>;
  snapshotData?: CourseCurriculumSnapshot | null;
  sourceImportId?: string | null;
  publishedAt?: string;
  publishedBy?: string | null;
  notes?: string;
  changeNotes?: string;
  createdAt?: string;
}

export interface CourseCurriculumSnapshot {
  schemaVersion: string;
  capturedAt: string;
  course: {
    id: string;
    slug: string;
    title: string;
    description: string;
    targetAudience?: string;
    outcomes?: string[];
    difficulty?: string;
    estimatedDurationWeeks?: number;
    recommendedWeeklyHours?: number;
    recommendedSchedule?: string;
    prerequisites?: string[];
    thumbnailUrl?: string;
    authorName?: string;
    completionRules?: CompletionRules;
    publicationStatus: PublicationStatus | string;
    version?: number;
  };
  phases: Array<{
    id: string;
    position: number;
    title: string;
    summary?: string;
    objectives?: string[];
    difficulty?: string;
    estHours?: number;
    publicationStatus: PublicationStatus | string;
    lessons: Lesson[];
  }>;
}

export interface ContentPackageLessonInput {
  id?: string | null;
  isNew?: boolean;
  action?: 'create' | 'update' | string;
  phaseId?: string;
  position?: number;
  title: string;
  introduction?: string;
  objectives?: string[];
  estMinutes?: number;
  blocks?: LessonBlock[];
  videos?: VideoEntry[];
  summary?: string;
  takeaways?: string[];
  furtherReading?: FurtherReadingItem[];
  isRequired?: boolean;
  completionCriteria?: string;
  publicationStatus?: PublicationStatus | string;
}

export interface ContentPackagePhaseInput {
  id?: string;
  position?: number;
  title?: string;
  lessons: ContentPackageLessonInput[];
}

export interface ContentPackage {
  schemaVersion: string;
  packageType: string;
  exportedAt?: string;
  course: {
    id?: string;
    slug?: string;
    title?: string;
    difficulty?: string;
    version?: number;
  };
  phases: ContentPackagePhaseInput[];
  lessons?: ContentPackageLessonInput[];
}

export interface DryRunValidationIssue {
  field: string;
  message: string;
}

export interface DryRunLessonDiff {
  field: string;
  before: unknown;
  after: unknown;
}

export interface DryRunLessonResult {
  index: number;
  classification: 'new' | 'updated' | 'unchanged' | 'rejected';
  lessonId: string | null;
  phaseId: string | null;
  phaseTitle: string;
  title: string;
  position: number | null;
  existingStatus: PublicationStatus | string | null;
  effectiveStatus: PublicationStatus | string;
  normalizedLesson: Lesson | null;
  errors: DryRunValidationIssue[];
  warnings: string[];
  changes: DryRunLessonDiff[];
  beforeLesson: Lesson | null;
}

export interface DryRunImportPlan {
  valid: boolean;
  canCommit: boolean;
  schemaVersion: string;
  packageType: string;
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  totalProcessed: number;
  counts: {
    new: number;
    updated: number;
    unchanged: number;
    rejected: number;
  };
  packageErrors: DryRunValidationIssue[];
  lessons: DryRunLessonResult[];
  warnings: string[];
}

export interface ImportErrorReport {
  generatedAt: string;
  schemaVersion: string;
  courseId: string;
  courseTitle: string;
  packageErrors: DryRunValidationIssue[];
  rejectedLessons: Array<{
    index: number;
    lessonId: string | null;
    phaseId: string | null;
    title: string;
    errors: DryRunValidationIssue[];
  }>;
}

export interface ContentImportRecord {
  id: string;
  courseId: string;
  actorId: string | null;
  actorEmail?: string | null;
  operationType: 'import' | 'restore' | string;
  packageVersion: string;
  status: 'committed' | 'rejected' | 'failed' | 'restored' | string;
  processedCount: number;
  createdCount: number;
  updatedCount: number;
  unchangedCount: number;
  rejectedCount: number;
  snapshotVersionId: string | null;
  idempotencyKey?: string | null;
  changeNotes: string;
  errorSummary?: string | null;
  details?: Record<string, unknown>;
  createdAt: string;
}

export interface BulkImportCommitResult {
  importId: string;
  snapshotVersionId: string | null;
  snapshotVersionNumber: number | null;
  processedCount: number;
  createdCount: number;
  updatedCount: number;
  unchangedCount: number;
  rejectedCount: number;
  idempotentReplay: boolean;
}

export interface RestoreSnapshotResult {
  restoreImportId: string;
  restoredFromVersionId: string;
  restoredVersionNumber: number;
  safetySnapshotVersionId: string | null;
  safetySnapshotVersionNumber: number | null;
  restoredLessonsCount: number;
  archivedExtraLessonsCount: number;
  deletedExtraLessonsCount: number;
}

export interface QuizQuestion {
  id: string;
  quizId?: string;
  position?: number;
  questionType?: string;
  difficulty?: string;
  marks?: number;
  prompt: string;
  contextText?: string;
  options?: string[];
  optionOrder?: number[];
  publicationStatus?: PublicationStatus | string;
  requiresManualReview?: boolean;
}

export interface QuizAnswerKey {
  correctIndex?: number | null;
  correctIndices?: number[] | null;
  acceptedAnswers?: string[] | null;
  correctOrder?: number[] | null;
  explanation?: string;
}

export interface Quiz {
  id: string;
  skillId: string;
  courseId?: string | null;
  phaseId?: string | null;
  lessonId?: string | null;
  quizType?: string;
  title: string;
  description?: string;
  passPercent?: number | null;
  timeLimitMinutes?: number | null;
  questionCount?: number | null;
  secondsPerQuestion?: number | null;
  publicationStatus?: PublicationStatus | string;
  maxAttempts?: number | null;
  shuffleQuestions?: boolean;
  requiresManualReview?: boolean;
  questions?: QuizQuestion[];
}

export interface QuizAttemptResultItem {
  questionId: string;
  questionType: string;
  marks: number;
  earnedMarks: number;
  submittedAnswer: unknown;
  selectedIndex?: number | null;
  isCorrect: boolean;
  isUnanswered?: boolean;
  pendingReview: boolean;
  correctIndex: number | null;
  answerConfig: {
    correctIndices?: number[] | null;
    acceptedAnswers?: string[] | null;
    correctOrder?: number[] | null;
  } | null;
  explanation: string | null;
}

export interface QuizAttempt {
  id: string;
  userId: string;
  quizId: string;
  courseId?: string | null;
  attemptNumber?: number;
  score: number;
  total: number;
  percentage: number;
  passed: boolean | null;
  correctCount?: number;
  incorrectCount?: number;
  unansweredCount?: number;
  submissionMode?: 'manual' | 'auto_timeout' | string;
  startedAt?: string | null;
  submittedAt?: string | null;
  reviewStatus: AssessmentReviewStatus | string;
  hasManualItems?: boolean;
  results?: QuizAttemptResultItem[];
  answers?: Record<string, unknown>;
  manualScores?: Record<string, number>;
  manualFeedback?: string;
  feedback?: string;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  idempotencyKey?: string;
  createdAt: string;
}

export interface QuizSession {
  id?: string;
  sessionId?: string;
  userId?: string;
  quizId: string;
  attemptNumber?: number;
  questionCount?: number;
  durationSeconds?: number;
  startedAt: string;
  expiresAt?: string | null;
  expired?: boolean;
  status?: string;
  questionOrder?: string[];
  optionOrders?: Record<string, number[]>;
  draftAnswers?: Record<string, unknown>;
  questions?: QuizQuestion[];
  completedAttemptId?: string | null;
  createdAt?: string;
}

export interface RubricCriterion {
  id: string;
  label: string;
  description?: string;
  maxPoints: number;
  weightPercent?: number;
  weight?: number;
}

export interface Challenge {
  id: string;
  skillId: string;
  courseId?: string | null;
  phaseId?: string | null;
  title: string;
  brief: string;
  instructions?: string;
  expectedDeliverables?: string[];
  allowedEvidenceTypes?: string[];
  allowedMimeTypes?: string[];
  maxFileSizeMb?: number;
  isRequired?: boolean;
  submissionFormat?: string;
  deliverableHint?: string;
  maxScore: number;
  passingScore: number;
  publicationStatus?: PublicationStatus | string;
  rubric?: RubricCriterion[];
}

export interface Submission {
  id: string;
  userId: string;
  challengeId: string;
  skillId?: string;
  courseId?: string | null;
  evidenceUrl?: string | null;
  repoUrl?: string | null;
  fileName?: string | null;
  fileMimeType?: string | null;
  fileSizeBytes?: number | null;
  filePath?: string | null;
  fileUrl?: string | null;
  submissionText?: string;
  explanation?: string;
  status: SubmissionStatus | string;
  totalScore?: number | null;
  rubricTotal?: number | null;
  rubricMax?: number;
  rubricScores?: Record<string, number> | null;
  feedback?: string;
  reviewerFeedback?: string;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  idempotencyKey?: string;
  createdAt: string;
  updatedAt?: string;
  userName?: string;
  userEmail?: string;
  challengeTitle?: string;
  skillTitle?: string;
}

export interface LessonAssignment {
  id: string;
  lessonId: string;
  position: number;
  title: string;
  instructions: string;
  expectedDeliverables: string[];
  learnerGuidance: string;
  required: boolean;
  publicationStatus: PublicationStatus | string;
  allowText: boolean;
  allowFiles: boolean;
  allowLinks: boolean;
  requireExplanation: boolean;
  allowedMimeTypes: string[];
  allowedExtensions: string[];
  maxFileSizeBytes: number;
  maxAttachments: number;
  minTextLength: number;
  maxTextLength: number;
  maxScore: number;
  rubric: RubricCriterion[];
  dueAt?: string | null;
  versionNumber: number;
  createdBy?: string | null;
  updatedBy?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface LessonAssignmentSnapshot {
  assignmentId?: string;
  versionNumber?: number;
  title?: string;
  instructions?: string;
  expectedDeliverables?: string[];
  learnerGuidance?: string;
  required?: boolean;
  allowText?: boolean;
  allowFiles?: boolean;
  allowLinks?: boolean;
  requireExplanation?: boolean;
  maxScore?: number;
  rubric?: RubricCriterion[];
  dueAt?: string | null;
}

export interface LessonAssignmentSubmissionFile {
  id: string;
  submissionId: string;
  assignmentId?: string;
  userId?: string;
  storageBucket: string;
  storagePath: string;
  originalFilename: string;
  safeFilename: string;
  detectedMimeType: string;
  fileSizeBytes: number;
  checksum?: string;
  uploadedAt: string;
}

export interface LessonAssignmentSubmission {
  id: string;
  assignmentId: string;
  userId: string;
  courseId: string;
  lessonId: string;
  versionNumber: number;
  status: LessonAssignmentStatus | string;
  responseText: string;
  externalLinks: string[];
  explanation: string;
  assignmentSnapshot: LessonAssignmentSnapshot;
  rubricScores: Record<string, number>;
  scoreTotal: number | null;
  scoreMax: number | null;
  feedback: string;
  reviewedBy?: string | null;
  reviewerName?: string | null;
  reviewedAt?: string | null;
  decisionAt?: string | null;
  submittedAt?: string | null;
  idempotencyKey?: string | null;
  createdAt?: string;
  updatedAt?: string;
  files?: LessonAssignmentSubmissionFile[];
}

export interface LessonAccessResult {
  allowed: boolean;
  reason: string;
  courseId: string | null;
  blockingLessonId: string | null;
  blockingLessonTitle: string | null;
  blockingPhaseId: string | null;
  blockingAssignmentIds: string[];
  unapprovedCurrentAssignmentIds: string[];
}

export interface LessonAssignmentAdminItem extends LessonAssignmentSubmission {
  assignmentTitle: string;
  assignmentRequired: boolean;
  learnerName: string;
  learnerEmail: string;
  courseTitle: string;
  courseSlug: string;
  phaseId: string;
  phaseTitle: string;
  phasePosition: number;
  lessonTitle: string;
  lessonPosition: number;
}

export interface LessonAssignmentDetailResult {
  submission: LessonAssignmentAdminItem;
  versions: LessonAssignmentSubmission[];
}

export interface RequiredSkillRef {
  slug: string;
  neededLevel: SkillLevel | string;
}

export interface OpportunityMatchSkill {
  slug: string;
  title: string;
  level?: string | null;
  label?: string;
  neededLevel?: string;
  neededLabel?: string;
}

export type OpportunityStatus =
  | 'draft' | 'pending_review' | 'published' | 'rejected' | 'closed' | 'suspended';
export type VerificationStatus = 'pending' | 'verified' | 'rejected' | 'suspended';
export type MemberRole = 'owner' | 'recruiter' | 'editor';

export interface Organisation {
  id: string;
  name: string;
  slug: string;
  description?: string;
  websiteUrl?: string;
  logoUrl?: string | null;
  contactEmail?: string;
  country?: string;
  verificationStatus: VerificationStatus | string;
  verificationFeedback?: string | null;
  verificationNotes?: string | null;
  verifiedAt?: string | null;
  firstListingApprovedAt?: string | null;
  directPublishingUnlocked?: boolean;
  memberRole?: MemberRole | string;
  membershipStatus?: string;
  opportunityCount?: number;
  pendingReviewCount?: number;
  memberCount?: number;
  createdAt?: string;
  updatedAt?: string;
  ownerName?: string | null;
  members?: Array<{ name?: string | null; memberRole?: string; membershipStatus?: string; joinedAt?: string }>;
  listings?: Array<{ id: string; title: string; status?: string; createdAt?: string; publishedAt?: string | null }>;
}

export interface OrganisationMember {
  id: string;
  organisationId: string;
  userId: string;
  memberRole: MemberRole | string;
  membershipStatus: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Opportunity {
  id: string;
  title: string;
  organization: string;
  opportunityType: string;
  workMode: string;
  location: string;
  summary: string;
  aboutRole?: string;
  responsibilities?: string[];
  requirements?: string[];
  requiredSkills?: RequiredSkillRef[];
  requiredSkillSlugs?: string[];
  otherInfo?: {
    compensation?: string;
    duration?: string;
    schedule?: string;
    deadline?: string;
  };
  orgTips?: {
    aboutOrg?: string;
    howToApply?: string;
    tips?: string[];
  };
  applyUrl?: string;
  isSample?: boolean;
  status?: OpportunityStatus | string;
  organisationId?: string | null;
  organisationSlug?: string | null;
  organisationLogoUrl?: string | null;
  organisationWebsiteUrl?: string | null;
  organisationCountry?: string | null;
  organisationName?: string | null;
  organisationVerificationStatus?: string | null;
  directPublishingUnlocked?: boolean;
  compensation?: string | null;
  duration?: string | null;
  applicationDeadline?: string | null;
  expiresAt?: string | null;
  publishedAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  reviewNotes?: string | null;
  internalReviewNotes?: string | null;
  reviewedAt?: string | null;
  focusSkill?: OpportunityMatchSkill & { skillScore?: number } | null;
  projectedMatchPercent?: number;
  projectedTargetLabel?: string;
  breakdown?: Array<Record<string, unknown>>;
  publicationStatus?: PublicationStatus | string;
  matchPercent?: number;
  matchTier?: string;
  matchedSkills?: OpportunityMatchSkill[];
  missingSkills?: OpportunityMatchSkill[];
  isSaved?: boolean;
}

export interface CourseEnrollment {
  id: string;
  userId: string;
  courseId: string;
  skillId?: string;
  status: string;
  completionState?: CourseCompletionState | string;
  enrolledAt: string;
  completedAt?: string | null;
  updatedAt?: string;
}

export interface LessonProgressEntry {
  id?: string;
  userId: string;
  courseId: string;
  phaseId?: string;
  lessonId?: string;
  activityId?: string;
  notes?: string;
  completed: boolean;
  minutesSpent?: number | null;
  completedAt?: string | null;
  updatedAt?: string;
}

export interface ActivityProgressEntry {
  id?: string;
  userId: string;
  courseId: string;
  phaseId?: string;
  activityId: string;
  notes?: string;
  completed: boolean;
  minutesSpent?: number | null;
  completedAt?: string | null;
  updatedAt?: string;
}

export interface PhaseProgressSummary {
  phaseId: string | null;
  totalLessons: number;
  requiredLessonsCount: number;
  completedLessonsCount: number;
  totalActivities: number;
  requiredActivitiesCount: number;
  completedActivitiesCount: number;
  assessmentsCount: number;
  passedAssessmentsCount: number;
  challengesCount: number;
  approvedChallengesCount: number;
  requiredLessonAssignmentsCount?: number;
  approvedLessonAssignmentsCount?: number;
  totalLessonsMinutes: number;
  completedLessonsMinutes: number;
  progressPercent: number;
  isCompleted: boolean;
  status: 'completed' | 'in_progress' | 'not_started';
}

export interface CourseProgressSummary {
  totalLessons: number;
  requiredLessonsCount: number;
  completedLessonsCount: number;
  totalActivities: number;
  requiredActivitiesCount: number;
  completedActivitiesCount: number;
  totalPhasesCount: number;
  completedPhasesCount: number;
  phaseProgressById: Record<string, PhaseProgressSummary>;
  assessmentsCount: number;
  passedAssessmentsCount: number;
  requiredLessonAssignmentsCount?: number;
  approvedLessonAssignmentsCount?: number;
  challengesCount: number;
  submittedChallengesCount: number;
  approvedChallengesCount: number;
  progressPercent: number;
  percent?: number;
  actualMinutesSpent: number;
  estimatedTotalMinutes: number;
  remainingMinutes: number;
  projectedCompletionAt: string;
  lessonsOk: boolean;
  activitiesOk: boolean;
  assessmentsOk: boolean;
  assignmentsOk?: boolean;
  challengesOk: boolean;
  practicalApproved: boolean;
  completionState: CourseCompletionState;
  isCompleted: boolean;
}

export interface AdminAuditLogEntry {
  id: string;
  actorId: string | null;
  actorRole: string | null;
  actorEmail?: string | null;
  action: string;
  targetTable: string;
  targetId: string;
  beforeData: unknown;
  afterData: unknown;
  createdAt: string;
}

export interface DashboardWeeklyMinute {
  key: string;
  label: string;
  minutes: number;
}

export interface DashboardHourlyBucket {
  label: string;
  start: number;
  end: number;
  minutes: number;
}

export interface DashboardEnrolledCourse {
  id: string;
  slug: string;
  title: string;
  skillTitle: string;
  skillSlug: string;
  difficulty?: string;
  estimatedDurationWeeks?: number;
  status: string;
  completionState: string;
  progress: CourseProgressSummary;
}

export interface DashboardArchivedCourse {
  id: string;
  slug: string;
  title: string;
  skillTitle: string;
  skillSlug: string;
  difficulty?: string;
  estimatedDurationWeeks?: number;
  status: string;
  completionState: string;
  practicalApproved?: boolean;
  completedAt?: string | null;
  updatedAt?: string;
  publicationStatus?: PublicationStatus | string;
}

export interface DashboardArchivedSkill {
  skillId: string;
  slug: string;
  title: string;
  category: string;
  level: string;
  updatedAt?: string;
  publicationStatus?: PublicationStatus | string;
}

export interface DashboardData {
  learning: {
    activeCourses: number;
    pausedCourses: number;
    completedCourses: number;
    activeRoadmaps: number;
    pausedRoadmaps: number;
    completedLessons: number;
    completedActivities: number;
    minutesLearned: number;
  };
  understanding: {
    passedQuizzes: number;
    totalAttempts: number;
    averageScore: number;
  };
  demonstrating: {
    approvedSubmissions: number;
    pendingSubmissions: number;
    needsRevisionSubmissions: number;
    totalSubmissions: number;
  };
  enrolledCourses: DashboardEnrolledCourse[];
  archivedCourses: DashboardArchivedCourse[];
  skillLevels: Array<{
    skillId: string;
    slug: string;
    title: string;
    category: string;
    level: string;
    updatedAt?: string;
  }>;
  archivedSkillLevels: DashboardArchivedSkill[];
  weeklyMinutes: DashboardWeeklyMinute[];
  hourlyDistribution: DashboardHourlyBucket[];
  recommendations: Opportunity[];
}

export interface PageView {
  html: string;
  bind?: (root: HTMLElement) => void;
}

export interface RouteContext {
  params: Record<string, string>;
  session: AuthSession | null;
  auth: AuthService;
  recoveryState: RecoveryState | null;
  oauthCallbackState: OAuthCallbackState | null;
  signOut: (opts?: { redirectTo?: string; toastMessage?: string }) => Promise<void>;
  currentPath: string;
  navigate: (path: string) => Promise<void>;
  rerender: (opts?: { silent?: boolean; animateRoute?: boolean }) => Promise<void>;
  supabaseClient?: AppSupabaseClient | null;
}

export interface RouteDefinition {
  pattern: string;
  access: 'public' | 'auth_page' | 'recovery' | 'oauth_callback' | 'learner' | 'admin' | 'employer';
  render: (ctx: RouteContext) => Promise<PageView> | PageView;
}

export interface CourseBuilderHelpers {
  buildLesson: (lesson: Partial<Lesson> & { id: string; position: number; title: string }) => Lesson;
  buildActivity: (
    activity: Partial<PhaseActivity> & { id: string; phaseId: string; title: string }
  ) => PhaseActivity;
  addAssessment: (
    assessment: Omit<Partial<Quiz>, 'questions'> & {
      id: string;
      skillId: string;
      courseId: string;
      title: string;
      questions?: Array<
        Partial<QuizQuestion> &
          Partial<QuizAnswerKey> & {
            prompt: string;
            contextText?: string;
          }
      >;
    }
  ) => void;
}

export type CourseBuilderFn = (helpers: CourseBuilderHelpers) => {
  course: Course;
  challenge: Challenge;
};

export interface DomainLessonItem {
  t: string;
  intro: string;
  o: string[];
  h: string;
  exp: string;
  def: [string, string];
  ex: [string, string, string?];
  steps: string[];
  cs: [string, string, string?];
  tip: [string, string];
  chk: [string, string[], number, string];
  sum: string;
  tk: string[];
  min?: number;
}

export type DomainLessonHelper = (
  t: string,
  intro: string,
  h: string,
  exp: string,
  def: [string, string],
  ex: [string, string, string?],
  steps: string[],
  cs: [string, string, string?],
  tip: [string, string],
  chk: [string, string[], number, string],
  sum: string,
  tk: string[],
  o?: string[]
) => DomainLessonItem;

export type DomainQuestionTuple = [
  string,
  string[],
  number,
  string,
  string?
];

export interface DomainCourseModule {
  t: string;
  s: string;
  o: string[];
  h?: number;
  act: [string, string, string, string];
  l: DomainLessonItem[];
}

export interface DomainCourseConfig {
  code: string;
  skillId: string;
  associatedSkillIds?: string[];
  categoryId?: string | null;
  slug: string;
  slugTitle?: string;
  title: string;
  description: string;
  targetAudience: string;
  outcomes: string[];
  difficulty?: string;
  weeks?: number;
  weeklyHours?: number;
  schedule?: string;
  prerequisites?: string[];
  author?: string;
  resources: FurtherReadingItem[];
  modules: DomainCourseModule[];
  mq: DomainQuestionTuple[];
  fq: DomainQuestionTuple[];
  ch: {
    title: string;
    brief: string;
    instructions: string;
    deliverables: string[] | string;
    evidenceTypes?: string[];
    mimeTypes?: string[];
    format?: string;
    hint?: string;
    rubric: Array<[string, string, number, number]>;
  };
}

export interface CoursePackageSpec {
  code: string;
  skillId: string;
  associatedSkillIds?: string[];
  categoryId?: string | null;
  slug: string;
  title: string;
  description: string;
  targetAudience: string;
  outcomes: string[];
  difficulty?: string;
  estimatedDurationWeeks?: number;
  recommendedWeeklyHours?: number;
  recommendedSchedule?: string;
  prerequisites?: string[];
  thumbnailUrl?: string;
  authorName?: string;
  createdAt?: string;
  resources?: FurtherReadingItem[];
  modules: Array<{
    title: string;
    summary: string;
    objectives: string[];
    difficulty?: string;
    estHours?: number;
    lessons: Array<{
      title: string;
      introduction: string;
      objectives: string[];
      estMinutes?: number;
      blocks?: LessonBlock[];
      conceptHeading?: string;
      conceptExplanation?: string;
      definition?: { term: string; meaning: string };
      example?: { title: string; body: string };
      stepsTitle?: string;
      steps?: string[];
      caseStudy?: { title: string; scenario: string; takeaway: string };
      callout?: { variant?: string; title: string; text: string };
      inlineCheck?: { prompt: string; options: string[]; correctIndex?: number; explanation: string };
      summary: string;
      takeaways: string[];
      furtherReading?: FurtherReadingItem[];
      completionCriteria?: string;
    }>;
    activity: {
      title: string;
      description: string;
      instructions: string;
      expectedOutput: string;
      estMinutes?: number;
    };
  }>;
  moduleQuiz?: {
    title: string;
    description: string;
    passPercent?: number;
    timeLimitMinutes?: number;
    maxAttempts?: number;
    questions: Array<Partial<QuizQuestion> & Partial<QuizAnswerKey> & { prompt: string }>;
  };
  finalExam?: {
    title: string;
    description: string;
    passPercent?: number;
    timeLimitMinutes?: number;
    maxAttempts?: number;
    questions: Array<Partial<QuizQuestion> & Partial<QuizAnswerKey> & { prompt: string }>;
  };
  challenge: {
    title: string;
    brief: string;
    instructions: string;
    expectedDeliverables: string[];
    allowedEvidenceTypes?: string[];
    allowedMimeTypes?: string[];
    maxFileSizeMb?: number;
    submissionFormat?: string;
    deliverableHint?: string;
    passingScore?: number;
    rubric: RubricCriterion[];
  };
}
