import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSupabasePglite,
  applyAllMigrations,
  asActor,
  createAuthUser,
} from './helpers/pgliteDb.mjs';

/** @typedef {import('./helpers/pgliteDb.mjs').PGliteInstance} PGliteInstance */

const INSERT_OPP = `insert into public.opportunities
  (title, organization, opportunity_type, work_mode, location, summary, about_role,
   responsibilities, requirements, required_skills, required_skill_slugs,
   other_info, org_tips, apply_url, organisation_id, status, compensation)
  values ($1, 'Spoofed Name Ltd', 'Internship', 'Remote', 'Remote', 'Summary text',
   'About', '[]'::jsonb, '[]'::jsonb,
   '[{"slug":"web-development","neededLevel":"demonstrated"}]'::jsonb,
   '["web-development"]'::jsonb, '{}'::jsonb, '{}'::jsonb, $2, $3::uuid, $4, '£1,000 / month')
  returning id, status, organization, is_sample`;

/**
 * @param {PGliteInstance} db
 * @param {{ role?: string; userId?: string | null; aal?: string }} actor
 * @param {string} sql
 * @param {unknown[]} [params]
 */
async function mustFail(db, actor, sql, params = []) {
  await assert.rejects(
    asActor(db, actor, async (tx) => tx.query(sql, params)),
    /.+/,
    `expected failure: ${sql.slice(0, 80)}`
  );
}

