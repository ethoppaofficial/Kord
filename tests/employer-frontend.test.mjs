import test from 'node:test';
import assert from 'node:assert/strict';
import { validateOrganisationForm, validateOpportunityForm } from '../src/lib/validators.js';
import { normaliseRequiredSkills } from '../src/lib/repositories/employerOpportunityRepository.js';
import {
  listOpportunities,
  listRankedOpportunities,
} from '../src/lib/repositories/opportunityRepository.js';
import {
  organisationStatusMessage,
  listingStatusMessage,
} from '../src/pages/employer/EmployerPages.js';
import { renderOpportunityCard } from '../src/components/Common.js';

/** Minimal thenable Supabase stub keyed by table name.
 * @param {Record<string, unknown[]>} tables */
function stubClient(tables) {
  return {
    /** @param {string} table */
    from(table) {
      const rows = tables[table] || [];
      const chain = {
        select: () => chain,
        order: () => chain,
        eq: () => chain,
        /** @param {(v: { data: unknown[]; error: null }) => void} resolve */
        then: (resolve) => resolve({ data: rows, error: null }),
      };
      return chain;
    },
    rpc: async () => ({ data: null, error: null }),
  };
}

const EMPLOYER_ROW = {
  id: 'opp-1', title: 'Junior Developer', organization: 'Acme Hiring Ltd',
  opportunity_type: 'Junior Role', work_mode: 'Remote', location: 'Remote',
  summary: 'Build things', about_role: 'About', responsibilities: [],
  requirements: [], required_skills: [{ slug: 'web-development', neededLevel: 'practising' }],
  required_skill_slugs: ['web-development'], other_info: {}, org_tips: {},
  is_sample: false, apply_url: 'https://acme.example/apply',
  created_at: '2026-12-23T00:00:00Z', organisation_id: 'org-1',
  status: 'published', published_at: '2026-12-23T00:00:00Z', expires_at: null,
  compensation: '£30,000 / year', duration: 'Permanent',
  application_deadline: null, organisation_slug: 'acme-hiring-ltd',
  organisation_logo_url: null, organisation_website_url: 'https://acme.example',
  organisation_country: 'United Kingdom',
};

test('organisation + opportunity validators mirror DB rules', () => {
  assert.equal(validateOrganisationForm({
    name: 'Acme', websiteUrl: 'https://acme.example',
    contactEmail: 'jobs@acme.example', country: 'UK', description: '',
  }).valid, true);
  assert.equal(validateOrganisationForm({
    name: 'A', websiteUrl: 'javascript:alert(1)', contactEmail: 'nope',
  }).valid, false);
  assert.equal(validateOrganisationForm({
    name: 'Acme', websiteUrl: 'https://acme.example',
    contactEmail: 'jobs@acme.example', logoUrl: 'http://acme.example/logo.png',
  }).valid, false, 'logo must be https');

  const base = {
    title: 'Junior Developer', opportunityType: 'Junior Role', workMode: 'Remote',
    summary: 'Build', requiredSkillSlugs: ['web-development'],
  };
  assert.equal(validateOpportunityForm({ ...base, applyUrl: '' }).valid, true, 'draft may omit URL');
  assert.equal(validateOpportunityForm({ ...base, applyUrl: '' }, { requireApplyUrl: true }).valid, false);
  assert.equal(validateOpportunityForm(
    { ...base, applyUrl: 'javascript:alert(1)' }, { requireApplyUrl: true }).valid, false);
  assert.equal(validateOpportunityForm(
    { ...base, applyUrl: 'http://acme.example/apply' }, { requireApplyUrl: true }).valid, false,
    'submit/publish requires https');
  assert.equal(validateOpportunityForm(
    { ...base, applyUrl: 'https://acme.example/apply' }, { requireApplyUrl: true }).valid, true);
  assert.equal(validateOpportunityForm({ ...base, opportunityType: 'CEO' }).valid, false);
});

test('required skills preserve neededLevel per slug', () => {
  const { requiredSkills, requiredSkillSlugs } = normaliseRequiredSkills(
    [{ slug: 'web-development', neededLevel: 'verified' }, { slug: 'graphic-design', neededLevel: 'bogus' }],
    ['web-development', 'active-listening']
  );
  assert.deepEqual(requiredSkillSlugs, ['web-development', 'graphic-design', 'active-listening']);
  assert.equal(requiredSkills[0].neededLevel, 'verified');
  assert.equal(requiredSkills[1].neededLevel, 'practising');
  assert.equal(requiredSkills[2].neededLevel, 'practising');
});

