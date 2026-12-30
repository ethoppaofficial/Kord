/**
 * Page module: EmployerPages.js. Exports: organisationStatusMessage, listingStatusMessage, renderEmployerDashboardPage, renderEmployerRegisterPage, renderEmployerOrganisationPage, renderEmployerOpportunitiesPage.
 * Full documentation: docs/codebase/01-PAGES-AND-ROUTES.md
 */
import { escapeHtml, safeHref, formatDate } from '../../lib/formatters.js';
import { renderEmptyState, renderErrorState, renderStatusBadge } from '../../components/Common.js';
import { showToast } from '../../components/Toast.js';
import {
  getMyOrganisations,
  registerOrganisation,
  updateOrganisationProfile,
} from '../../lib/repositories/organisationRepository.js';
import {
  listMyOpportunities,
  saveEmployerOpportunity,
  submitOpportunityForReview,
  publishOpportunity,
  closeOpportunity,
} from '../../lib/repositories/employerOpportunityRepository.js';
import { listSkills } from '../../lib/repositories/contentRepository.js';
import { OPPORTUNITY_TYPES, WORK_MODES } from '../../lib/constants.js';

const ORG_KEY = 'kord_employer_org_id';
const TYPES = OPPORTUNITY_TYPES.filter((t) => t !== 'All');
const MODES = WORK_MODES.filter((m) => m !== 'All');
const LEVELS = ['declared', 'practising', 'demonstrated', 'verified'];

/**
 * Organisation states where the database guard rejects creating or
 * editing listings (only draft->draft edits and closing survive).
 * @param {import('../../types/kord.d.ts').Organisation} org
 */
function orgBlocksListingWrites(org) {
  return ['suspended', 'rejected'].includes(org.verificationStatus);
}

/**
 * Whether the employer may open the editor for this listing at all:
 * suspended listings are admin-only, and a suspended/rejected
 * organisation may only keep editing existing drafts.
 * @param {import('../../types/kord.d.ts').Organisation} org
 * @param {import('../../types/kord.d.ts').Opportunity} listing
 */
function canEditListing(org, listing) {
  if (listing.status === 'suspended') return false;
  if (orgBlocksListingWrites(org) && listing.status !== 'draft') return false;
  return true;
}

/** @param {import('../../types/kord.d.ts').Organisation[]} orgs */
function pickOrganisation(orgs) {
  let saved = null;
  try { saved = sessionStorage.getItem(ORG_KEY); } catch { saved = null; }
  return orgs.find((o) => o.id === saved) || orgs[0] || null;
}

/** @param {string} id */
function rememberOrganisation(id) {
  try { sessionStorage.setItem(ORG_KEY, id); } catch { /* private mode */ }
}

/**
 * @param {import('../../types/kord.d.ts').Organisation | null} org
 * @param {import('../../types/kord.d.ts').Organisation[]} orgs
 */
function orgSwitcher(org, orgs) {
  if (orgs.length < 2 || !org) return '';
  return `<label class="field-label" for="employer-org-switch">Organisation</label>
    <select class="select" id="employer-org-switch" style="max-width:320px;">
      ${orgs.map((o) => `<option value="${escapeHtml(o.id)}" ${o.id === org.id ? 'selected' : ''}>${escapeHtml(o.name)}</option>`).join('')}
    </select>`;
}

/** @param {HTMLElement} root @param {Function} rerender */
function bindOrgSwitcher(root, rerender) {
  root.querySelector('#employer-org-switch')?.addEventListener('change', (e) => {
    rememberOrganisation(/** @type {HTMLSelectElement} */ (e.currentTarget).value);
    rerender({ silent: true });
  });
}

/**
 * Honest status explanation. Never shows private admin notes.
 * @param {import('../../types/kord.d.ts').Organisation} org
 */
export function organisationStatusMessage(org) {
  switch (org.verificationStatus) {
    case 'pending':
      return 'Your organisation is awaiting Kord verification. Registration is not verification, and you cannot submit or publish listings yet. You may prepare drafts.';
    case 'verified':
      return org.directPublishingUnlocked
        ? 'Verified. Direct publishing is unlocked: owners and recruiters may publish listings immediately.'
        : 'Verified. Direct publishing is not unlocked yet: your first listing must be submitted for Kord review and approved. Approval publishes it and unlocks direct publishing.';
    case 'rejected':
      return `Verification was not approved.${org.verificationFeedback ? ` Kord feedback: ${org.verificationFeedback}` : ''} You cannot submit or publish listings. Update your profile and contact Kord to ask for reconsideration.`;
    case 'suspended':
      return `This organisation is suspended.${org.verificationFeedback ? ` Kord feedback: ${org.verificationFeedback}` : ''} Publishing is blocked and active listings are unavailable to learners. Contact Kord to resolve this.`;
    default:
      return '';
  }
}

