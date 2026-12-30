/**
 * UI component: AppLayout.js. Exports: renderAppLayout.
 * Full documentation: docs/codebase/02-COMPONENTS.md
 */
import { escapeHtml } from '../lib/formatters.js';
import { icon, kordLogoSvg } from '../lib/icons.js';

/**
 * @param {{ session: import('../types/kord.d.ts').AuthSession | null; currentPath: string; contentHtml: string }} params
 */
export function renderAppLayout({ session, currentPath, contentHtml }) {
  const user = session?.user || null;
  const isAdmin = user?.role === 'admin';
  const isLearner = user?.role === 'learner';

  // Strict actor separation & guest gate:
  // - Guests only see Sign in / Create account (cannot browse Explore or Opportunities until signed in)
  // - Learners see Learner navigation
  // - Admins get ONE navigation: the AdminLayout tab bar rendered by every
  //   admin page (all six sections, scrollable on mobile). The header and
  //   mobile bottom nav intentionally carry no admin links — previously both
  //   repeated the same six destinations, so admins saw two nav bars (and
  //   the mobile bar silently dropped Governance via slice(0, 5)).
  const navItems = isAdmin
    ? []
    : isLearner
      ? [
          { path: '/explore', label: 'Explore', icon: 'compass' },
          { path: '/skills', label: 'My Skills', icon: 'award' },
          { path: '/opportunities', label: 'Opportunities', icon: 'briefcase' },
          { path: '/dashboard', label: 'Dashboard', icon: 'layout' },
          // Employer portal intentionally absent from learner navigation:
          // registration stays open via the discreet footer "For employers"
          // link; organisation members reach /employer the same way.
        ]
      : [
          { path: '/', label: 'Home', icon: 'compass', exact: true },
          { path: '/login', label: 'Sign in', icon: 'arrowRight' },
        ];

  /** @param {{ path: string; exact?: boolean }} item */
  const isActive = (item) =>
    item.exact
      ? currentPath === item.path
      : item.path === '/'
        ? currentPath === '/'
        : currentPath === item.path || currentPath.startsWith(`${item.path}/`);

  const brandDestination = isAdmin ? '/admin' : isLearner ? '/dashboard' : '/';
  const displayName = user
    ? String(user.fullName || user.firstName || '').trim() || 'Account'
    : '';
  const displayEmail = user ? String(user.email || '').trim() || 'Email unavailable' : '';
  const roleLabel = isAdmin ? 'Administrator' : 'Learner';

  return `
    <div class="app-shell${isAdmin ? ' app-shell--admin' : ''}">
      <header class="site-header">
        <div class="container header-inner">
          <a href="${brandDestination}" data-link class="brand-link">
            <span class="brand-mark">${kordLogoSvg()}</span>
            <span>Kord</span>
          </a>

          ${
            navItems.length
              ? `
          <nav class="header-nav" aria-label="Primary navigation">
            ${navItems
              .map(
                (item) => `
                  <a href="${item.path}" data-link class="nav-link ${isActive(item) ? 'is-active' : ''}">
                    ${escapeHtml(item.label)}
                  </a>
                `
              )
              .join('')}
          </nav>`
              : ''
          }

          <div class="header-actions">
            <button
              type="button"
              class="theme-toggle-btn"
              data-theme-toggle
              aria-label="Toggle color theme"
              aria-pressed="false"
              title="Toggle light or dark theme"
            >
              <span class="theme-icon-moon" aria-hidden="true">${icon('moon', 16)}</span>
              <span class="theme-icon-sun" aria-hidden="true">${icon('sun', 16)}</span>
            </button>
            ${
              user
                ? `
                  <div class="profile-menu-wrap" data-profile-menu>
                    <button
                      type="button"
                      class="profile-trigger-btn"
                      data-profile-toggle
                      aria-haspopup="true"
                      aria-expanded="false"
                      aria-controls="profile-preview-popover"
                      aria-label="Account profile preview"
                    >
                      ${icon('user', 16)}
                      <span class="sr-only">Profile</span>
                    </button>
                    <div
                      id="profile-preview-popover"
                      class="profile-popover"
                      role="region"
                      aria-label="Profile preview"
                      hidden
                    >
                      <div class="profile-popover-header">
                        <span class="profile-popover-avatar" aria-hidden="true">${icon('user', 17)}</span>
                        <div style="min-width:0; flex:1;">
                          <div class="profile-popover-name" data-profile-name>${escapeHtml(displayName)}</div>
                          <div class="profile-popover-email" data-profile-email>${escapeHtml(displayEmail)}</div>
                        </div>
                      </div>
                      <div class="profile-popover-meta">
                        <span>Role</span>
                        <span style="font-weight:600; color:var(--color-navy);">${escapeHtml(roleLabel)}</span>
                      </div>
                    </div>
                  </div>
                  <button type="button" class="btn btn-secondary btn-sm" data-sign-out>Sign out</button>
                `
                : `<a href="/signup" data-link class="btn btn-primary btn-sm">Get started</a>`
            }
          </div>
        </div>
      </header>

      <main class="app-main" id="main-content">
        <div class="container">
          ${contentHtml}
        </div>
      </main>

      <footer class="site-footer">
        <div class="container" style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;">
          <span>Kord — Learn. Practise. Demonstrate.</span>
          <span>Evidence-first skills &amp; opportunity lab</span>
          ${isAdmin ? '' : '<a href="/employer" data-link style="color:var(--color-text-muted); font-size:13px;">For employers</a>'}
        </div>
      </footer>

      ${
        user && navItems.length
          ? `
        <nav class="mobile-bottom-nav" aria-label="Mobile navigation">
          ${navItems
            .slice(0, 5)
            .map(
              (item) => `
                <a href="${item.path}" data-link class="mobile-nav-item ${isActive(item) ? 'is-active' : ''}">
                  ${icon(item.icon, 18)}
                  <span>${escapeHtml(item.label)}</span>
                </a>
              `
            )
            .join('')}
        </nav>
      `
          : ''
      }
    </div>
  `;
}
