import assert from 'node:assert/strict';
import test from 'node:test';

import { renderAdminLayout } from '../src/components/AdminLayout.js';
import { renderAppLayout } from '../src/components/AppLayout.js';

const ADMIN_PATHS = [
  '/admin',
  '/admin/submissions',
  '/admin/content',
  '/admin/quizzes',
  '/admin/opportunities',
  '/admin/governance',
];

test('admin sees one navigation: AdminLayout tabs only, no header/mobile duplicate', () => {
  const shell = renderAppLayout({
    session: /** @type {never} */ ({
      user: { role: 'admin', fullName: 'Admin', email: 'a@example.com' },
    }),
    currentPath: '/admin/submissions',
    contentHtml: '<p>hi</p>',
  });
  // No duplicated nav bars in the app shell for admins.
  assert.doesNotMatch(shell, /header-nav/);
  assert.doesNotMatch(shell, /mobile-bottom-nav/);
  for (const path of ADMIN_PATHS.slice(1)) {
    assert.doesNotMatch(shell, new RegExp(`href="${path}"`));
  }
  // Brand still leads to the admin overview; sign out still present.
  assert.match(shell, /href="\/admin" data-link class="brand-link"/);
  assert.match(shell, /data-sign-out/);

  // The single admin navigation carries every section exactly once.
  const tabs = renderAdminLayout({ currentPath: '/admin/submissions', innerHtml: '<p>x</p>' });
  assert.match(tabs, /<nav class="admin-subnav" aria-label="Admin navigation">/);
  for (const path of ADMIN_PATHS) {
    const occurrences = tabs.split(`href="${path}"`).length - 1;
    assert.equal(occurrences, 1, `${path} appears exactly once`);
  }
  assert.match(tabs, /href="\/admin\/submissions" data-link class="admin-tab is-active"/);
});

test('learner navigation unchanged: header nav plus mobile bottom nav', () => {
  const shell = renderAppLayout({
    session: /** @type {never} */ ({
      user: { role: 'learner', fullName: 'Learner', email: 'l@example.com' },
    }),
    currentPath: '/dashboard',
    contentHtml: '<p>hi</p>',
  });
  assert.match(shell, /<nav class="header-nav" aria-label="Primary navigation">/);
  assert.match(shell, /<nav class="mobile-bottom-nav" aria-label="Mobile navigation">/);
  for (const path of ['/explore', '/skills', '/opportunities', '/dashboard']) {
    assert.match(shell, new RegExp(`href="${path}"`));
  }
});