/**
 * @param {import('../../types/kord.d.ts').Opportunity} opp
 */
export function listingStatusMessage(opp) {
  switch (opp.status) {
    case 'draft': return 'Draft — not visible to learners.';
    case 'pending_review': return 'Pending Kord review — not visible to learners until approved.';
    case 'published': return 'Published — visible in the learner catalogue.';
    case 'rejected': return `Not approved.${opp.reviewNotes ? ` Kord feedback: ${opp.reviewNotes}` : ''} Correct the listing and resubmit.`;
    case 'closed': return 'Closed — no longer active in the learner catalogue.';
    case 'suspended': return 'Suspended by Kord — unavailable to learners. Contact Kord about this listing.';
    default: return '';
  }
}

/** @param {import('../../types/kord.d.ts').RouteContext} ctx */
export async function renderEmployerDashboardPage({ rerender }) {
  let orgs;
  try {
    orgs = await getMyOrganisations();
  } catch (err) {
    return {
      html: renderErrorState({
        title: 'Employer dashboard unavailable',
        message: err instanceof Error ? err.message : 'Unable to load your organisations.',
        retryAction: true,
      }),
      /** @param {HTMLElement} root */
      /** @param {HTMLElement} root */
     bind(root) { root.querySelector('[data-retry]')?.addEventListener('click', () => rerender()); },
    };
  }
  if (orgs.length === 0) {
    return {
      html: `<div class="page-header"><div>
          <h1 class="page-title">Employer portal</h1>
          <p class="page-subtitle">Publish opportunities to Kord learners after organisation verification and first-listing approval.</p>
        </div></div>
        ${renderEmptyState({
          title: 'No organisation yet',
          message: 'Register your organisation to get started. Registration is not verification and does not grant publishing permission.',
          actionHtml: '<a href="/employer/register" data-link class="btn btn-primary btn-sm">Register organisation</a>',
        })}`,
      bind() {},
    };
  }
  const org = pickOrganisation(orgs);
  /** @type {import('../../types/kord.d.ts').Opportunity[]} */
  let listings = [];
  /** @type {string | null} */
  let listingsError = null;
  if (org) {
    try {
      listings = await listMyOpportunities(org.id);
    } catch (err) {
      listingsError = err instanceof Error ? err.message : 'Unable to load your listings.';
    }
  }
  /** @type {Record<string, number>} */
  const counts = {};
  for (const l of listings) { const k = l.status || 'draft'; counts[k] = (counts[k] || 0) + 1; }
  const nextAction = !org ? ''
    : org.verificationStatus === 'pending' ? 'Wait for Kord verification, then submit your first listing for review.'
    : org.verificationStatus === 'verified' && !org.directPublishingUnlocked
      ? 'Submit your first listing for review. Approval publishes it and unlocks direct publishing.'
    : org.verificationStatus === 'verified' ? 'You may publish new listings directly.'
    : 'Resolve your organisation status with Kord before publishing.';

  return {
    html: `
      <div class="page-header"><div>
        <h1 class="page-title">Employer dashboard</h1>
        <p class="page-subtitle">${escapeHtml(org?.name || '')} · ${escapeHtml(org?.memberRole || '')}</p>
      </div>
      ${org && !orgBlocksListingWrites(org) ? '<a href="/employer/opportunities/new" data-link class="btn btn-primary btn-sm">New opportunity</a>' : ''}</div>
      ${orgSwitcher(org, orgs)}
      <section class="card" style="margin:16px 0;">
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          ${renderStatusBadge(org?.verificationStatus || 'pending')}
          <span class="status-tag ${org?.directPublishingUnlocked ? 'status-green' : 'status-neutral'}">
            Direct publishing ${org?.directPublishingUnlocked ? 'unlocked' : 'locked'}
          </span>
        </div>
        <p style="margin-top:10px;">${escapeHtml(org ? organisationStatusMessage(org) : '')}</p>
        <p><strong>Next step:</strong> ${escapeHtml(nextAction)}</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <a href="/employer/organisation" data-link class="btn btn-secondary btn-sm">Organisation profile</a>
          <a href="/employer/opportunities" data-link class="btn btn-secondary btn-sm">Your listings</a>
          <a href="/employer/register" data-link class="btn btn-ghost btn-sm">Register another organisation</a>
        </div>
      </section>
      <section class="card">
        <h2 class="section-heading">Listings by status</h2>
        <div class="meta-line" style="gap:14px;flex-wrap:wrap;">
          ${['draft', 'pending_review', 'published', 'rejected', 'closed', 'suspended']
            .map((s) => `<span>${renderStatusBadge(s)} <strong class="mono-num">${counts[s] || 0}</strong></span>`).join('')}
        </div>
        ${listingsError
          ? `<div role="alert" style="margin-top:12px;">
              <p style="color:var(--color-red);">Your listings could not be loaded: ${escapeHtml(listingsError)}</p>
              <button type="button" class="btn btn-secondary btn-sm" data-retry-listings>Try again</button>
            </div>`
          : listings.length === 0
          ? '<p style="margin-top:12px;">No listings yet.</p>'
          : `<div class="divider-list" style="margin-top:12px;">${listings.slice(0, 5).map((l) => `
              <div class="divider-row"><div>
                <strong>${escapeHtml(l.title)}</strong> ${renderStatusBadge(l.status || 'draft')}
                <div style="font-size:13px;color:var(--color-text-muted);">${escapeHtml(listingStatusMessage(l))}</div>
              </div>
              ${org && canEditListing(org, l) ? `<a href="/employer/opportunities/${escapeHtml(l.id)}/edit" data-link class="btn btn-secondary btn-sm">Edit</a>` : ''}</div>`).join('')}
            </div>`}
      </section>`,
    /** @param {HTMLElement} root */
    bind(root) {
      bindOrgSwitcher(root, rerender);
      root.querySelector('[data-retry-listings]')?.addEventListener('click', () => rerender());
    },
  };
}

