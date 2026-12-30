/**
 * Legacy curriculum seed data (test-only; not the live catalogue): writingCourses.js. Exports: WRITING_COURSE_BUILDERS.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
import { WRITING_A_BUILDERS } from './writingA.js';
import { WRITING_B_BUILDERS } from './writingB.js';
import { WRITING_C_BUILDERS } from './writingC.js';
import { WRITING_D_BUILDERS } from './writingD.js';
import { WRITING_E_BUILDERS } from './writingE.js';

export const WRITING_COURSE_BUILDERS = [
  ...WRITING_A_BUILDERS,
  ...WRITING_B_BUILDERS,
  ...WRITING_C_BUILDERS,
  ...WRITING_D_BUILDERS,
  ...WRITING_E_BUILDERS,
];
