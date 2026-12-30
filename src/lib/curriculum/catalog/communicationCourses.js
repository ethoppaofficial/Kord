/**
 * Legacy curriculum seed data (test-only; not the live catalogue): communicationCourses.js. Exports: COMMUNICATION_COURSE_BUILDERS.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
import { COMM_A_BUILDERS } from './commA.js';
import { COMM_B_BUILDERS } from './commB.js';
import { COMM_C_BUILDERS } from './commC.js';
import { COMM_D_BUILDERS } from './commD.js';

// 13 new courses completing all 14 Communication & Interpersonal skills (paired with flagship Public Speaking)
export const COMMUNICATION_COURSE_BUILDERS = [
  ...COMM_A_BUILDERS,
  ...COMM_B_BUILDERS,
  ...COMM_C_BUILDERS,
  ...COMM_D_BUILDERS,
];