test('learner list maps public view, filters non-published/expired, keeps sample flag', async () => {
  const client = stubClient({
    public_opportunities: [
      EMPLOYER_ROW,
      { ...EMPLOYER_ROW, id: 'opp-2', status: 'pending_review' },
      { ...EMPLOYER_ROW, id: 'opp-3', expires_at: '2020-01-01T00:00:00Z' },
      { ...EMPLOYER_ROW, id: 'opp-4', is_sample: true, organisation_id: null },
    ],
  });
  const list = await listOpportunities(/** @type {never} */ (client));
  assert.deepEqual(list.map((o) => o.id), ['opp-1', 'opp-4']);
  assert.equal(list[0].compensation, '£30,000 / year');
  assert.equal(list[0].organisationSlug, 'acme-hiring-ltd');
  assert.equal(list[1].isSample, true);
  const card = renderOpportunityCard(list[1]);
  assert.match(card, /Sample/);
});

test('skill-match ranking unchanged for employer listings (0.7 level + 0.3 evidence)', async () => {
  const client = stubClient({
    public_opportunities: [EMPLOYER_ROW],
    skills: [{
      id: 'skill-1', slug: 'web-development', title: 'Web Development',
      category: 'Technology', level: 'Beginner', summary: '', publication_status: 'published',
    }],
    courses: [],
    course_skills: [],
    user_skills: [{ id: 'us-1', user_id: 'user-1', skill_id: 'skill-1', level: 'verified', updated_at: null }],
    quiz_attempts: [],
    submissions: [],
  });
  const ranked = await listRankedOpportunities('user-1', /** @type {never} */ (client));
  assert.equal(ranked.length, 1);
  // verified weight 1.0 * 0.7 = 70, no evidence -> 70%.
  assert.equal(ranked[0].matchPercent, 70);
  assert.equal(ranked[0].matchedSkills[0].slug, 'web-development');
});

test('status messages are honest and never expose private notes', () => {
  const pending = organisationStatusMessage(
    /** @type {never} */ ({ verificationStatus: 'pending', verificationNotes: 'SECRET' }));
  assert.match(pending, /not verification/);
  assert.doesNotMatch(pending, /SECRET/);
  const verifiedLocked = organisationStatusMessage(
    /** @type {never} */ ({ verificationStatus: 'verified', directPublishingUnlocked: false }));
  assert.match(verifiedLocked, /not unlocked yet/);
  const rejected = listingStatusMessage(
    /** @type {never} */ ({ status: 'rejected', reviewNotes: 'Add salary', internalReviewNotes: 'SECRET' }));
  assert.match(rejected, /Add salary/);
  assert.doesNotMatch(rejected, /SECRET/);
  assert.match(listingStatusMessage(/** @type {never} */ ({ status: 'pending_review' })),
    /not visible to learners/);
});

test('admin can view full employer profile before verifying', async () => {
  const fs = await import('node:fs');
  const page = fs.readFileSync(new URL('../src/pages/admin/AdminOpportunitiesPage.js', import.meta.url), 'utf8');
  assert.match(page, /View employer profile/);
  assert.match(page, /orgProfileDetail\(org\)/);
  for (const field of ['ownerName', 'logoUrl', 'createdAt', 'members', 'listings', 'verificationNotes']) {
    assert.ok(page.includes(field), `profile detail shows ${field}`);
  }
  const migration = fs.readFileSync(
    new URL('../supabase/migrations/20261223000020_admin_organisation_profile_detail.sql', import.meta.url), 'utf8');
  assert.match(migration, /'ownerName'/);
  assert.match(migration, /'members'/);
  assert.match(migration, /'listings'/);
  assert.match(migration, /is_admin\(\)/);
});

test('employer portal hidden from learner nav, discreet footer link remains', async () => {
  const { renderAppLayout } = await import('../src/components/AppLayout.js');
  const learner = renderAppLayout({
    session: /** @type {never} */ ({ user: { role: 'learner', fullName: 'Test Learner', email: 't@example.com' } }),
    currentPath: '/dashboard',
    contentHtml: '<p>hi</p>',
  });
  const nav = learner.match(/<nav class="header-nav"[\s\S]*?<\/nav>/)?.[0] || '';
  assert.doesNotMatch(nav, /\/employer/);
  const mobile = learner.match(/mobile-bottom-nav[\s\S]*?<\/nav>/)?.[0] || '';
  assert.doesNotMatch(mobile, /\/employer/);
  assert.match(learner, /href="\/employer"[^>]*>For employers</);
  const admin = renderAppLayout({
    session: /** @type {never} */ ({ user: { role: 'admin', fullName: 'Admin', email: 'a@example.com' } }),
    currentPath: '/admin',
    contentHtml: '<p>hi</p>',
  });
  assert.doesNotMatch(admin, />For employers</);
});
