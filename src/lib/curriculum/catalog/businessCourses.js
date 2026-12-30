/**
 * Legacy curriculum seed data (test-only; not the live catalogue): businessCourses.js. Exports: BUSINESS_COURSE_BUILDERS.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
import { BUSINESS_A_BUILDERS } from './businessA.js';
import { BUSINESS_B_BUILDERS } from './businessB.js';
import { BUSINESS_C_BUILDERS } from './businessC.js';
import { BUSINESS_D_BUILDERS } from './businessD.js';
import { BUSINESS_E_BUILDERS } from './businessE.js';

export const BUSINESS_COURSE_BUILDERS = [
  ...BUSINESS_A_BUILDERS,
  ...BUSINESS_B_BUILDERS,
  ...BUSINESS_C_BUILDERS,
  ...BUSINESS_D_BUILDERS,
  ...BUSINESS_E_BUILDERS,
];