/** @param {import('../../types/kord.d.ts').RouteContext} ctx */
export async function renderEmployerRegisterPage({ navigate }) {
  return {
    html: `
      <div class="page-header"><div>
        <h1 class="page-title">Register your organisation</h1>
        <p class="page-subtitle">Registration creates a pending organisation and makes you its owner. It is <strong>not</strong> verification and does not grant publishing permission. Kord reviews the official website and contact details; a matching name alone does not prove legal identity.</p>
      </div></div>
      <section class="card" style="max-width:720px;">
        <form id="employer-register-form" class="form-stack">
          <div class="field"><label class="field-label" for="org-name">Organisation name</label>
            <input class="input" id="org-name" name="name" required maxlength="160" /></div>
          <div class="field"><label class="field-label" for="org-website">Official website URL</label>
            <input class="input" id="org-website" name="websiteUrl" type="url" required placeholder="https://your-organisation.example" /></div>
          <div class="lab-grid-2">
            <div class="field"><label class="field-label" for="org-email">Contact email</label>
              <input class="input" id="org-email" name="contactEmail" type="email" required /></div>
            <div class="field"><label class="field-label" for="org-country">Country</label>
              <input class="input" id="org-country" name="country" maxlength="120" /></div>
          </div>
          <div class="field"><label class="field-label" for="org-logo">Logo URL (optional, https)</label>
            <input class="input" id="org-logo" name="logoUrl" type="url" placeholder="https://…/logo.png" /></div>
          <div class="field"><label class="field-label" for="org-desc">Description</label>
            <textarea class="textarea" id="org-desc" name="description" maxlength="4000" placeholder="What your organisation does and who you hire."></textarea></div>
          <div class="field-error" id="employer-register-error" role="alert"></div>
          <button type="submit" class="btn btn-primary">Register organisation</button>
        </form>
      </section>`,
    /** @param {HTMLElement} root */
    bind(root) {
      root.querySelector('#employer-register-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const form = /** @type {HTMLFormElement} */ (e.currentTarget);
        const btn = /** @type {HTMLButtonElement | null} */ (form.querySelector('button[type="submit"]'));
        const errorEl = root.querySelector('#employer-register-error');
        if (btn) btn.disabled = true;
        try {
          const fd = new FormData(form);
          const result = await registerOrganisation({
            name: String(fd.get('name') || ''),
            websiteUrl: String(fd.get('websiteUrl') || ''),
            contactEmail: String(fd.get('contactEmail') || ''),
            country: String(fd.get('country') || ''),
            description: String(fd.get('description') || ''),
            logoUrl: String(fd.get('logoUrl') || ''),
          });
          if (result?.id) rememberOrganisation(result.id);
          showToast(result?.duplicateNameWarning
            ? 'Registered for verification. Note: another organisation uses a similar name; Kord will review carefully.'
            : 'Registered. Your organisation is pending Kord verification.', 'success');
          navigate('/employer');
        } catch (err) {
          if (errorEl) errorEl.textContent = err instanceof Error ? err.message : 'Registration failed.';
          if (btn) btn.disabled = false;
        }
      });
    },
  };
}

