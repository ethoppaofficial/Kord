/**
 * Page module: AdminOpportunitiesPage.js. Exports: renderAdminOpportunitiesPage.
 * Full documentation: docs/codebase/01-PAGES-AND-ROUTES.md
 */
import { adminUpsertOpportunity, adminDeleteOpportunity } from '../../lib/repositories/opportunityRepository.js';
import {
  adminListOrganisations,
  adminSetOrganisationVerification,
  adminListOpportunities,
  adminApproveFirstListing,
  adminRejectListing,
  adminModerateListing,
} from '../../lib/repositories/adminOrganisationRepository.js';
import { listSkills } from '../../lib/repositories/contentRepository.js';
import { escapeHtml, safeHref, formatDate } from '../../lib/formatters.js';
import { renderAdminLayout } from '../../components/AdminLayout.js';
import { renderEmptyState, renderStatusBadge } from '../../components/Common.js';
import { showToast } from '../../components/Toast.js';
import { OPPORTUNITY_TYPES, WORK_MODES } from '../../lib/constants.js';

const TYPES = OPPORTUNITY_TYPES.filter((t) => t !== 'All');
const MODES = WORK_MODES.filter((m) => m !== 'All');

/**
 * Admin governance: organisation verification queue (separate from
 * first-listing approval), listing review/moderation, legacy listings.
 * @param {import('../../types/kord.d.ts').RouteContext} ctx
 * @returns {Promise<import('../../types/kord.d.ts').PageView>}
 */