test('employer hybrid publishing policy is database-enforced (acceptance matrix)', async () => {
  const db = await createSupabasePglite();
  await applyAllMigrations(db);

  const admin = /** @type {{ id: string }} */ (await createAuthUser(db, { email: 'admin@kord.test', role: 'admin' }));
  const owner = /** @type {{ id: string }} */ (await createAuthUser(db, { email: 'owner@acme.test' }));
  const recruiter = /** @type {{ id: string }} */ (await createAuthUser(db, { email: 'recruiter@acme.test' }));
  const editor = /** @type {{ id: string }} */ (await createAuthUser(db, { email: 'editor@acme.test' }));
  const learner = /** @type {{ id: string }} */ (await createAuthUser(db, { email: 'learner@kord.test' }));
  const outsider = /** @type {{ id: string }} */ (await createAuthUser(db, { email: 'owner@other.test' }));
  const asAdmin = { userId: admin.id, aal: 'aal2' };
  const asAdminAal1 = { userId: admin.id, aal: 'aal1' };
  const asOwner = { userId: owner.id };
  const asRecruiter = { userId: recruiter.id };
  const asEditor = { userId: editor.id };
  const asLearner = { userId: learner.id };
  const asOutsider = { userId: outsider.id };
  const asAnon = { role: 'anon', userId: null };

  // Registration creates pending org + owner atomically; no self-verify.
  const reg = await asActor(db, asOwner, async (tx) =>
    (await tx.query(
      `select public.register_organisation('Acme Hiring Ltd','https://acme.example','jobs@acme.example','United Kingdom','We hire.') as r`
    )).rows[0].r
  );
  const orgId = /** @type {{ id: string }} */ (reg).id;
  assert.equal(reg.verificationStatus, 'pending');
  assert.equal(reg.slug, 'acme-hiring-ltd');
  await mustFail(db, asOwner,
    `update public.organisations set verification_status='verified' where id=$1::uuid`, [orgId]);
  await mustFail(db, asOwner,
    `update public.organisation_members set member_role='owner' where user_id=$1::uuid`, [recruiter.id]);

  // Team: owner adds recruiter + editor via RPC.
  for (const [user, role] of /** @type {Array<[{ id: string }, string]>} */ ([[recruiter, 'recruiter'], [editor, 'editor']])) {
    await asActor(db, asOwner, async (tx) =>
      tx.query(`select public.manage_organisation_member($1::uuid,$2::uuid,$3,'active')`,
        [orgId, user.id, role]));
  }
  // Self-promotion / self-reactivation denied (direct API).
  await mustFail(db, asEditor,
    `update public.organisation_members set member_role='owner' where user_id=$1::uuid`, [editor.id]);
  await mustFail(db, asEditor,
    `select public.manage_organisation_member($1::uuid,$2::uuid,'owner','active')`, [orgId, editor.id]);

  // Pending org: draft allowed, submit + publish denied.
  const draft = await asActor(db, asOwner, async (tx) =>
    (await tx.query(INSERT_OPP, ['First Role', 'https://acme.example/apply', orgId, 'draft'])).rows[0]);
  assert.equal(draft.organization, 'Acme Hiring Ltd', 'display snapshot forced from org record');
  assert.equal(draft.is_sample, false);
  await mustFail(db, asOwner, `select public.submit_opportunity_for_review($1::uuid)`, [draft.id]);
  await mustFail(db, asOwner, `select public.publish_opportunity($1::uuid)`, [draft.id]);
  await mustFail(db, asOwner,
    `update public.opportunities set status='published' where id=$1::uuid`, [draft.id]);

  // Admin at aal1 cannot verify (AAL2 guard); aal2 admin can. Verification
  // alone must NOT unlock direct publishing.
  await mustFail(db, asAdminAal1,
    `select public.admin_set_organisation_verification($1::uuid,'verify','checked website',null)`, [orgId]);
  await asActor(db, asAdmin, async (tx) =>
    tx.query(`select public.admin_set_organisation_verification($1::uuid,'verify','checked website','Welcome')`, [orgId]));
  const orgAfterVerify = await asActor(db, asOwner, async (tx) =>
    (await tx.query(`select public.get_my_organisations() as r`)).rows[0].r[0]);
  assert.equal(orgAfterVerify.verificationStatus, 'verified');
  assert.equal(orgAfterVerify.directPublishingUnlocked, false);
  assert.equal(orgAfterVerify.verificationNotes, undefined, 'private notes never returned to employer');
  await mustFail(db, asOwner, `select public.publish_opportunity($1::uuid)`, [draft.id]);

  // Editor cannot submit; owner submits -> pending_review, invisible publicly.
  await mustFail(db, asEditor, `select public.submit_opportunity_for_review($1::uuid)`, [draft.id]);
  await asActor(db, asOwner, async (tx) =>
    tx.query(`select public.submit_opportunity_for_review($1::uuid)`, [draft.id]));
  for (const actor of [asAnon, asLearner]) {
    const seen = await asActor(db, actor, async (tx) =>
      (await tx.query(`select count(*)::int n from public.public_opportunities where id=$1::uuid`, [draft.id])).rows[0].n);
    assert.equal(seen, 0, 'pending listing invisible to anon/learner');
    const direct = await asActor(db, actor, async (tx) =>
      (await tx.query(`select count(*)::int n from public.opportunities where id=$1::uuid`, [draft.id])).rows[0].n);
    assert.equal(direct, 0, 'pending listing invisible via direct table read');
  }

  // Rejection: stays locked, employer sees feedback, can resubmit.
  await asActor(db, asAdmin, async (tx) =>
    tx.query(`select public.admin_reject_listing($1::uuid,'Add salary band please','internal: thin brief')`, [draft.id]));
  const mine = await asActor(db, asOwner, async (tx) =>
    (await tx.query(`select public.list_my_opportunities($1::uuid) as r`, [orgId])).rows[0].r);
  assert.equal(mine[0].status, 'rejected');
  assert.equal(mine[0].reviewNotes, 'Add salary band please');
  assert.equal(mine[0].internalReviewNotes, undefined);
  await mustFail(db, asOwner, `select public.publish_opportunity($1::uuid)`, [draft.id]);
  await asActor(db, asOwner, async (tx) =>
    tx.query(`select public.submit_opportunity_for_review($1::uuid)`, [draft.id]));

  // Approval publishes + unlocks atomically; second approval rejected.
  const approved = await asActor(db, asAdmin, async (tx) =>
    (await tx.query(`select public.admin_approve_first_listing($1::uuid,null) as r`, [draft.id])).rows[0].r);
  assert.equal(approved.status, 'published');
  assert.ok(approved.firstListingApprovedAt);
  await mustFail(db, asAdmin, `select public.admin_approve_first_listing($1::uuid,null)`, [draft.id]);
  const publicCount = await asActor(db, asAnon, async (tx) =>
    (await tx.query(`select count(*)::int n from public.public_opportunities where id=$1::uuid`, [draft.id])).rows[0].n);
  assert.equal(publicCount, 1);

  // Eligible recruiter direct-publishes; editor cannot; duplicate live
  // title blocked; unsafe URL blocked.
  const second = await asActor(db, asRecruiter, async (tx) =>
    (await tx.query(INSERT_OPP, ['Second Role', 'https://acme.example/apply2', orgId, 'published'])).rows[0]);
  assert.equal(second.status, 'published');
  await mustFail(db, asEditor,
    INSERT_OPP, ['Editor Role', 'https://acme.example/x', orgId, 'published']);
  await mustFail(db, asRecruiter,
    INSERT_OPP, ['Second Role', 'https://acme.example/dup', orgId, 'draft']);
  await mustFail(db, asRecruiter,
    INSERT_OPP, ['Unsafe Role', 'javascript:alert(1)', orgId, 'draft']);
  await mustFail(db, asRecruiter,
    INSERT_OPP, ['Http Role', 'http://acme.example/x', orgId, 'published']);

  // Cross-org edit denied (0 rows), organisation_id change denied.
  const cross = await asActor(db, asOutsider, async (tx) =>
    tx.query(`update public.opportunities set title='Hijacked' where id=$1::uuid`, [second.id]));
  assert.equal(cross.affectedRows ?? 0, 0);
  const otherReg = await asActor(db, asOutsider, async (tx) =>
    (await tx.query(
      `select public.register_organisation('Other Co','https://other.example','a@other.example','Ghana','') as r`
    )).rows[0].r);
  await mustFail(db, asOwner,
    `update public.opportunities set organisation_id=$1::uuid where id=$2::uuid`,
    [/** @type {{ id: string }} */ (otherReg).id, second.id]);

  // Private columns are not selectable by anon/learner/employer directly.
  await mustFail(db, asAnon, `select review_notes from public.opportunities limit 1`);
  await mustFail(db, asLearner, `select internal_review_notes from public.opportunities limit 1`);
  await mustFail(db, asLearner, `select contact_email from public.organisations limit 1`);
  await mustFail(db, asOwner, `select verification_notes from public.organisations limit 1`);
  await mustFail(db, asLearner,
    `select public.record_admin_audit_log('forged','opportunities','x',null,null)`);

  // Expiry hides a published listing from the public view.
  const expiring = await asActor(db, asRecruiter, async (tx) =>
    (await tx.query(INSERT_OPP, ['Expiring Role', 'https://acme.example/e', orgId, 'published'])).rows[0]);
  await db.query(`update public.opportunities set expires_at = now() - interval '1 day' where id=$1::uuid`, [expiring.id]);
  const expiredSeen = await asActor(db, asAnon, async (tx) =>
    (await tx.query(`select count(*)::int n from public.public_opportunities where id=$1::uuid`, [expiring.id])).rows[0].n);
  assert.equal(expiredSeen, 0);

  // Admin suspends a listing -> hidden; restore -> published again.
  await asActor(db, asAdmin, async (tx) =>
    tx.query(`select public.admin_moderate_listing($1::uuid,'suspend','Paused by Kord',null)`, [second.id]));
  let seen = await asActor(db, asLearner, async (tx) =>
    (await tx.query(`select count(*)::int n from public.public_opportunities where id=$1::uuid`, [second.id])).rows[0].n);
  assert.equal(seen, 0);
  await mustFail(db, asOwner,
    `update public.opportunities set title='Sneaky' where id=$1::uuid`, [second.id]);
  await asActor(db, asAdmin, async (tx) =>
    tx.query(`select public.admin_moderate_listing($1::uuid,'restore',null,null)`, [second.id]));

  // Close one listing, then suspend org: publish denied + all hidden.
  await asActor(db, asOwner, async (tx) =>
    tx.query(`select public.close_opportunity($1::uuid)`, [second.id]));
  await asActor(db, asAdmin, async (tx) =>
    tx.query(`select public.admin_set_organisation_verification($1::uuid,'suspend','investigate','Suspended pending review')`, [orgId]));
  seen = await asActor(db, asAnon, async (tx) =>
    (await tx.query(`select count(*)::int n from public.public_opportunities where organisation_id=$1::uuid`, [orgId])).rows[0].n);
  assert.equal(seen, 0, 'suspended org listings hidden');
  await mustFail(db, asRecruiter,
    INSERT_OPP, ['While Suspended', 'https://acme.example/s', orgId, 'published']);
  // Restore: still-published first listing returns; closed stays closed.
  await asActor(db, asAdmin, async (tx) =>
    tx.query(`select public.admin_set_organisation_verification($1::uuid,'restore',null,null)`, [orgId]));
  const afterRestore = await db.query(
    `select id, status from public.opportunities where organisation_id=$1::uuid order by created_at`, [orgId]);
  assert.equal(afterRestore.rows.find((r) => r.id === draft.id).status, 'published');
  assert.equal(afterRestore.rows.find((r) => r.id === second.id).status, 'closed');
  seen = await asActor(db, asAnon, async (tx) =>
    (await tx.query(`select count(*)::int n from public.public_opportunities where id=$1::uuid`, [draft.id])).rows[0].n);
  assert.equal(seen, 1);

  // Legacy admin flow: upsert preserves neededLevel, visible, sample-safe.
  const legacy = await asActor(db, asAdmin, async (tx) =>
    (await tx.query(`select public.admin_upsert_opportunity($1::jsonb) as r`, [JSON.stringify({
      title: 'Legacy Admin Role', organization: 'Kord Partner', opportunityType: 'Project',
      workMode: 'Remote', location: 'Remote', summary: 'Legacy summary',
      requiredSkills: [{ slug: 'web-development', neededLevel: 'verified' }],
      requiredSkillSlugs: ['web-development'], applyUrl: 'https://partner.example/apply',
    })])).rows[0].r);
  assert.equal(legacy.status, 'published');
  const legacyRow = await db.query(
    `select required_skills, organisation_id, is_sample from public.opportunities where id=$1::uuid`, [legacy.id]);
  assert.equal(legacyRow.rows[0].required_skills[0].neededLevel, 'verified');
  assert.equal(legacyRow.rows[0].organisation_id, null);
  assert.equal(legacyRow.rows[0].is_sample, false);
  await mustFail(db, asLearner,
    `select public.admin_upsert_opportunity('{"title":"x"}'::jsonb)`);

  // Membership revocation = immediate access loss.
  await asActor(db, asOwner, async (tx) =>
    tx.query(`select public.manage_organisation_member($1::uuid,$2::uuid,'recruiter','revoked')`,
      [orgId, recruiter.id]));
  await mustFail(db, asRecruiter,
    INSERT_OPP, ['After Revoke', 'https://acme.example/r', orgId, 'draft']);
  await mustFail(db, asRecruiter, `select public.list_my_opportunities($1::uuid)`, [orgId]);

  // Audit: named actions present, typo gone, employer actor recorded.
  const audit = await db.query(
    `select action, actor_role from public.admin_audit_logs
     where target_table in ('organisations','organisation_members','opportunities')`);
  const actions = new Set(audit.rows.map((r) => r.action));
  for (const expected of [
    'organisation_registered', 'organisation_verified', 'organisation_suspended',
    'organisation_restored', 'organisation_direct_publishing_unlocked',
    'organisation_member_created', 'organisation_member_revoked',
    'opportunity_created', 'opportunity_submitted_for_review',
    'opportunity_rejected', 'opportunity_approved', 'opportunity_direct_published',
    'opportunity_closed', 'opportunity_suspended',
  ]) assert.ok(actions.has(expected), `missing audit action ${expected}`);
  assert.ok(![...actions].some((a) => a.includes('insertd')), 'insertd typo must be gone');
  assert.ok(audit.rows.some((r) => r.actor_role === 'employer'));

  await db.close();
});