/** @param {import('../../types/kord.d.ts').RouteContext} ctx */
export async function renderEmployerOrganisationPage({ rerender }) {
  const orgs = await getMyOrganisations();
  const org = pickOrganisation(orgs);
  if (!org) {
    return {
      html: renderEmptyState({
        title: 'No organisation yet',
        message: 'Register your organisation first.',
        actionHtml: '<a href="/employer/register" data-link class="btn btn-primary btn-sm">Register organisation</a>',
      }),
      bind() {},
    };
  }
  const isOwner = org.memberRole === 'owner';
  const website = safeHref(org.websiteUrl);
  return {
    html: `
      <div class="page-header"><div>
        <h1 class="page-title">${escapeHtml(org.name)}</h1>
        <p class="page-subtitle">Organisation profile and verification status</p>
      </div></div>
      ${orgSwitcher(org, orgs)}
      <section class="card" style="margin:16px 0;max-width:720px;">
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${renderStatusBadge(org.verificationStatus)}
          <span class="status-tag ${org.directPublishingUnlocked ? 'status-green' : 'status-neutral'}">
            Direct publishing ${org.directPublishingUnlocked ? 'unlocked' : 'locked'}</span>
          <span class="status-tag status-neutral">Your role: ${escapeHtml(org.memberRole || '')}</span>
        </div>
        <p style="margin-top:10px;">${escapeHtml(organisationStatusMessage(org))}</p>
        ${org.verifiedAt ? `<p>Verified ${escapeHtml(formatDate(org.verifiedAt))}.</p>` : ''}
        ${org.firstListingApprovedAt ? `<p>First listing approved ${escapeHtml(formatDate(org.firstListingApprovedAt))}.</p>` : ''}
        ${website ? `<p>Website: <a href="${escapeHtml(website)}" target="_blank" rel="noopener noreferrer">${escapeHtml(org.websiteUrl)}</a></p>` : ''}
        <p>Contact email (not shown to learners): ${escapeHtml(org.contactEmail || '')}</p>
      </section>
      ${isOwner ? `<section class="card" style="max-width:720px;">
        <h2 class="section-heading">Update profile</h2>
        <form id="employer-org-form" class="form-stack">
          <div class="field"><label class="field-label" for="org-name">Organisation name</label>
            <input class="input" id="org-name" name="name" required maxlength="160" value="${escapeHtml(org.name)}" /></div>
          <div class="field"><label class="field-label" for="org-website">Official website URL</label>
            <input class="input" id="org-website" name="websiteUrl" type="url" required value="${escapeHtml(org.websiteUrl || '')}" /></div>
          <div class="lab-grid-2">
            <div class="field"><label class="field-label" for="org-email">Contact email</label>
              <input class="input" id="org-email" name="contactEmail" type="email" required value="${escapeHtml(org.contactEmail || '')}" /></div>
            <div class="field"><label class="field-label" for="org-country">Country</label>
              <input class="input" id="org-country" name="country" maxlength="120" value="${escapeHtml(org.country || '')}" /></div>
          </div>
          <div class="field"><label class="field-label" for="org-logo">Logo URL (optional, https)</label>
            <input class="input" id="org-logo" name="logoUrl" type="url" value="${escapeHtml(org.logoUrl || '')}" /></div>
          <div class="field"><label class="field-label" for="org-desc">Description</label>
            <textarea class="textarea" id="org-desc" name="description" maxlength="4000">${escapeHtml(org.description || '')}</textarea></div>
          <div class="field-error" id="employer-org-error" role="alert"></div>
          <button type="submit" class="btn btn-primary btn-sm">Save profile</button>
        </form>
      </section>` : '<p>Only the organisation owner can update this profile.</p>'}`,
    /** @param {HTMLElement} root */
    bind(root) {
      bindOrgSwitcher(root, rerender);
      root.querySelector('#employer-org-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(/** @type {HTMLFormElement} */ (e.currentTarget));
        try {
          await updateOrganisationProfile(org.id, {
            name: String(fd.get('name') || ''),
            websiteUrl: String(fd.get('websiteUrl') || ''),
            contactEmail: String(fd.get('contactEmail') || ''),
            country: String(fd.get('country') || ''),
            description: String(fd.get('description') || ''),
            logoUrl: String(fd.get('logoUrl') || ''),
          });
          showToast('Organisation profile saved.', 'success');
          rerender({ silent: true });
        } catch (err) {
          const el = root.querySelector('#employer-org-error');
          if (el) el.textContent = err instanceof Error ? err.message : 'Unable to save profile.';
        }
      });
    },
  };
}

