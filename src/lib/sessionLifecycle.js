/**
 * Core library module: sessionLifecycle.js. Exports: registerSessionCleanup, runSessionCleanup, clearSessionCleanupCallbacks.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
/** @type {Set<() => void>} */
const cleanupHandlers = new Set();

/** @param {() => void} fn */
export function registerSessionCleanup(fn) {
  if (typeof fn !== 'function') return () => {};
  cleanupHandlers.add(fn);
  return () => cleanupHandlers.delete(fn);
}

export function runSessionCleanup() {
  for (const fn of cleanupHandlers) {
    try {
      fn();
    } catch {
      // Never block session transition cleanup on a secondary cache reset error
    }
  }
}

export function clearSessionCleanupCallbacks() {
  cleanupHandlers.clear();
}