export async function renderAdminOpportunitiesPage({ currentPath, rerender }) {
  const [organisations, opportunities, skills] = await Promise.all([
    adminListOrganisations(),
    adminListOpportunities(),
    listSkills(),
  ]);
  const pendingOrgs = organisations.filter((o) => o.verificationStatus === 'pending');
  const pendingListings = opportunities.filter((o) => o.status === 'pending_review');

  /** @param {import('../../types/kord.d.ts').Organisation} org */
  const orgProfileDetail = (org) => {
    const logo = safeHref(org.logoUrl || '');
    const members = Array.isArray(org.members) ? org.members : [];
    const listings = Array.isArray(org.listings) ? org.listings : [];
    return `<details class="org-profile-detail" style="margin-top:8px;">
      <summary style="cursor:pointer;font-size:13px;font-weight:600;color:var(--color-navy);">View employer profile</summary>
      <div style="margin-top:8px;font-size:13px;display:flex;flex-direction:column;gap:6px;">
        ${logo ? `<div><img src="${escapeHtml(logo)}" alt="${escapeHtml(org.name)} logo" style="max-height:56px;max-width:180px;object-fit:contain;" loading="lazy" referrerpolicy="no-referrer" /></div>` : ''}
        <div><strong>Registered name:</strong> ${escapeHtml(org.name)} <span style="color:var(--color-text-muted);">(${escapeHtml(org.slug || '')})</span></div>
        <div><strong>Owner:</strong> ${escapeHtml(org.ownerName || 'Not recorded')}</div>
        <div><strong>Registered:</strong> ${org.createdAt ? escapeHtml(formatDate(org.createdAt)) : 'Unknown'}${org.updatedAt ? ` · <strong>Profile updated:</strong> ${escapeHtml(formatDate(org.updatedAt))}` : ''}</div>
        <div><strong>Country:</strong> ${escapeHtml(org.country || 'Not given')} · <strong>Contact email:</strong> ${escapeHtml(org.contactEmail || 'Not given')}</div>
        ${org.websiteUrl ? `<div><strong>Website:</strong> ${safeHref(org.websiteUrl) ? `<a href="${escapeHtml(safeHref(org.websiteUrl) || '')}" target="_blank" rel="noopener noreferrer">${escapeHtml(org.websiteUrl)}</a>` : escapeHtml(org.websiteUrl)}</div>` : '<div><strong>Website:</strong> Not given</div>'}
        <div><strong>Description:</strong> ${escapeHtml(org.description || 'No description provided.')}</div>
        <div><strong>Verification:</strong> ${escapeHtml(org.verificationStatus)}${org.verifiedAt ? ` since ${escapeHtml(formatDate(org.verifiedAt))}` : ''} · <strong>Direct publishing:</strong> ${org.directPublishingUnlocked ? 'unlocked' : 'locked'}${org.firstListingApprovedAt ? ` (first listing approved ${escapeHtml(formatDate(org.firstListingApprovedAt))})` : ''}</div>
        ${org.verificationFeedback ? `<div><strong>Feedback shown to employer:</strong> ${escapeHtml(org.verificationFeedback)}</div>` : ''}
        ${org.verificationNotes ? `<div style="color:var(--color-text-muted);"><strong>Private admin notes:</strong> ${escapeHtml(org.verificationNotes)}</div>` : ''}
        <div><strong>Members (${members.length}):</strong>
          ${members.length === 0 ? ' None recorded.' : `<ul style="margin:4px 0 0 18px;">${members.map((m) => `<li>${escapeHtml(m.name || 'Unnamed member')} — ${escapeHtml(m.memberRole || '')}, ${escapeHtml(m.membershipStatus || '')}${m.joinedAt ? `, joined ${escapeHtml(formatDate(m.joinedAt))}` : ''}</li>`).join('')}</ul>`}
        </div>
        <div><strong>Listings (${listings.length}):</strong>
          ${listings.length === 0 ? ' None submitted yet.' : `<ul style="margin:4px 0 0 18px;">${listings.map((l) => `<li>${escapeHtml(l.title)} — ${escapeHtml(l.status || '')}${l.createdAt ? `, created ${escapeHtml(formatDate(l.createdAt))}` : ''}${l.publishedAt ? `, published ${escapeHtml(formatDate(l.publishedAt))}` : ''}</li>`).join('')}</ul>`}
        </div>
      </div>
    </details>`;
  };

  /** @param {import('../../types/kord.d.ts').Organisation} org */
  const orgRow = (org) => {
    const website = safeHref(org.websiteUrl);
    return `<div class="divider-row" style="align-items:flex-start;"><div style="flex:1;">
      <div style="font-weight:700;color:var(--color-navy);">${escapeHtml(org.name)}
        ${renderStatusBadge(org.verificationStatus)}
        <span class="status-tag ${org.directPublishingUnlocked ? 'status-green' : 'status-neutral'}">Direct publishing ${org.directPublishingUnlocked ? 'unlocked' : 'locked'}</span></div>
      <div class="meta-line" style="margin-top:2px;">
        <span>${escapeHtml(org.country || 'Country not given')}</span><span class="meta-sep">·</span>
        <span>${escapeHtml(org.contactEmail || '')}</span><span class="meta-sep">·</span>
        <span>${Number(org.memberCount || 0)} members</span><span class="meta-sep">·</span>
        <span>${Number(org.opportunityCount || 0)} listings (${Number(org.pendingReviewCount || 0)} pending review)</span>
      </div>
      ${website ? `<div style="font-size:13px;"><a href="${escapeHtml(website)}" target="_blank" rel="noopener noreferrer">${escapeHtml(org.websiteUrl)}</a></div>` : ''}
      ${org.description ? `<p style="font-size:13px;">${escapeHtml(org.description)}</p>` : ''}
      ${org.verificationNotes ? `<p style="font-size:12px;color:var(--color-text-muted);">Private notes: ${escapeHtml(org.verificationNotes)}</p>` : ''}
      ${org.verifiedAt ? `<p style="font-size:12px;">Verified ${escapeHtml(formatDate(org.verifiedAt))}${org.firstListingApprovedAt ? ` · First listing approved ${escapeHtml(formatDate(org.firstListingApprovedAt))}` : ''}</p>` : ''}
      ${orgProfileDetail(org)}
      <div class="lab-grid-2" style="margin-top:8px;">
        <input class="input" data-org-notes="${escapeHtml(org.id)}" placeholder="Private admin notes" aria-label="Private notes" />
        <input class="input" data-org-feedback="${escapeHtml(org.id)}" placeholder="Feedback shown to employer" aria-label="Employer feedback" />
      </div></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;">
      ${['pending', 'rejected'].includes(org.verificationStatus) ? `<button type="button" class="btn btn-primary btn-sm" data-org-action="verify" data-org-id="${escapeHtml(org.id)}">Verify</button>` : ''}
      ${['pending', 'verified'].includes(org.verificationStatus) ? `<button type="button" class="btn btn-danger btn-sm" data-org-action="reject" data-org-id="${escapeHtml(org.id)}">Reject</button>` : ''}
      ${org.verificationStatus === 'verified' ? `<button type="button" class="btn btn-danger btn-sm" data-org-action="suspend" data-org-id="${escapeHtml(org.id)}">Suspend</button>` : ''}
      ${['suspended', 'rejected'].includes(org.verificationStatus) ? `<button type="button" class="btn btn-secondary btn-sm" data-org-action="restore" data-org-id="${escapeHtml(org.id)}">Restore</button>` : ''}
    </div></div>`;
  };

  /** @param {import('../../types/kord.d.ts').Opportunity} o */
  const listingRow = (o) => {
    const apply = safeHref(o.applyUrl);
    return `<div class="divider-row" style="align-items:flex-start;"><div style="flex:1;">
      <div style="font-weight:700;color:var(--color-navy);">${escapeHtml(o.title)}
        ${renderStatusBadge(o.status || 'draft')}
        ${o.isSample ? '<span class="status-tag status-neutral">Sample</span>' : ''}
        ${o.organisationId ? '' : '<span class="status-tag status-blue">Legacy admin-managed</span>'}
        ${o.organisationId ? `<span class="status-tag ${o.directPublishingUnlocked ? 'status-green' : 'status-amber'}">Direct publishing ${o.directPublishingUnlocked ? 'unlocked' : 'locked'}</span>` : ''}
      </div>
      <div class="meta-line" style="margin-top:2px;">
        <span>${escapeHtml(o.organisationName || o.organization)}</span><span class="meta-sep">·</span>
        <span>${escapeHtml(o.opportunityType)}</span><span class="meta-sep">·</span>
        <span>${escapeHtml(o.workMode)}</span>
        ${o.organisationVerificationStatus ? `<span class="meta-sep">·</span><span>Org: ${escapeHtml(o.organisationVerificationStatus)}</span>` : ''}
      </div>
      <div style="font-size:12px;color:var(--color-text-muted);margin-top:4px;">
        Skills: ${escapeHtml((o.requiredSkillSlugs || []).join(', ') || 'None mapped')}
        ${apply ? ` · <a href="${escapeHtml(apply)}" target="_blank" rel="noopener noreferrer">Application destination</a>` : ''}
      </div>
      ${o.reviewNotes ? `<p style="font-size:12px;">Employer feedback: ${escapeHtml(o.reviewNotes)}</p>` : ''}
      ${o.internalReviewNotes ? `<p style="font-size:12px;color:var(--color-text-muted);">Internal notes: ${escapeHtml(o.internalReviewNotes)}</p>` : ''}
      <div class="lab-grid-2" style="margin-top:8px;">
        <input class="input" data-listing-feedback="${escapeHtml(o.id)}" placeholder="Feedback shown to employer (required to reject)" aria-label="Employer feedback" />
        <input class="input" data-listing-internal="${escapeHtml(o.id)}" placeholder="Internal notes (private)" aria-label="Internal notes" />
      </div></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;">
      ${o.status === 'pending_review' ? `<button type="button" class="btn btn-primary btn-sm" data-approve-listing="${escapeHtml(o.id)}">Approve &amp; unlock</button>
        <button type="button" class="btn btn-danger btn-sm" data-reject-listing="${escapeHtml(o.id)}">Reject</button>` : ''}
      ${['published', 'pending_review'].includes(o.status || '') ? `<button type="button" class="btn btn-danger btn-sm" data-moderate="suspend" data-listing-id="${escapeHtml(o.id)}">Suspend</button>` : ''}
      ${o.status !== 'closed' ? `<button type="button" class="btn btn-secondary btn-sm" data-moderate="close" data-listing-id="${escapeHtml(o.id)}">Close</button>` : ''}
      ${['suspended', 'closed', 'rejected'].includes(o.status || '') ? `<button type="button" class="btn btn-secondary btn-sm" data-moderate="restore" data-listing-id="${escapeHtml(o.id)}">Restore</button>` : ''}
      <button type="button" class="btn btn-danger btn-sm" data-del-opp="${escapeHtml(o.id)}">Delete</button>
    </div></div>`;
  };

  const innerHtml = `
    <div class="page-header"><div>
      <h1 class="page-title">Manage Opportunities</h1>
      <p class="page-subtitle">Organisation verification and first-listing approval are separate decisions. Verification alone never unlocks direct publishing.</p>
    </div></div>
    <section class="card" style="margin-bottom:18px;">
      <h2 class="section-heading">Pending organisation verification (${pendingOrgs.length})</h2>
      ${pendingOrgs.length === 0
        ? renderEmptyState({ title: 'No organisations awaiting verification', message: 'New employer registrations will appear here.' })
        : `<div class="divider-list">${pendingOrgs.map(orgRow).join('')}</div>`}
    </section>
    <section class="card" style="margin-bottom:18px;">
      <h2 class="section-heading">Listings awaiting review (${pendingListings.length})</h2>
      ${pendingListings.length === 0
        ? renderEmptyState({ title: 'No listings awaiting review', message: 'First listings from verified organisations will appear here.' })
        : `<div class="divider-list">${pendingListings.map(listingRow).join('')}</div>`}
    </section>
    <section class="card" style="margin-bottom:18px;">
      <h2 class="section-heading">All organisations (${organisations.length})</h2>
      ${organisations.length === 0
        ? renderEmptyState({ title: 'No organisations registered', message: 'Employers register at /employer/register.' })
        : `<div class="divider-list">${organisations.map(orgRow).join('')}</div>`}
    </section>
    <div class="lab-split">
      <section class="card">
        <h2 class="section-heading">All listings (${opportunities.length})</h2>
        ${opportunities.length === 0
          ? renderEmptyState({ title: 'No opportunities yet', message: 'Use the form to add a legacy admin-managed listing.' })
          : `<div class="divider-list">${opportunities.map(listingRow).join('')}</div>`}
      </section>
      <aside class="card-workspace">
        <h2 style="font-size:1.05rem;margin-bottom:12px;">Add legacy admin-managed opportunity</h2>
        <form id="admin-opp-form" class="form-stack">
          <div class="field"><label class="field-label" for="opp-title">Role title</label>
            <input class="input" id="opp-title" name="title" required maxlength="200" /></div>
          <div class="field"><label class="field-label" for="opp-org">Organization</label>
            <input class="input" id="opp-org" name="organization" required maxlength="200" /></div>
          <div class="lab-grid-2">
            <div class="field"><label class="field-label" for="opp-type">Type</label>
              <select class="select" id="opp-type" name="opportunityType">
                ${TYPES.map((t) => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join('')}
              </select></div>
            <div class="field"><label class="field-label" for="opp-mode">Work mode</label>
              <select class="select" id="opp-mode" name="workMode">
                ${MODES.map((m) => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join('')}
              </select></div>
          </div>
          <div class="field"><label class="field-label" for="opp-loc">Location</label>
            <input class="input" id="opp-loc" name="location" value="Remote" required maxlength="200" /></div>
          <div class="field"><span class="field-label">Required skills</span>
            <div style="display:flex;flex-direction:column;gap:6px;">
              ${skills.map((s) => `<label style="display:flex;align-items:center;gap:8px;font-size:13px;">
                <input type="checkbox" name="reqSkills" value="${escapeHtml(s.slug)}" />
                <span>${escapeHtml(s.title)}</span></label>`).join('')}
            </div></div>
          <div class="field"><label class="field-label" for="opp-summary">Summary</label>
            <textarea class="textarea" id="opp-summary" name="summary" style="min-height:76px;" required maxlength="2000"></textarea></div>
          <div class="field"><label class="field-label" for="opp-apply-url">Original listing URL</label>
            <input class="input" id="opp-apply-url" name="applyUrl" type="url" placeholder="https://careers.organization.example/role" /></div>
          <div class="lab-grid-2">
            <div class="field"><label class="field-label" for="opp-comp">Compensation</label>
              <input class="input" id="opp-comp" name="compensation" maxlength="200" /></div>
            <div class="field"><label class="field-label" for="opp-dur">Duration</label>
              <input class="input" id="opp-dur" name="duration" maxlength="200" /></div>
          </div>
          <div class="field"><label class="field-label" for="opp-deadline">Application deadline</label>
            <input class="input" id="opp-deadline" name="applicationDeadline" type="date" /></div>
          <button type="submit" class="btn btn-primary btn-sm">Publish opportunity</button>
        </form>
      </aside>
    </div>`;

  return {
    html: renderAdminLayout({ currentPath, innerHtml }),
    /** @param {HTMLElement} root */
    bind(root) {
      /**
       * Read an input from the same row as the clicked button. Pending
       * organisations/listings render in both the pending section and the
       * "all" section, so a root-wide lookup would read the first copy
       * and silently drop feedback typed into the second.
       * @param {HTMLElement} btn @param {string} attr @param {string} id
       */
      const inputValue = (btn, attr, id) => {
        const scope = btn.closest('.divider-row') || root;
        const el = /** @type {HTMLInputElement | null} */ (
          scope.querySelector(`[${attr}="${CSS.escape(id)}"]`)
        );
        return el?.value.trim() || null;
      };
      /**
       * @param {HTMLButtonElement} btn
       * @param {() => Promise<unknown>} fn
       * @param {string} done
       */
      const run = async (btn, fn, done) => {
        if (btn.disabled) return;
        btn.disabled = true;
        try {
          await fn();
          showToast(done, 'success');
          rerender({ silent: true });
        } catch (err) {
          btn.disabled = false;
          showToast(err instanceof Error ? err.message : 'Action failed.', 'error');
        }
      };
      root.querySelectorAll('[data-org-action]').forEach((node) => {
        const btn = /** @type {HTMLButtonElement} */ (node);
        btn.addEventListener('click', () => {
          const action = btn.dataset.orgAction || '';
          const id = btn.dataset.orgId || '';
          if (['reject', 'suspend'].includes(action)
              && !window.confirm(`${action === 'reject' ? 'Reject' : 'Suspend'} this organisation?`)) return;
          run(btn, () => adminSetOrganisationVerification(id, action, {
            notes: inputValue(btn, 'data-org-notes', id),
            feedback: inputValue(btn, 'data-org-feedback', id),
          }), `Organisation ${action} complete.`);
        });
      });
      root.querySelectorAll('[data-approve-listing]').forEach((node) => {
        const btn = /** @type {HTMLButtonElement} */ (node);
        btn.addEventListener('click', () => {
          const id = btn.dataset.approveListing || '';
          run(btn, () => adminApproveFirstListing(id, inputValue(btn, 'data-listing-feedback', id)),
            'Listing approved and published; direct publishing unlocked.');
        });
      });
      root.querySelectorAll('[data-reject-listing]').forEach((node) => {
        const btn = /** @type {HTMLButtonElement} */ (node);
        btn.addEventListener('click', () => {
          const id = btn.dataset.rejectListing || '';
          const feedback = inputValue(btn, 'data-listing-feedback', id);
          if (!feedback) { showToast('Enter employer feedback before rejecting.', 'error'); return; }
          run(btn, () => adminRejectListing(id, feedback, inputValue(btn, 'data-listing-internal', id)),
            'Listing rejected. Direct publishing remains locked.');
        });
      });
      root.querySelectorAll('[data-moderate]').forEach((node) => {
        const btn = /** @type {HTMLButtonElement} */ (node);
        btn.addEventListener('click', () => {
          const id = btn.dataset.listingId || '';
          run(btn, () => adminModerateListing(id, btn.dataset.moderate || '', {
            feedback: inputValue(btn, 'data-listing-feedback', id) || undefined,
            internalNotes: inputValue(btn, 'data-listing-internal', id) || undefined,
          }), 'Listing updated.');
        });
      });
      root.querySelectorAll('[data-del-opp]').forEach((node) => {
        const btn = /** @type {HTMLButtonElement} */ (node);
        btn.addEventListener('click', () => {
          if (!window.confirm('Permanently delete this listing? Prefer Close to keep history.')) return;
          run(btn, () => adminDeleteOpportunity(btn.dataset.delOpp || ''), 'Opportunity removed.');
        });
      });
      root.querySelector('#admin-opp-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const form = /** @type {HTMLFormElement} */ (e.currentTarget);
        const submitBtn = /** @type {HTMLButtonElement | null} */ (form.querySelector('button[type="submit"]'));
        if (submitBtn?.disabled) return;
        if (submitBtn) submitBtn.disabled = true;
        try {
          const fd = new FormData(form);
          const deadline = String(fd.get('applicationDeadline') || '');
          await adminUpsertOpportunity({
            title: String(fd.get('title')),
            organization: String(fd.get('organization')),
            opportunityType: String(fd.get('opportunityType')),
            workMode: String(fd.get('workMode')),
            location: String(fd.get('location')),
            summary: String(fd.get('summary')),
            compensation: String(fd.get('compensation') || '').trim() || null,
            duration: String(fd.get('duration') || '').trim() || null,
            applicationDeadline: deadline ? new Date(`${deadline}T23:59:59Z`).toISOString() : null,
            otherInfo: {
              compensation: String(fd.get('compensation') || '').trim() || undefined,
              duration: String(fd.get('duration') || '').trim() || undefined,
              schedule: String(fd.get('workMode')),
              deadline: deadline || undefined,
            },
            applyUrl: String(fd.get('applyUrl') || '').trim(),
            requiredSkillSlugs: fd.getAll('reqSkills').map(String),
          });
          showToast('Opportunity published.', 'success');
          rerender({ silent: true });
        } catch (err) {
          if (submitBtn) submitBtn.disabled = false;
          showToast(err instanceof Error ? err.message : 'Unable to publish opportunity.', 'error');
        }
      });
    },
  };
}