/** @param {import('../../types/kord.d.ts').RouteContext} ctx */
export async function renderEmployerOpportunitiesPage({ rerender }) {
  const orgs = await getMyOrganisations();
  const org = pickOrganisation(orgs);
  if (!org) {
    return {
      html: renderEmptyState({
        title: 'No organisation yet',
        message: 'Register your organisation before creating listings.',
        actionHtml: '<a href="/employer/register" data-link class="btn btn-primary btn-sm">Register organisation</a>',
      }),
      bind() {},
    };
  }
  const listings = await listMyOpportunities(org.id);
  const canPublish = org.memberRole === 'owner' || org.memberRole === 'recruiter';
  return {
    html: `
      <div class="page-header"><div>
        <h1 class="page-title">Your opportunities</h1>
        <p class="page-subtitle">${escapeHtml(org.name)} · ${escapeHtml(organisationStatusMessage(org))}</p>
      </div>
      ${orgBlocksListingWrites(org) ? '' : '<a href="/employer/opportunities/new" data-link class="btn btn-primary btn-sm">New opportunity</a>'}</div>
      ${orgSwitcher(org, orgs)}
      <section class="card" style="margin-top:16px;">
      ${listings.length === 0
        ? renderEmptyState({ title: 'No listings yet', message: 'Create a draft, then submit it for review once your organisation is verified.' })
        : `<div class="divider-list">${listings.map((l) => `
            <div class="divider-row" style="align-items:flex-start;"><div>
              <strong>${escapeHtml(l.title)}</strong> ${renderStatusBadge(l.status || 'draft')}
              <div class="meta-line"><span>${escapeHtml(l.opportunityType)}</span><span class="meta-sep">·</span>
                <span>${escapeHtml(l.workMode)}</span><span class="meta-sep">·</span><span>${escapeHtml(l.location)}</span></div>
              <div style="font-size:13px;color:var(--color-text-muted);">${escapeHtml(listingStatusMessage(l))}</div>
              ${l.status === 'published' ? `<a href="/opportunities/${escapeHtml(l.id)}" data-link>View public listing</a>` : ''}
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${canEditListing(org, l) ? `<a href="/employer/opportunities/${escapeHtml(l.id)}/edit" data-link class="btn btn-secondary btn-sm">Edit</a>` : ''}
              ${canPublish && org.verificationStatus === 'verified' && ['draft', 'rejected'].includes(l.status || '')
                ? `<button type="button" class="btn btn-primary btn-sm" data-submit-opp="${escapeHtml(l.id)}">Submit for review</button>` : ''}
              ${canPublish && org.directPublishingUnlocked && l.status === 'draft'
                ? `<button type="button" class="btn btn-primary btn-sm" data-publish-opp="${escapeHtml(l.id)}">Publish</button>` : ''}
              ${canPublish && l.status !== 'closed' && l.status !== 'suspended'
                ? `<button type="button" class="btn btn-ghost btn-sm" data-close-opp="${escapeHtml(l.id)}">Close</button>` : ''}
            </div></div>`).join('')}</div>`}
      </section>`,
    /** @param {HTMLElement} root */
    bind(root) {
      bindOrgSwitcher(root, rerender);
      /** @param {string} selector @param {(id: string) => Promise<unknown>} fn @param {string} done */
      const wire = (selector, fn, done) => {
        root.querySelectorAll(selector).forEach((node) => {
          node.addEventListener('click', async () => {
            const btn = /** @type {HTMLButtonElement} */ (node);
            btn.disabled = true;
            try {
              await fn(btn.dataset.submitOpp || btn.dataset.publishOpp || btn.dataset.closeOpp || '');
              showToast(done, 'success');
              rerender({ silent: true });
            } catch (err) {
              btn.disabled = false;
              showToast(err instanceof Error ? err.message : 'Action failed.', 'error');
            }
          });
        });
      };
      wire('[data-submit-opp]', submitOpportunityForReview, 'Submitted for Kord review. It is not public yet.');
      wire('[data-publish-opp]', publishOpportunity, 'Listing published.');
      wire('[data-close-opp]', closeOpportunity, 'Listing closed.');
    },
  };
}

/**
 * Shared create/edit form.
 * @param {import('../../types/kord.d.ts').RouteContext} ctx
 * @param {string | null} editingId
 */
async function renderOpportunityFormPage({ navigate, rerender }, editingId) {
  const orgs = await getMyOrganisations();
  const org = pickOrganisation(orgs);
  if (!org) {
    return {
      html: renderEmptyState({
        title: 'No organisation yet',
        message: 'Register your organisation before creating listings.',
        actionHtml: '<a href="/employer/register" data-link class="btn btn-primary btn-sm">Register organisation</a>',
      }),
      bind() {},
    };
  }
  const [skills, listings] = await Promise.all([
    listSkills(),
    editingId ? listMyOpportunities(org.id) : Promise.resolve([]),
  ]);
  const existing = editingId ? listings.find((l) => l.id === editingId) : null;
  if (editingId && !existing) {
    return {
      html: renderErrorState({
        title: 'Listing not found',
        message: 'This listing does not belong to your selected organisation, or your access was revoked.',
      }) + '<div style="text-align:center;margin-top:16px;"><a href="/employer/opportunities" data-link class="btn btn-primary btn-sm">Back to your listings</a></div>',
      bind() {},
    };
  }
  const blockedForm = (/** @type {string} */ title, /** @type {string} */ message) => ({
    html: renderErrorState({ title, message })
      + '<div style="text-align:center;margin-top:16px;"><a href="/employer/opportunities" data-link class="btn btn-primary btn-sm">Back to your listings</a></div>',
    bind() {},
  });
  if (!editingId && orgBlocksListingWrites(org)) {
    return blockedForm(
      'Listings are blocked for this organisation',
      `${organisationStatusMessage(org)} New listings cannot be created until Kord resolves this.`
    );
  }
  if (existing && existing.status === 'suspended') {
    return blockedForm(
      'Listing suspended by Kord',
      'Suspended listings can only be changed by a Kord administrator. Contact Kord about this listing.'
    );
  }
  if (existing && !canEditListing(org, existing)) {
    return blockedForm(
      'Listing cannot be edited right now',
      `${organisationStatusMessage(org)} Only existing drafts can be edited, and listings can be closed from your listings page.`
    );
  }
  /** @type {Partial<import('../../types/kord.d.ts').Opportunity>} */
  const opp = existing || {};
  const selected = new Map((opp.requiredSkills || []).map((s) => [s.slug, s.neededLevel || 'practising']));
  for (const slug of opp.requiredSkillSlugs || []) {
    if (!selected.has(slug)) selected.set(slug, 'practising');
  }
  const deadlineValue = opp.applicationDeadline
    ? String(opp.applicationDeadline).slice(0, 10) : '';
  const canPublish = org.memberRole === 'owner' || org.memberRole === 'recruiter';
  const firstListingFlow = org.verificationStatus === 'verified' && !org.directPublishingUnlocked;
  const existingStatus = existing?.status || null;
  // Saving a published listing keeps it published (published -> draft is
  // not an employer transition), so the button/toast must say so.
  const saveDraftLabel = existingStatus === 'published'
    ? 'Save changes (stays published)'
    : existingStatus === 'pending_review'
      ? 'Save as draft (withdraw from review)'
      : existingStatus === 'rejected' || existingStatus === 'closed'
        ? 'Save as draft'
        : 'Save draft';
  const canSubmitForReview = canPublish
    && org.verificationStatus === 'verified'
    && !org.directPublishingUnlocked
    && (!existingStatus || ['draft', 'rejected', 'pending_review'].includes(existingStatus));
  const submitLabel = existingStatus === 'pending_review'
    ? 'Save changes (stays in review)'
    : 'Submit for review';
  // rejected/pending/closed -> published is not a legal employer
  // transition; those must go back to draft first.
  const canPublishDirectly = canPublish
    && org.directPublishingUnlocked
    && (!existingStatus || existingStatus === 'draft');

  return {
    html: `
      <div class="page-header"><div>
        <h1 class="page-title">${editingId ? 'Edit opportunity' : 'New opportunity'}</h1>
        <p class="page-subtitle">${escapeHtml(org.name)} · ${escapeHtml(organisationStatusMessage(org))}</p>
      </div></div>
      ${orgSwitcher(org, orgs)}
      ${existing ? `<section class="card" style="margin:16px 0;">${renderStatusBadge(existing.status || 'draft')}
        <span>${escapeHtml(listingStatusMessage(existing))}</span></section>` : ''}
      <section class="card" style="margin-top:16px;max-width:820px;">
        <form id="employer-opp-form" class="form-stack">
          <div class="field"><label class="field-label" for="opp-title">Role title</label>
            <input class="input" id="opp-title" name="title" required maxlength="200" value="${escapeHtml(opp.title || '')}" /></div>
          <div class="lab-grid-2">
            <div class="field"><label class="field-label" for="opp-type">Type</label>
              <select class="select" id="opp-type" name="opportunityType">
                ${TYPES.map((t) => `<option value="${escapeHtml(t)}" ${opp.opportunityType === t ? 'selected' : ''}>${escapeHtml(t)}</option>`).join('')}
              </select></div>
            <div class="field"><label class="field-label" for="opp-mode">Work mode</label>
              <select class="select" id="opp-mode" name="workMode">
                ${MODES.map((m) => `<option value="${escapeHtml(m)}" ${opp.workMode === m ? 'selected' : ''}>${escapeHtml(m)}</option>`).join('')}
              </select></div>
          </div>
          <div class="field"><label class="field-label" for="opp-loc">Location</label>
            <input class="input" id="opp-loc" name="location" maxlength="200" value="${escapeHtml(opp.location || 'Remote')}" /></div>
          <div class="field"><label class="field-label" for="opp-summary">Summary</label>
            <textarea class="textarea" id="opp-summary" name="summary" required maxlength="2000">${escapeHtml(opp.summary || '')}</textarea></div>
          <div class="field"><label class="field-label" for="opp-about">About the role</label>
            <textarea class="textarea" id="opp-about" name="aboutRole" maxlength="10000">${escapeHtml(opp.aboutRole || '')}</textarea></div>
          <div class="field"><label class="field-label" for="opp-resp">Responsibilities (one per line)</label>
            <textarea class="textarea" id="opp-resp" name="responsibilities">${escapeHtml((opp.responsibilities || []).join('\n'))}</textarea></div>
          <div class="field"><label class="field-label" for="opp-req">Requirements (one per line)</label>
            <textarea class="textarea" id="opp-req" name="requirements">${escapeHtml((opp.requirements || []).join('\n'))}</textarea></div>
          <div class="field"><span class="field-label">Required Kord skills (from the live catalogue)</span>
            <div style="display:flex;flex-direction:column;gap:6px;">
              ${skills.map((s) => `
                <label style="display:flex;align-items:center;gap:8px;font-size:13px;">
                  <input type="checkbox" name="reqSkills" value="${escapeHtml(s.slug)}" ${selected.has(s.slug) ? 'checked' : ''} />
                  <span style="flex:1;">${escapeHtml(s.title)}</span>
                  <select class="select" name="level-${escapeHtml(s.slug)}" aria-label="Needed level for ${escapeHtml(s.title)}" style="max-width:160px;">
                    ${LEVELS.map((lv) => `<option value="${lv}" ${selected.get(s.slug) === lv ? 'selected' : ''}>${lv}</option>`).join('')}
                  </select>
                </label>`).join('')}
            </div></div>
          <div class="lab-grid-2">
            <div class="field"><label class="field-label" for="opp-comp">Compensation</label>
              <input class="input" id="opp-comp" name="compensation" maxlength="200" value="${escapeHtml(opp.compensation || '')}" placeholder="e.g. £30,000 / year" /></div>
            <div class="field"><label class="field-label" for="opp-dur">Duration</label>
              <input class="input" id="opp-dur" name="duration" maxlength="200" value="${escapeHtml(opp.duration || '')}" placeholder="e.g. 12 weeks" /></div>
          </div>
          <div class="field"><label class="field-label" for="opp-deadline">Application deadline (listing hides after this date)</label>
            <input class="input" id="opp-deadline" name="applicationDeadline" type="date" value="${escapeHtml(deadlineValue)}" /></div>
          <div class="field"><label class="field-label" for="opp-about-org">About your organisation</label>
            <textarea class="textarea" id="opp-about-org" name="aboutOrg">${escapeHtml(opp.orgTips?.aboutOrg || org.description || '')}</textarea></div>
          <div class="field"><label class="field-label" for="opp-how">Application instructions</label>
            <textarea class="textarea" id="opp-how" name="howToApply">${escapeHtml(opp.orgTips?.howToApply || '')}</textarea></div>
          <div class="field"><label class="field-label" for="opp-tips">Tips for applicants (one per line)</label>
            <textarea class="textarea" id="opp-tips" name="orgTipsList">${escapeHtml((opp.orgTips?.tips || []).join('\n'))}</textarea></div>
          <div class="field"><label class="field-label" for="opp-apply">External application URL (https)</label>
            <input class="input" id="opp-apply" name="applyUrl" type="url" value="${escapeHtml(opp.applyUrl || '')}" placeholder="https://your-organisation.example/apply" />
            <p style="font-size:12px;color:var(--color-text-muted);">Learners apply on your site. Kord does not collect applications.</p></div>
          <div class="field-error" id="employer-opp-error" role="alert"></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="submit" class="btn btn-secondary" data-save-status="draft">${saveDraftLabel}</button>
            ${canSubmitForReview
              ? `<button type="submit" class="btn btn-primary" data-save-status="pending_review">${submitLabel}</button>` : ''}
            ${canPublishDirectly
              ? '<button type="submit" class="btn btn-primary" data-save-status="published">Publish directly</button>' : ''}
          </div>
          ${firstListingFlow ? '<p>First listing: it will not appear publicly until a Kord administrator approves it. Approval also unlocks direct publishing for later listings.</p>' : ''}
          ${org.verificationStatus === 'pending' ? '<p>You can save drafts now. Submitting opens after Kord verifies your organisation.</p>' : ''}
          ${existingStatus === 'rejected' && org.directPublishingUnlocked ? '<p>This listing was not approved. Save it as a draft first, then publish it from your listings.</p>' : ''}
        </form>
      </section>`,
    /** @param {HTMLElement} root */
    bind(root) {
      bindOrgSwitcher(root, rerender);
      let saveStatus = 'draft';
      root.querySelectorAll('[data-save-status]').forEach((node) => {
        node.addEventListener('click', () => {
          saveStatus = /** @type {HTMLElement} */ (node).dataset.saveStatus || 'draft';
        });
      });
      root.querySelector('#employer-opp-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const form = /** @type {HTMLFormElement} */ (e.currentTarget);
        const errorEl = root.querySelector('#employer-opp-error');
        const splitLines = (/** @type {FormDataEntryValue | null} */ v) =>
          String(v || '').split('\n').map((x) => x.trim()).filter(Boolean);
        try {
          const fd = new FormData(form);
          const requiredSkills = fd.getAll('reqSkills').map(String).map((slug) => ({
            slug,
            neededLevel: String(fd.get(`level-${slug}`) || 'practising'),
          }));
          const deadline = String(fd.get('applicationDeadline') || '');
          await saveEmployerOpportunity({
            id: editingId || undefined,
            organisationId: org.id,
            organization: org.name,
            title: String(fd.get('title') || ''),
            opportunityType: String(fd.get('opportunityType') || ''),
            workMode: String(fd.get('workMode') || ''),
            location: String(fd.get('location') || ''),
            summary: String(fd.get('summary') || ''),
            aboutRole: String(fd.get('aboutRole') || ''),
            responsibilities: splitLines(fd.get('responsibilities')),
            requirements: splitLines(fd.get('requirements')),
            requiredSkills,
            requiredSkillSlugs: requiredSkills.map((s) => s.slug),
            compensation: String(fd.get('compensation') || ''),
            duration: String(fd.get('duration') || ''),
            applicationDeadline: deadline ? new Date(`${deadline}T23:59:59Z`).toISOString() : null,
            applyUrl: String(fd.get('applyUrl') || ''),
            status: existing && saveStatus === 'draft' && existing.status === 'published'
              ? 'published' : saveStatus,
            otherInfo: {
              compensation: String(fd.get('compensation') || '') || undefined,
              duration: String(fd.get('duration') || '') || undefined,
              schedule: String(fd.get('workMode') || ''),
              deadline: deadline || undefined,
            },
            orgTips: {
              aboutOrg: String(fd.get('aboutOrg') || '') || undefined,
              howToApply: String(fd.get('howToApply') || '') || undefined,
              tips: splitLines(fd.get('orgTipsList')),
            },
          });
          showToast(
            saveStatus === 'pending_review'
              ? (existingStatus === 'pending_review'
                ? 'Changes saved. Listing stays in Kord review and is not public yet.'
                : 'Submitted for Kord review. It is not public yet.')
              : saveStatus === 'published' ? 'Listing published.'
              : existingStatus === 'published' ? 'Changes saved. Listing stays published.'
              : 'Draft saved.',
            'success'
          );
          navigate('/employer/opportunities');
        } catch (err) {
          if (errorEl) errorEl.textContent = err instanceof Error ? err.message : 'Unable to save listing.';
        }
      });
    },
  };
}

/** @param {import('../../types/kord.d.ts').RouteContext} ctx */
export function renderEmployerOpportunityNewPage(ctx) {
  return renderOpportunityFormPage(ctx, null);
}

/** @param {import('../../types/kord.d.ts').RouteContext} ctx */
export function renderEmployerOpportunityEditPage(ctx) {
  return renderOpportunityFormPage(ctx, ctx.params.id);
}
