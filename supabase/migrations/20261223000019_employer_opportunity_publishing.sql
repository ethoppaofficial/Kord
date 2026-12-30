-- Supabase migration (applied in filename order; do not edit after applying): 20261223000019_employer_opportunity_publishing.sql.
-- Full documentation: docs/codebase/04-DATABASE-SUPABASE.md
-- Employer Opportunity Publishing (phases 1-2: data model + security)
-- Approved 2026-12-23. Hybrid policy: verification alone never unlocks
-- direct publishing; an admin-approved first listing atomically publishes
-- and sets organisations.first_listing_approved_at. Membership model only:
-- no global employer profile role. Legacy listings (organisation_id IS
-- NULL) stay admin-managed and learner-visible while published/unexpired.
-- Snapshot taken before applying: schema employer_publishing_backup_20261223
-- (deny-all). Additive only; no existing rows deleted or reassigned.

-- ---------------------------------------------------------------------------
-- 0. Guard: live is_admin() requires AAL2 + active admin (applied live
--    2026-12-22, not reproduced by earlier repo migrations). Restate it
--    exactly so repo and live converge and it can never regress to aal1.
-- ---------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'
     and exists (
       select 1 from public.profiles
       where id = auth.uid() and role = 'admin' and account_status = 'active'
     );
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 1. Organisations + memberships
-- ---------------------------------------------------------------------------
create table if not exists public.organisations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 160),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 120),
  description text not null default '' check (length(description) <= 4000),
  website_url text not null check (
    length(website_url) <= 2048 and website_url ~ '^https?://[^[:space:]<>"'']+$'
  ),
  logo_url text check (
    logo_url is null or (length(logo_url) <= 2048 and logo_url ~ '^https://[^[:space:]<>"'']+$')
  ),
  contact_email text not null check (
    length(contact_email) <= 320 and contact_email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  ),
  country text not null default '' check (length(country) <= 120),
  verification_status text not null default 'pending'
    check (verification_status in ('pending', 'verified', 'rejected', 'suspended')),
  -- Private: admin-only. Never granted to anon/authenticated columns,
  -- never in the public view, never returned to employers.
  verification_notes text check (verification_notes is null or length(verification_notes) <= 4000),
  -- Employer-visible feedback (e.g. rejection reason). Not internal notes.
  verification_feedback text check (verification_feedback is null or length(verification_feedback) <= 2000),
  verified_at timestamptz,
  verified_by uuid references public.profiles(id) on delete set null,
  first_listing_approved_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists organisations_verification_status_idx
  on public.organisations (verification_status, created_at desc);
create index if not exists organisations_created_by_idx
  on public.organisations (created_by);

create table if not exists public.organisation_members (
  id uuid primary key default gen_random_uuid(),
  -- RESTRICT both sides: membership/opportunity history is never
  -- cascade-deleted when an organisation or profile is removed.
  organisation_id uuid not null references public.organisations(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete restrict,
  member_role text not null default 'editor'
    check (member_role in ('owner', 'recruiter', 'editor')),
  membership_status text not null default 'active'
    check (membership_status in ('active', 'invited', 'revoked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- One live (non-revoked) membership per user per organisation; revoked
-- rows are kept for history and a fresh row may be created later by an
-- owner/admin (never self-reactivation: no direct write grants at all).
create unique index if not exists organisation_members_live_unique
  on public.organisation_members (organisation_id, user_id)
  where membership_status <> 'revoked';
create index if not exists organisation_members_user_idx
  on public.organisation_members (user_id, membership_status);
create index if not exists organisation_members_org_idx
  on public.organisation_members (organisation_id, membership_status);

-- ---------------------------------------------------------------------------
-- 2. Extend opportunities (additive). organisation_id NULL = legacy
--    admin-managed listing. organization text stays a display snapshot.
-- ---------------------------------------------------------------------------
alter table public.opportunities
  add column if not exists organisation_id uuid references public.organisations(id) on delete restrict,
  add column if not exists created_by uuid references public.profiles(id) on delete set null,
  add column if not exists updated_by uuid references public.profiles(id) on delete set null,
  add column if not exists status text not null default 'draft',
  add column if not exists reviewed_by uuid references public.profiles(id) on delete set null,
  add column if not exists reviewed_at timestamptz,
  add column if not exists review_notes text,
  add column if not exists internal_review_notes text,
  add column if not exists published_at timestamptz,
  add column if not exists expires_at timestamptz,
  add column if not exists compensation text,
  add column if not exists duration text,
  add column if not exists application_deadline timestamptz,
  add column if not exists updated_at timestamptz not null default now();

-- Backfill: the 5 legacy/sample rows stay published and visible.
-- Idempotent: only rows still at the new-column default are touched.
update public.opportunities
set status = 'published',
    published_at = coalesce(published_at, created_at),
    compensation = coalesce(compensation, nullif(other_info->>'compensation', '')),
    duration = coalesce(duration, nullif(other_info->>'duration', '')),
    updated_at = coalesce(updated_at, created_at)
where organisation_id is null and status = 'draft' and published_at is null;

-- is_sample must no longer default true for new employer rows.
alter table public.opportunities alter column is_sample set default false;

-- Replace global UNIQUE(title, organization): it blocked repeat postings
-- and collided across same-name organisations. Duplicate *live* titles
-- are blocked per organisation instead (approved decision D6).
alter table public.opportunities
  drop constraint if exists opportunities_title_organization_key;
create unique index if not exists opportunities_org_live_title_unique
  on public.opportunities (organisation_id, lower(trim(title)))
  where organisation_id is not null and status in ('draft', 'pending_review', 'published');

create index if not exists opportunities_status_created_idx
  on public.opportunities (status, created_at desc);
create index if not exists opportunities_organisation_idx
  on public.opportunities (organisation_id, status);
create index if not exists opportunities_expires_idx
  on public.opportunities (expires_at) where expires_at is not null;

-- Validation helpers (immutable, used by CHECK constraints).
create or replace function public.jsonb_string_array_ok(p_value jsonb, p_max_items integer, p_max_len integer)
returns boolean language sql immutable set search_path = public as $$
  select jsonb_typeof(p_value) = 'array'
     and jsonb_array_length(p_value) <= p_max_items
     and not exists (
       select 1 from jsonb_array_elements(p_value) e
       where jsonb_typeof(e) <> 'string' or length(e #>> '{}') > p_max_len
     );
$$;
create or replace function public.required_skills_jsonb_ok(p_value jsonb)
returns boolean language sql immutable set search_path = public as $$
  select jsonb_typeof(p_value) = 'array'
     and jsonb_array_length(p_value) <= 20
     and not exists (
       select 1 from jsonb_array_elements(p_value) e
       where jsonb_typeof(e) <> 'object'
          or coalesce(e->>'slug', '') !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
          or coalesce(e->>'neededLevel', 'practising')
             not in ('declared', 'practising', 'demonstrated', 'verified')
     );
$$;
-- Pure validators; CHECK constraints evaluate as the writing role, so
-- writers need EXECUTE. They read no tables and leak nothing.
revoke all on function public.jsonb_string_array_ok(jsonb, integer, integer) from public;
revoke all on function public.required_skills_jsonb_ok(jsonb) from public;
grant execute on function public.jsonb_string_array_ok(jsonb, integer, integer) to anon, authenticated, service_role;
grant execute on function public.required_skills_jsonb_ok(jsonb) to anon, authenticated, service_role;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'opportunities_status_check') then
    alter table public.opportunities add constraint opportunities_status_check
      check (status in ('draft', 'pending_review', 'published', 'rejected', 'closed', 'suspended'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'opportunities_type_check') then
    alter table public.opportunities add constraint opportunities_type_check
      check (opportunity_type in ('Internship', 'Junior Role', 'Apprenticeship', 'Fellowship',
                                  'Project', 'Graduate Role', 'Full-time Role', 'Part-time Role',
                                  'Contract', 'Volunteer'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'opportunities_lengths_check') then
    alter table public.opportunities add constraint opportunities_lengths_check check (
      length(trim(title)) between 3 and 200
      and length(trim(organization)) between 1 and 200
      and length(location) <= 200
      and length(summary) <= 2000
      and length(about_role) <= 10000
      and (compensation is null or length(compensation) <= 200)
      and (duration is null or length(duration) <= 200)
      and (review_notes is null or length(review_notes) <= 2000)
      and (internal_review_notes is null or length(internal_review_notes) <= 4000)
    );
  end if;
  if not exists (select 1 from pg_constraint where conname = 'opportunities_apply_url_check') then
    alter table public.opportunities add constraint opportunities_apply_url_check check (
      apply_url = '' or (length(apply_url) <= 2048 and apply_url ~ '^https?://[^[:space:]<>"'']+$')
    );
  end if;
  if not exists (select 1 from pg_constraint where conname = 'opportunities_jsonb_shape_check') then
    alter table public.opportunities add constraint opportunities_jsonb_shape_check check (
      public.jsonb_string_array_ok(responsibilities, 30, 1000)
      and public.jsonb_string_array_ok(requirements, 30, 1000)
      and public.jsonb_string_array_ok(required_skill_slugs, 20, 120)
      and public.required_skills_jsonb_ok(required_skills)
      and jsonb_typeof(other_info) = 'object'
      and jsonb_typeof(org_tips) = 'object'
    );
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Membership helpers (SECURITY DEFINER, safe search_path, auth.uid()
--    only; EXECUTE restricted to authenticated/service_role).
-- ---------------------------------------------------------------------------
create or replace function public.is_org_member(p_organisation_id uuid, p_roles text[] default null)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (
    select 1 from public.organisation_members m
    join public.profiles p on p.id = m.user_id and p.account_status = 'active'
    where m.organisation_id = p_organisation_id
      and m.user_id = auth.uid()
      and m.membership_status = 'active'
      and (p_roles is null or m.member_role = any (p_roles))
  );
$$;
revoke all on function public.is_org_member(uuid, text[]) from public, anon;
grant execute on function public.is_org_member(uuid, text[]) to authenticated, service_role;

create or replace function public.org_can_direct_publish(p_organisation_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.organisations o
    where o.id = p_organisation_id
      and o.verification_status = 'verified'
      and o.first_listing_approved_at is not null
  );
$$;
revoke all on function public.org_can_direct_publish(uuid) from public, anon;
grant execute on function public.org_can_direct_publish(uuid) to authenticated, service_role;

-- Trusted-RPC flag: set transaction-locally inside validating RPCs only.
-- PostgREST clients cannot set arbitrary GUCs, so direct API callers
-- cannot forge it. Used to let register/admin RPCs write protected rows
-- that the guard triggers otherwise pin.
create or replace function public.kord_trusted_rpc()
returns boolean language sql stable set search_path = public as $$
  select coalesce(current_setting('kord.trusted_rpc', true), '') = '1';
$$;
revoke all on function public.kord_trusted_rpc() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Guard triggers: pin protected fields + enforce lifecycle transitions
--    for every non-admin authenticated writer, including direct API calls.
--    Admins (AAL2 is_admin) and offline/service contexts bypass; the
--    audit trigger still records runtime-actor writes.
-- ---------------------------------------------------------------------------
create or replace function public.trg_guard_organisation()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if public.is_admin() or auth.uid() is null or public.kord_trusted_rpc() then
    return new;
  end if;
  -- Direct (non-RPC) employer writes: no grants exist, this is defence
  -- in depth. Verification state can never be self-set.
  if tg_op = 'INSERT' then
    new.verification_status := 'pending';
    new.verification_notes := null;
    new.verification_feedback := null;
    new.verified_at := null;
    new.verified_by := null;
    new.first_listing_approved_at := null;
    new.created_by := auth.uid();
  else
    if new.verification_status is distinct from old.verification_status
       or new.verification_notes is distinct from old.verification_notes
       or new.verification_feedback is distinct from old.verification_feedback
       or new.verified_at is distinct from old.verified_at
       or new.verified_by is distinct from old.verified_by
       or new.first_listing_approved_at is distinct from old.first_listing_approved_at
       or new.created_by is distinct from old.created_by
       or new.slug is distinct from old.slug then
      raise exception 'organisation verification fields are administrator-managed'
        using errcode = '42501';
    end if;
    if not public.is_org_member(old.id, array['owner']) then
      raise exception 'only an organisation owner may update the organisation profile'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.trg_guard_organisation() from public, anon, authenticated;
drop trigger if exists trg_guard_organisation on public.organisations;
create trigger trg_guard_organisation before insert or update on public.organisations
  for each row execute function public.trg_guard_organisation();

create or replace function public.trg_guard_organisation_member()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then new.updated_at := now(); end if;
  if public.is_admin() or auth.uid() is null or public.kord_trusted_rpc() then
    return coalesce(new, old);
  end if;
  -- No self-promotion, no self-reactivation, no direct membership writes.
  raise exception 'membership changes require an organisation owner or administrator action'
    using errcode = '42501';
end;
$$;
revoke all on function public.trg_guard_organisation_member() from public, anon, authenticated;
drop trigger if exists trg_guard_organisation_member on public.organisation_members;
create trigger trg_guard_organisation_member before insert or update or delete
  on public.organisation_members for each row
  execute function public.trg_guard_organisation_member();

create or replace function public.trg_guard_opportunity()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_org public.organisations%rowtype;
  v_role text;
begin
  new.updated_at := now();
  if auth.uid() is not null then new.updated_by := auth.uid(); end if;
  if public.is_admin() or auth.uid() is null or public.kord_trusted_rpc() then
    if new.status = 'published' and new.published_at is null then
      new.published_at := now();
    end if;
    return new;
  end if;

  -- Employer path (any authenticated non-admin, UI or direct API).
  if new.organisation_id is null then
    raise exception 'employer listings must belong to an organisation' using errcode = '42501';
  end if;
  select m.member_role into v_role
  from public.organisation_members m
  join public.profiles p on p.id = m.user_id and p.account_status = 'active'
  where m.organisation_id = new.organisation_id
    and m.user_id = auth.uid() and m.membership_status = 'active';
  if v_role is null then
    raise exception 'active organisation membership required' using errcode = '42501';
  end if;
  select * into v_org from public.organisations where id = new.organisation_id;
  -- Display snapshot is forced from the verified organisation record;
  -- employers cannot impersonate another organisation by free text.
  new.organization := v_org.name;
  new.is_sample := false;

  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.reviewed_by := null; new.reviewed_at := null;
    new.review_notes := null; new.internal_review_notes := null;
    if new.status not in ('draft', 'pending_review', 'published') then
      raise exception 'employers may only create draft, pending_review or (when eligible) published listings'
        using errcode = '42501';
    end if;
  else
    if new.organisation_id is distinct from old.organisation_id
       or new.created_by is distinct from old.created_by
       or new.reviewed_by is distinct from old.reviewed_by
       or new.reviewed_at is distinct from old.reviewed_at
       or new.review_notes is distinct from old.review_notes
       or new.internal_review_notes is distinct from old.internal_review_notes then
      raise exception 'listing ownership and review fields are protected' using errcode = '42501';
    end if;
    if old.status = 'suspended' then
      raise exception 'suspended listings can only be changed by an administrator'
        using errcode = '42501';
    end if;
    if v_role = 'editor' and old.status in ('published', 'closed') then
      raise exception 'editors may only edit draft, pending or rejected listings'
        using errcode = '42501';
    end if;
    -- Allowed employer transitions.
    if not (
      (old.status = 'draft'          and new.status in ('draft', 'pending_review', 'published', 'closed')) or
      (old.status = 'pending_review' and new.status in ('pending_review', 'draft', 'closed')) or
      (old.status = 'rejected'       and new.status in ('rejected', 'draft', 'pending_review', 'closed')) or
      (old.status = 'published'      and new.status in ('published', 'closed')) or
      (old.status = 'closed'         and new.status in ('closed', 'draft'))
    ) then
      raise exception 'invalid listing status transition % -> %', old.status, new.status
        using errcode = '42501';
    end if;
  end if;

  if v_org.verification_status in ('suspended', 'rejected')
     and new.status <> 'closed'
     and not (tg_op = 'UPDATE' and old.status = 'draft' and new.status = 'draft') then
    raise exception 'a % organisation cannot publish, submit or edit live listings', v_org.verification_status
      using errcode = '42501';
  end if;
  -- Hybrid publishing policy, enforced for submit + direct publish.
  if new.status = 'pending_review' and (tg_op = 'INSERT' or old.status <> 'pending_review') then
    if v_role not in ('owner', 'recruiter') then
      raise exception 'only owners and recruiters may submit listings for review' using errcode = '42501';
    end if;
    if v_org.verification_status <> 'verified' then
      raise exception 'only a verified organisation may submit listings for review' using errcode = '42501';
    end if;
    if new.apply_url !~ '^https://' then
      raise exception 'a valid https application URL is required to submit' using errcode = '22023';
    end if;
  end if;
  if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') then
    if v_role not in ('owner', 'recruiter') then
      raise exception 'only owners and recruiters may publish listings' using errcode = '42501';
    end if;
    if v_org.verification_status <> 'verified' then
      raise exception 'only a verified organisation may publish listings' using errcode = '42501';
    end if;
    if v_org.first_listing_approved_at is null then
      raise exception 'direct publishing unlocks only after an administrator approves the first listing'
        using errcode = '42501';
    end if;
    if new.apply_url !~ '^https://' then
      raise exception 'a valid https application URL is required to publish' using errcode = '22023';
    end if;
    new.published_at := now();
  end if;
  if new.status = 'closed' and (tg_op = 'UPDATE' and old.status <> 'closed')
     and v_role not in ('owner', 'recruiter') then
    raise exception 'only owners and recruiters may close listings' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.trg_guard_opportunity() from public, anon, authenticated;
drop trigger if exists trg_guard_opportunity on public.opportunities;
create trigger trg_guard_opportunity before insert or update on public.opportunities
  for each row execute function public.trg_guard_opportunity();

-- ---------------------------------------------------------------------------
-- 5. RLS + column grants. Public read goes through public_opportunities
--    (section 6); direct table reads are row-scoped AND column-scoped so
--    private columns (verification_notes, internal_review_notes,
--    review_notes, contact_email, membership) never leak to anon/learners.
-- ---------------------------------------------------------------------------
alter table public.organisations enable row level security;
alter table public.organisation_members enable row level security;
alter table public.opportunities enable row level security;

-- Organisations: public columns of verified orgs; members/admins via RPC
-- for full records. No direct writes (RPC-only).
revoke all on public.organisations from public, anon, authenticated;
grant select (id, name, slug, description, website_url, logo_url, country,
              verification_status, created_at, updated_at)
  on public.organisations to anon, authenticated;
-- Split by role so anon policy evaluation never calls definer helpers
-- (anon has no EXECUTE on is_admin/is_org_member).
drop policy if exists organisations_public_read on public.organisations;
drop policy if exists organisations_anon_read on public.organisations;
drop policy if exists organisations_authenticated_read on public.organisations;
create policy organisations_anon_read on public.organisations
  for select to anon
  using (verification_status = 'verified');
create policy organisations_authenticated_read on public.organisations
  for select to authenticated
  using (verification_status = 'verified' or public.is_admin()
         or public.is_org_member(id));

-- Members: roster readable by fellow active members + admins only.
-- No direct writes (owner/admin RPCs; guard trigger blocks the rest).
revoke all on public.organisation_members from public, anon, authenticated;
grant select (id, organisation_id, user_id, member_role, membership_status, created_at, updated_at)
  on public.organisation_members to authenticated;
drop policy if exists organisation_members_read on public.organisation_members;
create policy organisation_members_read on public.organisation_members
  for select to authenticated
  using (public.is_admin() or public.is_org_member(organisation_id));

-- Opportunities: replace world-readable policy.
drop policy if exists catalog_read_opportunities on public.opportunities;
drop policy if exists catalog_admin_opportunities on public.opportunities;
drop policy if exists opportunities_public_read on public.opportunities;
drop policy if exists opportunities_member_read on public.opportunities;
drop policy if exists opportunities_member_insert on public.opportunities;
drop policy if exists opportunities_member_update on public.opportunities;
drop policy if exists opportunities_admin_all on public.opportunities;

-- Eligible public row: published, unexpired, legacy OR verified org.
-- (Suspended/rejected/pending org listings are therefore hidden even if
-- their own status is still 'published'; restoring the org re-exposes
-- only listings whose own status remained published.)
create policy opportunities_public_read on public.opportunities
  for select to anon, authenticated
  using (
    status = 'published'
    and (expires_at is null or expires_at > now())
    and (organisation_id is null or exists (
      select 1 from public.organisations o
      where o.id = organisation_id and o.verification_status = 'verified'))
  );
create policy opportunities_member_read on public.opportunities
  for select to authenticated
  using (organisation_id is not null and public.is_org_member(organisation_id));
create policy opportunities_member_insert on public.opportunities
  for insert to authenticated
  with check (organisation_id is not null and public.is_org_member(organisation_id));
create policy opportunities_member_update on public.opportunities
  for update to authenticated
  using (organisation_id is not null and public.is_org_member(organisation_id))
  with check (organisation_id is not null and public.is_org_member(organisation_id));
create policy opportunities_admin_all on public.opportunities
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke all on public.opportunities from public, anon, authenticated;
-- Public/learner columns only. Withheld: review_notes,
-- internal_review_notes, reviewed_by, created_by, updated_by.
grant select (id, title, organization, opportunity_type, work_mode, location,
              summary, about_role, responsibilities, requirements,
              required_skills, required_skill_slugs, other_info, org_tips,
              is_sample, apply_url, created_at, organisation_id, status,
              reviewed_at, published_at, expires_at, compensation, duration,
              application_deadline, updated_at)
  on public.opportunities to anon, authenticated;
-- Employer/admin content writes. Protected review/ownership columns are
-- not grantable here; the guard trigger pins the rest (status
-- transitions, organisation_id, is_sample, organisation snapshot).
grant insert (id, title, organization, opportunity_type, work_mode, location,
              summary, about_role, responsibilities, requirements,
              required_skills, required_skill_slugs, other_info, org_tips,
              is_sample, apply_url, organisation_id, status, expires_at,
              compensation, duration, application_deadline)
  on public.opportunities to authenticated;
grant update (title, organization, opportunity_type, work_mode, location,
              summary, about_role, responsibilities, requirements,
              required_skills, required_skill_slugs, other_info, org_tips,
              is_sample, apply_url, organisation_id, status, expires_at,
              compensation, duration, application_deadline)
  on public.opportunities to authenticated;
-- Hard delete: RLS restricts to admins (employers close instead).
grant delete on public.opportunities to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Public view (column safety + expiry + org-state gate in one place).
--    Owner-executed view: the WHERE clause is the gate; only public
--    columns are exposed. Learner catalogue/detail/dashboard read this.
-- ---------------------------------------------------------------------------
create or replace view public.public_opportunities
with (security_barrier = true) as
select
  o.id, o.title, o.organization, o.opportunity_type, o.work_mode,
  o.location, o.summary, o.about_role, o.responsibilities, o.requirements,
  o.required_skills, o.required_skill_slugs, o.other_info, o.org_tips,
  o.is_sample, o.apply_url, o.created_at, o.organisation_id, o.status,
  o.published_at, o.expires_at, o.compensation, o.duration,
  o.application_deadline, o.updated_at,
  org.slug as organisation_slug,
  org.logo_url as organisation_logo_url,
  org.website_url as organisation_website_url,
  org.country as organisation_country,
  org.verification_status as organisation_verification_status
from public.opportunities o
left join public.organisations org on org.id = o.organisation_id
where o.status = 'published'
  and (o.expires_at is null or o.expires_at > now())
  and (o.organisation_id is null or org.verification_status = 'verified');
revoke all on public.public_opportunities from public, anon, authenticated;
grant select on public.public_opportunities to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 7. RPCs. All SECURITY DEFINER, safe search_path, auth.uid() validated,
--    EXECUTE restricted to authenticated (admin RPCs also require AAL2
--    is_admin()). Identity is never taken from caller arguments.
-- ---------------------------------------------------------------------------
create or replace function public.register_organisation(
  p_name text, p_website_url text, p_contact_email text,
  p_country text default '', p_description text default '',
  p_logo_url text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_slug text; v_base text; v_n integer := 1; v_org public.organisations%rowtype;
  v_duplicate boolean;
begin
  if v_uid is null or not exists (
    select 1 from public.profiles where id = v_uid and account_status = 'active') then
    raise exception 'an active signed-in account is required' using errcode = '42501';
  end if;
  if (select count(*) from public.organisations
      where created_by = v_uid and verification_status = 'pending') >= 3 then
    raise exception 'you already have 3 organisations awaiting verification' using errcode = '42501';
  end if;
  v_base := trim(both '-' from regexp_replace(lower(trim(p_name)), '[^a-z0-9]+', '-', 'g'));
  if v_base = '' then v_base := 'organisation'; end if;
  v_base := left(v_base, 100);
  v_slug := v_base;
  while exists (select 1 from public.organisations where slug = v_slug) loop
    v_n := v_n + 1; v_slug := v_base || '-' || v_n;
  end loop;
  -- Duplicate-name signal only; name matching never proves identity.
  v_duplicate := exists (
    select 1 from public.organisations where lower(trim(name)) = lower(trim(p_name)));
  perform set_config('kord.trusted_rpc', '1', true);
  insert into public.organisations
    (name, slug, description, website_url, logo_url, contact_email, country,
     verification_status, created_by)
  values (trim(p_name), v_slug, coalesce(p_description, ''), trim(p_website_url),
          nullif(trim(coalesce(p_logo_url, '')), ''), lower(trim(p_contact_email)),
          coalesce(p_country, ''), 'pending', v_uid)
  returning * into v_org;
  insert into public.organisation_members (organisation_id, user_id, member_role, membership_status)
  values (v_org.id, v_uid, 'owner', 'active');
  -- Clear the trusted flag so it cannot leak to later statements in
  -- the same transaction.
  perform set_config('kord.trusted_rpc', '0', true);
  return jsonb_build_object('id', v_org.id, 'slug', v_org.slug, 'name', v_org.name,
    'verificationStatus', v_org.verification_status,
    'duplicateNameWarning', v_duplicate);
end;
$$;
revoke all on function public.register_organisation(text, text, text, text, text, text) from public, anon;
grant execute on function public.register_organisation(text, text, text, text, text, text) to authenticated, service_role;

create or replace function public.get_my_organisations()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(row_to_json(t)::jsonb order by t."createdAt" desc), '[]'::jsonb)
  from (
    select o.id, o.name, o.slug, o.description, o.website_url as "websiteUrl",
           o.logo_url as "logoUrl", o.contact_email as "contactEmail",
           o.country, o.verification_status as "verificationStatus",
           o.verification_feedback as "verificationFeedback",
           o.verified_at as "verifiedAt",
           o.first_listing_approved_at as "firstListingApprovedAt",
           (o.verification_status = 'verified'
             and o.first_listing_approved_at is not null) as "directPublishingUnlocked",
           o.created_at as "createdAt", o.updated_at as "updatedAt",
           m.member_role as "memberRole", m.membership_status as "membershipStatus",
           (select count(*) from public.opportunities op
             where op.organisation_id = o.id) as "opportunityCount"
    from public.organisation_members m
    join public.organisations o on o.id = m.organisation_id
    where m.user_id = auth.uid() and m.membership_status = 'active'
  ) t;
$$;
revoke all on function public.get_my_organisations() from public, anon;
grant execute on function public.get_my_organisations() to authenticated, service_role;

create or replace function public.update_organisation_profile(
  p_organisation_id uuid, p_name text, p_website_url text,
  p_contact_email text, p_country text, p_description text,
  p_logo_url text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_org public.organisations%rowtype;
begin
  if not public.is_org_member(p_organisation_id, array['owner']) then
    raise exception 'only an organisation owner may update the profile' using errcode = '42501';
  end if;
  -- No trusted flag: guard trigger pins verification fields on this path.
  update public.organisations set
    name = trim(p_name), website_url = trim(p_website_url),
    contact_email = lower(trim(p_contact_email)), country = coalesce(p_country, ''),
    description = coalesce(p_description, ''),
    logo_url = nullif(trim(coalesce(p_logo_url, '')), '')
  where id = p_organisation_id returning * into v_org;
  return jsonb_build_object('id', v_org.id, 'name', v_org.name, 'slug', v_org.slug,
    'verificationStatus', v_org.verification_status);
end;
$$;
revoke all on function public.update_organisation_profile(uuid, text, text, text, text, text, text) from public, anon;
grant execute on function public.update_organisation_profile(uuid, text, text, text, text, text, text) to authenticated, service_role;

-- Owner-only team management (schema supports recruiter/editor + invited;
-- v1 UI is owner-only, invitations by existing profile email).
create or replace function public.manage_organisation_member(
  p_organisation_id uuid, p_user_id uuid, p_member_role text,
  p_membership_status text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_member public.organisation_members%rowtype;
begin
  if not (public.is_admin() or public.is_org_member(p_organisation_id, array['owner'])) then
    raise exception 'only an organisation owner may manage members' using errcode = '42501';
  end if;
  if p_member_role not in ('owner', 'recruiter', 'editor')
     or p_membership_status not in ('active', 'invited', 'revoked') then
    raise exception 'invalid member role or status' using errcode = '22023';
  end if;
  if p_user_id = auth.uid() and not public.is_admin()
     and (p_member_role <> 'owner' or p_membership_status <> 'active') then
    raise exception 'owners cannot demote or revoke themselves' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'member profile not found' using errcode = '22023';
  end if;
  perform set_config('kord.trusted_rpc', '1', true);
  -- Explicit update-then-insert: a partial-index ON CONFLICT arbiter
  -- cannot see a proposed 'revoked' row, so upsert would duplicate.
  update public.organisation_members
  set member_role = p_member_role, membership_status = p_membership_status
  where organisation_id = p_organisation_id and user_id = p_user_id
    and membership_status <> 'revoked'
  returning * into v_member;
  if not found then
    insert into public.organisation_members
      (organisation_id, user_id, member_role, membership_status)
    values (p_organisation_id, p_user_id, p_member_role, p_membership_status)
    returning * into v_member;
  end if;
  perform set_config('kord.trusted_rpc', '0', true);
  return jsonb_build_object('id', v_member.id, 'organisationId', v_member.organisation_id,
    'userId', v_member.user_id, 'memberRole', v_member.member_role,
    'membershipStatus', v_member.membership_status);
end;
$$;
revoke all on function public.manage_organisation_member(uuid, uuid, text, text) from public, anon;
grant execute on function public.manage_organisation_member(uuid, uuid, text, text) to authenticated, service_role;

create or replace function public.list_my_opportunities(p_organisation_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.is_org_member(p_organisation_id)) then
    raise exception 'active organisation membership required' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', o.id, 'title', o.title, 'organization', o.organization,
      'opportunityType', o.opportunity_type, 'workMode', o.work_mode,
      'location', o.location, 'summary', o.summary, 'aboutRole', o.about_role,
      'responsibilities', o.responsibilities, 'requirements', o.requirements,
      'requiredSkills', o.required_skills, 'requiredSkillSlugs', o.required_skill_slugs,
      'otherInfo', o.other_info, 'orgTips', o.org_tips, 'isSample', o.is_sample,
      'applyUrl', o.apply_url, 'organisationId', o.organisation_id,
      'status', o.status, 'reviewNotes', o.review_notes,
      'reviewedAt', o.reviewed_at, 'publishedAt', o.published_at,
      'expiresAt', o.expires_at, 'compensation', o.compensation,
      'duration', o.duration, 'applicationDeadline', o.application_deadline,
      'createdAt', o.created_at, 'updatedAt', o.updated_at)
      order by o.created_at desc)
    from public.opportunities o where o.organisation_id = p_organisation_id
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.list_my_opportunities(uuid) from public, anon;
grant execute on function public.list_my_opportunities(uuid) to authenticated, service_role;

-- Employer lifecycle actions. The guard trigger re-validates membership,
-- role, verification and first-listing unlock on the UPDATE itself.
create or replace function public.submit_opportunity_for_review(p_opportunity_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_row public.opportunities%rowtype;
begin
  update public.opportunities set status = 'pending_review'
  where id = p_opportunity_id returning * into v_row;
  if not found then raise exception 'listing not found or not yours' using errcode = '42501'; end if;
  return jsonb_build_object('id', v_row.id, 'status', v_row.status);
end;
$$;
create or replace function public.publish_opportunity(p_opportunity_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_row public.opportunities%rowtype;
begin
  -- Independently verify eligibility before the transition (trigger too).
  if not exists (
    select 1 from public.opportunities o
    where o.id = p_opportunity_id
      and public.is_org_member(o.organisation_id, array['owner', 'recruiter'])
      and public.org_can_direct_publish(o.organisation_id)) then
    raise exception 'direct publishing requires an owner/recruiter of a verified organisation whose first listing was approved'
      using errcode = '42501';
  end if;
  update public.opportunities set status = 'published'
  where id = p_opportunity_id returning * into v_row;
  return jsonb_build_object('id', v_row.id, 'status', v_row.status,
    'publishedAt', v_row.published_at);
end;
$$;
create or replace function public.close_opportunity(p_opportunity_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_row public.opportunities%rowtype;
begin
  update public.opportunities set status = 'closed'
  where id = p_opportunity_id returning * into v_row;
  if not found then raise exception 'listing not found or not yours' using errcode = '42501'; end if;
  return jsonb_build_object('id', v_row.id, 'status', v_row.status);
end;
$$;
revoke all on function public.submit_opportunity_for_review(uuid) from public, anon;
revoke all on function public.publish_opportunity(uuid) from public, anon;
revoke all on function public.close_opportunity(uuid) from public, anon;
grant execute on function public.submit_opportunity_for_review(uuid) to authenticated, service_role;
grant execute on function public.publish_opportunity(uuid) to authenticated, service_role;
grant execute on function public.close_opportunity(uuid) to authenticated, service_role;

-- Admin governance RPCs (AAL2 is_admin() required).
create or replace function public.admin_list_organisations(p_status text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'administrator access required' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', o.id, 'name', o.name, 'slug', o.slug, 'description', o.description,
      'websiteUrl', o.website_url, 'logoUrl', o.logo_url,
      'contactEmail', o.contact_email, 'country', o.country,
      'verificationStatus', o.verification_status,
      'verificationNotes', o.verification_notes,
      'verificationFeedback', o.verification_feedback,
      'verifiedAt', o.verified_at, 'verifiedBy', o.verified_by,
      'firstListingApprovedAt', o.first_listing_approved_at,
      'directPublishingUnlocked', (o.verification_status = 'verified'
        and o.first_listing_approved_at is not null),
      'createdBy', o.created_by, 'createdAt', o.created_at, 'updatedAt', o.updated_at,
      'memberCount', (select count(*) from public.organisation_members m
        where m.organisation_id = o.id and m.membership_status = 'active'),
      'opportunityCount', (select count(*) from public.opportunities op
        where op.organisation_id = o.id),
      'pendingReviewCount', (select count(*) from public.opportunities op
        where op.organisation_id = o.id and op.status = 'pending_review'))
      order by o.created_at desc)
    from public.organisations o
    where p_status is null or o.verification_status = p_status
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_list_organisations(text) from public, anon;
grant execute on function public.admin_list_organisations(text) to authenticated, service_role;

create or replace function public.admin_set_organisation_verification(
  p_organisation_id uuid, p_action text,
  p_notes text default null, p_feedback text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_org public.organisations%rowtype; v_next text;
begin
  if not public.is_admin() then
    raise exception 'administrator access required' using errcode = '42501';
  end if;
  select * into v_org from public.organisations
  where id = p_organisation_id for update;
  if not found then raise exception 'organisation not found' using errcode = '22023'; end if;
  v_next := case
    when p_action = 'verify'  and v_org.verification_status in ('pending', 'rejected') then 'verified'
    when p_action = 'reject'  and v_org.verification_status in ('pending', 'verified') then 'rejected'
    when p_action = 'suspend' and v_org.verification_status = 'verified' then 'suspended'
    when p_action = 'restore' and v_org.verification_status = 'suspended' then 'verified'
    when p_action = 'restore' and v_org.verification_status = 'rejected' then 'pending'
    else null end;
  if v_next is null then
    raise exception 'invalid organisation transition % via %', v_org.verification_status, p_action
      using errcode = '42501';
  end if;
  if p_action in ('reject', 'suspend') and coalesce(trim(p_feedback), '') = ''
     and coalesce(trim(p_notes), '') = '' then
    raise exception 'a reason is required' using errcode = '22023';
  end if;
  -- Suspension hides listings via the public view/RLS org-state gate;
  -- restore re-exposes only listings still individually published.
  -- Verification NEVER sets first_listing_approved_at.
  update public.organisations set
    verification_status = v_next,
    verification_notes = coalesce(p_notes, verification_notes),
    verification_feedback = coalesce(p_feedback, verification_feedback),
    verified_at = case when v_next = 'verified' then now() else verified_at end,
    verified_by = case when v_next = 'verified' then auth.uid() else verified_by end
  where id = p_organisation_id returning * into v_org;
  return jsonb_build_object('id', v_org.id, 'verificationStatus', v_org.verification_status,
    'firstListingApprovedAt', v_org.first_listing_approved_at);
end;
$$;
revoke all on function public.admin_set_organisation_verification(uuid, text, text, text) from public, anon;
grant execute on function public.admin_set_organisation_verification(uuid, text, text, text) to authenticated, service_role;

create or replace function public.admin_list_opportunities()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'administrator access required' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', o.id, 'title', o.title, 'organization', o.organization,
      'opportunityType', o.opportunity_type, 'workMode', o.work_mode,
      'location', o.location, 'summary', o.summary, 'aboutRole', o.about_role,
      'responsibilities', o.responsibilities, 'requirements', o.requirements,
      'requiredSkills', o.required_skills, 'requiredSkillSlugs', o.required_skill_slugs,
      'otherInfo', o.other_info, 'orgTips', o.org_tips, 'isSample', o.is_sample,
      'applyUrl', o.apply_url, 'organisationId', o.organisation_id,
      'organisationName', org.name,
      'organisationVerificationStatus', org.verification_status,
      'directPublishingUnlocked', (org.verification_status = 'verified'
        and org.first_listing_approved_at is not null),
      'status', o.status, 'reviewNotes', o.review_notes,
      'internalReviewNotes', o.internal_review_notes,
      'reviewedBy', o.reviewed_by, 'reviewedAt', o.reviewed_at,
      'publishedAt', o.published_at, 'expiresAt', o.expires_at,
      'compensation', o.compensation, 'duration', o.duration,
      'applicationDeadline', o.application_deadline,
      'createdBy', o.created_by, 'createdAt', o.created_at, 'updatedAt', o.updated_at)
      order by o.created_at desc)
    from public.opportunities o
    left join public.organisations org on org.id = o.organisation_id
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_list_opportunities() from public, anon;
grant execute on function public.admin_list_opportunities() to authenticated, service_role;

-- Atomic first-listing approval: row locks make concurrent approvals
-- safe (second caller sees published status and is rejected; the
-- unlock timestamp is set only if still null, in the same transaction
-- as publication + audit trigger rows).
create or replace function public.admin_approve_first_listing(
  p_opportunity_id uuid, p_notes text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_opp public.opportunities%rowtype; v_org public.organisations%rowtype;
begin
  if not public.is_admin() then
    raise exception 'administrator access required' using errcode = '42501';
  end if;
  select * into v_opp from public.opportunities
  where id = p_opportunity_id for update;
  if not found then raise exception 'listing not found' using errcode = '22023'; end if;
  if v_opp.organisation_id is null then
    raise exception 'legacy listings do not use first-listing approval' using errcode = '42501';
  end if;
  select * into v_org from public.organisations
  where id = v_opp.organisation_id for update;
  if v_org.verification_status <> 'verified' then
    raise exception 'organisation must be verified (not pending/rejected/suspended) to approve a listing'
      using errcode = '42501';
  end if;
  if v_opp.status <> 'pending_review' then
    raise exception 'only a pending_review listing can be approved (current: %)', v_opp.status
      using errcode = '42501';
  end if;
  update public.opportunities set
    status = 'published', reviewed_by = auth.uid(), reviewed_at = now(),
    published_at = now(),
    review_notes = coalesce(p_notes, review_notes)
  where id = p_opportunity_id returning * into v_opp;
  update public.organisations
  set first_listing_approved_at = coalesce(first_listing_approved_at, now())
  where id = v_org.id returning * into v_org;
  return jsonb_build_object('id', v_opp.id, 'status', v_opp.status,
    'publishedAt', v_opp.published_at, 'organisationId', v_org.id,
    'firstListingApprovedAt', v_org.first_listing_approved_at);
end;
$$;
revoke all on function public.admin_approve_first_listing(uuid, text) from public, anon;
grant execute on function public.admin_approve_first_listing(uuid, text) to authenticated, service_role;

create or replace function public.admin_reject_listing(
  p_opportunity_id uuid, p_feedback text, p_internal_notes text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_opp public.opportunities%rowtype;
begin
  if not public.is_admin() then
    raise exception 'administrator access required' using errcode = '42501';
  end if;
  if coalesce(trim(p_feedback), '') = '' then
    raise exception 'rejection feedback for the employer is required' using errcode = '22023';
  end if;
  select * into v_opp from public.opportunities
  where id = p_opportunity_id for update;
  if not found or v_opp.status <> 'pending_review' then
    raise exception 'only a pending_review listing can be rejected' using errcode = '42501';
  end if;
  -- Rejection never unlocks direct publishing.
  update public.opportunities set
    status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(),
    review_notes = trim(p_feedback),
    internal_review_notes = coalesce(p_internal_notes, internal_review_notes)
  where id = p_opportunity_id returning * into v_opp;
  return jsonb_build_object('id', v_opp.id, 'status', v_opp.status);
end;
$$;
revoke all on function public.admin_reject_listing(uuid, text, text) from public, anon;
grant execute on function public.admin_reject_listing(uuid, text, text) to authenticated, service_role;

create or replace function public.admin_moderate_listing(
  p_opportunity_id uuid, p_action text,
  p_feedback text default null, p_internal_notes text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_opp public.opportunities%rowtype; v_next text;
begin
  if not public.is_admin() then
    raise exception 'administrator access required' using errcode = '42501';
  end if;
  select * into v_opp from public.opportunities
  where id = p_opportunity_id for update;
  if not found then raise exception 'listing not found' using errcode = '22023'; end if;
  v_next := case
    when p_action = 'suspend' and v_opp.status in ('published', 'pending_review') then 'suspended'
    when p_action = 'close' and v_opp.status <> 'closed' then 'closed'
    when p_action = 'restore' and v_opp.status = 'suspended'
         and (v_opp.organisation_id is null or exists (
           select 1 from public.organisations o where o.id = v_opp.organisation_id
             and o.verification_status = 'verified')) then 'published'
    when p_action = 'restore' and v_opp.status in ('suspended', 'closed', 'rejected') then 'draft'
    else null end;
  if v_next is null then
    raise exception 'invalid listing moderation % from %', p_action, v_opp.status
      using errcode = '42501';
  end if;
  update public.opportunities set
    status = v_next, reviewed_by = auth.uid(), reviewed_at = now(),
    published_at = case when v_next = 'published' then coalesce(published_at, now())
                        else published_at end,
    review_notes = coalesce(p_feedback, review_notes),
    internal_review_notes = coalesce(p_internal_notes, internal_review_notes)
  where id = p_opportunity_id returning * into v_opp;
  return jsonb_build_object('id', v_opp.id, 'status', v_opp.status);
end;
$$;
revoke all on function public.admin_moderate_listing(uuid, text, text, text) from public, anon;
grant execute on function public.admin_moderate_listing(uuid, text, text, text) to authenticated, service_role;

-- Legacy admin create/edit. Preserves caller-supplied required_skills
-- neededLevel values (no flattening); validates like employer content.
create or replace function public.admin_upsert_opportunity(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_row public.opportunities%rowtype; v_id uuid;
begin
  if not public.is_admin() then
    raise exception 'administrator access required' using errcode = '42501';
  end if;
  v_id := nullif(p_payload->>'id', '')::uuid;
  if v_id is not null and exists (select 1 from public.opportunities where id = v_id) then
    update public.opportunities set
      title = trim(p_payload->>'title'),
      organization = case when organisation_id is null
                          then trim(p_payload->>'organization') else organization end,
      opportunity_type = p_payload->>'opportunityType',
      work_mode = p_payload->>'workMode',
      location = coalesce(nullif(trim(p_payload->>'location'), ''), 'Remote'),
      summary = p_payload->>'summary',
      about_role = coalesce(nullif(p_payload->>'aboutRole', ''), p_payload->>'summary'),
      responsibilities = coalesce(p_payload->'responsibilities', '[]'::jsonb),
      requirements = coalesce(p_payload->'requirements', '[]'::jsonb),
      required_skills = coalesce(p_payload->'requiredSkills', '[]'::jsonb),
      required_skill_slugs = coalesce(p_payload->'requiredSkillSlugs', '[]'::jsonb),
      other_info = coalesce(p_payload->'otherInfo', '{}'::jsonb),
      org_tips = coalesce(p_payload->'orgTips', '{}'::jsonb),
      apply_url = coalesce(trim(p_payload->>'applyUrl'), ''),
      compensation = nullif(trim(coalesce(p_payload->>'compensation', '')), ''),
      duration = nullif(trim(coalesce(p_payload->>'duration', '')), ''),
      application_deadline = nullif(p_payload->>'applicationDeadline', '')::timestamptz,
      expires_at = nullif(p_payload->>'expiresAt', '')::timestamptz,
      status = coalesce(nullif(p_payload->>'status', ''), status)
    where id = v_id returning * into v_row;
  else
    insert into public.opportunities
      (title, organization, opportunity_type, work_mode, location, summary,
       about_role, responsibilities, requirements, required_skills,
       required_skill_slugs, other_info, org_tips, is_sample, apply_url,
       status, published_at, compensation, duration, application_deadline,
       expires_at, created_by)
    values (
      trim(p_payload->>'title'), trim(p_payload->>'organization'),
      p_payload->>'opportunityType', p_payload->>'workMode',
      coalesce(nullif(trim(p_payload->>'location'), ''), 'Remote'),
      p_payload->>'summary',
      coalesce(nullif(p_payload->>'aboutRole', ''), p_payload->>'summary'),
      coalesce(p_payload->'responsibilities', '[]'::jsonb),
      coalesce(p_payload->'requirements', '[]'::jsonb),
      coalesce(p_payload->'requiredSkills', '[]'::jsonb),
      coalesce(p_payload->'requiredSkillSlugs', '[]'::jsonb),
      coalesce(p_payload->'otherInfo', '{}'::jsonb),
      coalesce(p_payload->'orgTips', '{}'::jsonb),
      false, coalesce(trim(p_payload->>'applyUrl'), ''),
      coalesce(nullif(p_payload->>'status', ''), 'published'),
      case when coalesce(nullif(p_payload->>'status', ''), 'published') = 'published'
           then now() end,
      nullif(trim(coalesce(p_payload->>'compensation', '')), ''),
      nullif(trim(coalesce(p_payload->>'duration', '')), ''),
      nullif(p_payload->>'applicationDeadline', '')::timestamptz,
      nullif(p_payload->>'expiresAt', '')::timestamptz,
      auth.uid())
    returning * into v_row;
  end if;
  return jsonb_build_object('id', v_row.id, 'title', v_row.title,
    'organization', v_row.organization, 'status', v_row.status);
end;
$$;
revoke all on function public.admin_upsert_opportunity(jsonb) from public, anon;
grant execute on function public.admin_upsert_opportunity(jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 8. Audit: employer/org/member actions, status transitions, typo fix
--    ('opportunity_insertd' -> inserted; same fix for skill/phase/etc.).
--    Payloads carry ids/status only: no notes, emails, URLs or secrets.
--    record_admin_audit_log is no longer callable by authenticated users
--    (audit forgery); definer triggers/RPCs call it as owner.
-- ---------------------------------------------------------------------------
create or replace function public.record_admin_audit_log(
  p_action text, p_target_table text, p_target_id text,
  p_before_data jsonb default null, p_after_data jsonb default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_actor_id uuid := auth.uid();
  v_actor_role text := coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'system');
begin
  if v_actor_id is not null and exists (
    select 1 from public.profiles where id = v_actor_id and role = 'admin') then
    v_actor_role := 'admin';
  elsif v_actor_id is not null and exists (
    select 1 from public.organisation_members
    where user_id = v_actor_id and membership_status = 'active') then
    v_actor_role := 'employer';
  elsif v_actor_id is not null then
    v_actor_role := 'authenticated';
  end if;
  insert into public.admin_audit_logs
    (actor_id, actor_role, action, target_table, target_id, before_data, after_data)
  values (v_actor_id, v_actor_role, p_action, p_target_table,
          coalesce(p_target_id, ''), p_before_data, p_after_data);
end;
$$;
revoke all on function public.record_admin_audit_log(text, text, text, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.record_admin_audit_log(text, text, text, jsonb, jsonb)
  to service_role;

CREATE OR REPLACE FUNCTION public.trg_capture_admin_audit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_jwt_role text := nullif(current_setting('request.jwt.claim.role', true), '');
  v_has_runtime_actor boolean := auth.uid() is not null or v_jwt_role in ('authenticated', 'service_role');
  v_action text;
  v_target_id text;
  v_before jsonb := null;
  v_after jsonb := null;
begin
  if tg_table_name = 'profiles' then
    if tg_op <> 'UPDATE' then
      return null;
    end if;
    if old.role is not distinct from new.role
       and old.account_status is not distinct from new.account_status then
      return null;
    end if;
    v_action := case
      when old.role is distinct from new.role and old.account_status is distinct from new.account_status then 'profile_role_and_status_changed'
      when old.role is distinct from new.role then 'profile_role_changed'
      else 'profile_status_changed'
    end;
    v_target_id := new.id::text;
    v_before := jsonb_build_object('role', old.role, 'accountStatus', old.account_status);
    v_after := jsonb_build_object('role', new.role, 'accountStatus', new.account_status);
    perform public.record_admin_audit_log(v_action, 'profiles', v_target_id, v_before, v_after);
    return null;
  end if;

  -- Skip bulk offline SQL seed operations outside runtime requests
  if not v_has_runtime_actor then
    return null;
  end if;

  if tg_table_name = 'courses' then
    v_target_id := coalesce(new.id, old.id)::text;
    if tg_op = 'INSERT' then
      v_action := 'course_created';
      v_after := jsonb_build_object('slug', new.slug, 'title', new.title, 'skillId', new.skill_id, 'difficulty', new.difficulty, 'publicationStatus', new.publication_status, 'version', new.version);
    elsif tg_op = 'UPDATE' then
      v_action := case
        when old.publication_status is distinct from new.publication_status and new.publication_status = 'published' then 'course_published'
        when old.publication_status is distinct from new.publication_status and old.publication_status = 'published' then 'course_unpublished'
        else 'course_updated'
      end;
      v_before := jsonb_build_object('slug', old.slug, 'title', old.title, 'skillId', old.skill_id, 'difficulty', old.difficulty, 'publicationStatus', old.publication_status, 'version', old.version);
      v_after := jsonb_build_object('slug', new.slug, 'title', new.title, 'skillId', new.skill_id, 'difficulty', new.difficulty, 'publicationStatus', new.publication_status, 'version', new.version);
    else
      v_action := 'course_deleted';
      v_before := jsonb_build_object('slug', old.slug, 'title', old.title, 'publicationStatus', old.publication_status);
    end if;
    perform public.record_admin_audit_log(v_action, 'courses', v_target_id, v_before, v_after);
    return null;
  elsif tg_table_name = 'skills' then
    v_target_id := coalesce(new.id, old.id)::text;
    v_action := 'skill_' || (case when tg_op = 'INSERT' then 'inserted' else lower(tg_op) || 'd' end);
    if tg_op <> 'INSERT' then
      v_before := jsonb_build_object('slug', old.slug, 'title', old.title, 'level', old.level, 'publicationStatus', old.publication_status);
    end if;
    if tg_op <> 'DELETE' then
      v_after := jsonb_build_object('slug', new.slug, 'title', new.title, 'level', new.level, 'publicationStatus', new.publication_status);
    end if;
    perform public.record_admin_audit_log(v_action, 'skills', v_target_id, v_before, v_after);
    return null;
  elsif tg_table_name = 'phases' then
    v_target_id := coalesce(new.id, old.id)::text;
    v_action := 'phase_' || (case when tg_op = 'INSERT' then 'inserted' else lower(tg_op) || 'd' end);
    if tg_op <> 'INSERT' then
      v_before := jsonb_build_object('courseId', old.course_id, 'title', old.title, 'position', old.position, 'publicationStatus', old.publication_status);
    end if;
    if tg_op <> 'DELETE' then
      v_after := jsonb_build_object('courseId', new.course_id, 'title', new.title, 'position', new.position, 'publicationStatus', new.publication_status);
    end if;
    perform public.record_admin_audit_log(v_action, 'phases', v_target_id, v_before, v_after);
    return null;
  elsif tg_table_name = 'lessons' then
    v_target_id := coalesce(new.id, old.id)::text;
    v_action := 'lesson_' || (case when tg_op = 'INSERT' then 'inserted' else lower(tg_op) || 'd' end);
    if tg_op <> 'INSERT' then
      v_before := jsonb_build_object('phaseId', old.phase_id, 'title', old.title, 'position', old.position, 'publicationStatus', old.publication_status);
    end if;
    if tg_op <> 'DELETE' then
      v_after := jsonb_build_object('phaseId', new.phase_id, 'title', new.title, 'position', new.position, 'publicationStatus', new.publication_status);
    end if;
    perform public.record_admin_audit_log(v_action, 'lessons', v_target_id, v_before, v_after);
    return null;
  elsif tg_table_name = 'quizzes' then
    v_target_id := coalesce(new.id, old.id)::text;
    v_action := 'quiz_' || (case when tg_op = 'INSERT' then 'inserted' else lower(tg_op) || 'd' end);
    if tg_op <> 'INSERT' then
      v_before := jsonb_build_object('title', old.title, 'quizType', old.quiz_type, 'courseId', old.course_id, 'passPercent', old.pass_percent, 'timeLimitMinutes', old.time_limit_minutes);
    end if;
    if tg_op <> 'DELETE' then
      v_after := jsonb_build_object('title', new.title, 'quizType', new.quiz_type, 'courseId', new.course_id, 'passPercent', new.pass_percent, 'timeLimitMinutes', new.time_limit_minutes);
    end if;
    perform public.record_admin_audit_log(v_action, 'quizzes', v_target_id, v_before, v_after);
    return null;
  elsif tg_table_name = 'questions' then
    v_target_id := coalesce(new.id, old.id)::text;
    v_action := 'question_' || (case when tg_op = 'INSERT' then 'inserted' else lower(tg_op) || 'd' end);
    if tg_op <> 'INSERT' then
      v_before := jsonb_build_object('quizId', old.quiz_id, 'position', old.position, 'questionType', old.question_type, 'marks', old.marks);
    end if;
    if tg_op <> 'DELETE' then
      v_after := jsonb_build_object('quizId', new.quiz_id, 'position', new.position, 'questionType', new.question_type, 'marks', new.marks);
    end if;
    perform public.record_admin_audit_log(v_action, 'questions', v_target_id, v_before, v_after);
    return null;
  elsif tg_table_name = 'challenges' then
    v_target_id := coalesce(new.id, old.id)::text;
    v_action := 'challenge_' || (case when tg_op = 'INSERT' then 'inserted' else lower(tg_op) || 'd' end);
    if tg_op <> 'INSERT' then
      v_before := jsonb_build_object('title', old.title, 'courseId', old.course_id, 'maxScore', old.max_score, 'passingScore', old.passing_score);
    end if;
    if tg_op <> 'DELETE' then
      v_after := jsonb_build_object('title', new.title, 'courseId', new.course_id, 'maxScore', new.max_score, 'passingScore', new.passing_score);
    end if;
    perform public.record_admin_audit_log(v_action, 'challenges', v_target_id, v_before, v_after);
    return null;
  elsif tg_table_name = 'submissions' then
    if tg_op <> 'UPDATE' then
      return null;
    end if;
    if old.status is not distinct from new.status and old.rubric_total is not distinct from new.rubric_total then
      return null;
    end if;
    v_target_id := new.id::text;
    v_before := jsonb_build_object('status', old.status, 'rubricTotal', old.rubric_total);
    v_after := jsonb_build_object('status', new.status, 'rubricTotal', new.rubric_total, 'rubricMax', new.rubric_max, 'reviewedBy', new.reviewed_by);
    perform public.record_admin_audit_log('submission_reviewed', 'submissions', v_target_id, v_before, v_after);
    return null;
  elsif tg_table_name = 'quiz_attempts' then
    if tg_op <> 'UPDATE' then
      return null;
    end if;
    if old.review_status is not distinct from new.review_status and old.score is not distinct from new.score then
      return null;
    end if;
    v_target_id := new.id::text;
    v_before := jsonb_build_object('reviewStatus', old.review_status, 'score', old.score, 'passed', old.passed);
    v_after := jsonb_build_object('reviewStatus', new.review_status, 'score', new.score, 'total', new.total, 'passed', new.passed, 'reviewedBy', new.reviewed_by);
    perform public.record_admin_audit_log('quiz_attempt_graded', 'quiz_attempts', v_target_id, v_before, v_after);
    return null;
  elsif tg_table_name = 'organisations' then
    v_target_id := coalesce(new.id, old.id)::text;
    if tg_op = 'INSERT' then
      v_action := 'organisation_registered';
      v_after := jsonb_build_object('name', new.name, 'slug', new.slug,
        'verificationStatus', new.verification_status, 'country', new.country);
    elsif tg_op = 'UPDATE' then
      v_action := case
        when old.first_listing_approved_at is null
             and new.first_listing_approved_at is not null
          then 'organisation_direct_publishing_unlocked'
        when old.verification_status is distinct from new.verification_status
             and new.verification_status = 'verified' and old.verification_status = 'suspended'
          then 'organisation_restored'
        when old.verification_status is distinct from new.verification_status
          then 'organisation_' || new.verification_status
        else 'organisation_updated' end;
      v_before := jsonb_build_object('name', old.name, 'slug', old.slug,
        'verificationStatus', old.verification_status,
        'firstListingApprovedAt', old.first_listing_approved_at);
      v_after := jsonb_build_object('name', new.name, 'slug', new.slug,
        'verificationStatus', new.verification_status,
        'firstListingApprovedAt', new.first_listing_approved_at,
        'verifiedAt', new.verified_at);
    else
      v_action := 'organisation_deleted';
      v_before := jsonb_build_object('name', old.name, 'slug', old.slug,
        'verificationStatus', old.verification_status);
    end if;
    perform public.record_admin_audit_log(v_action, 'organisations', v_target_id, v_before, v_after);
    return null;
  elsif tg_table_name = 'organisation_members' then
    v_target_id := coalesce(new.id, old.id)::text;
    if tg_op = 'INSERT' then
      v_action := 'organisation_member_created';
      v_after := jsonb_build_object('organisationId', new.organisation_id,
        'userId', new.user_id, 'memberRole', new.member_role,
        'membershipStatus', new.membership_status);
    elsif tg_op = 'UPDATE' then
      v_action := case
        when new.membership_status = 'revoked'
             and old.membership_status is distinct from 'revoked'
          then 'organisation_member_revoked'
        when old.member_role is distinct from new.member_role
          then 'organisation_member_role_changed'
        else 'organisation_member_updated' end;
      v_before := jsonb_build_object('organisationId', old.organisation_id,
        'userId', old.user_id, 'memberRole', old.member_role,
        'membershipStatus', old.membership_status);
      v_after := jsonb_build_object('organisationId', new.organisation_id,
        'userId', new.user_id, 'memberRole', new.member_role,
        'membershipStatus', new.membership_status);
    else
      v_action := 'organisation_member_deleted';
      v_before := jsonb_build_object('organisationId', old.organisation_id,
        'userId', old.user_id, 'memberRole', old.member_role,
        'membershipStatus', old.membership_status);
    end if;
    perform public.record_admin_audit_log(v_action, 'organisation_members', v_target_id, v_before, v_after);
    return null;
  elsif tg_table_name = 'opportunities' then
    v_target_id := coalesce(new.id, old.id)::text;
    if tg_op = 'INSERT' then
      v_action := case new.status
        when 'pending_review' then 'opportunity_submitted_for_review'
        when 'published' then 'opportunity_direct_published'
        else 'opportunity_created' end;
      v_after := jsonb_build_object('title', new.title, 'organization', new.organization,
        'organisationId', new.organisation_id, 'status', new.status,
        'workMode', new.work_mode, 'isSample', new.is_sample);
    elsif tg_op = 'UPDATE' then
      v_action := case
        when old.status is distinct from new.status and new.status = 'pending_review'
          then 'opportunity_submitted_for_review'
        when old.status = 'pending_review' and new.status = 'published'
          then 'opportunity_approved'
        when old.status is distinct from new.status and new.status = 'published'
          then 'opportunity_direct_published'
        when old.status is distinct from new.status and new.status = 'rejected'
          then 'opportunity_rejected'
        when old.status is distinct from new.status and new.status = 'closed'
          then 'opportunity_closed'
        when old.status is distinct from new.status and new.status = 'suspended'
          then 'opportunity_suspended'
        when old.status is distinct from new.status
          then 'opportunity_status_changed'
        else 'opportunity_updated' end;
      v_before := jsonb_build_object('title', old.title, 'organization', old.organization,
        'organisationId', old.organisation_id, 'status', old.status,
        'workMode', old.work_mode);
      v_after := jsonb_build_object('title', new.title, 'organization', new.organization,
        'organisationId', new.organisation_id, 'status', new.status,
        'workMode', new.work_mode, 'publishedAt', new.published_at,
        'reviewedAt', new.reviewed_at);
    else
      v_action := 'opportunity_deleted';
      v_before := jsonb_build_object('title', old.title, 'organization', old.organization,
        'organisationId', old.organisation_id, 'status', old.status);
    end if;
    perform public.record_admin_audit_log(v_action, 'opportunities', v_target_id, v_before, v_after);
    return null;
  end if;

  return null;
end;
$function$;

revoke all on function public.trg_capture_admin_audit() from public, anon, authenticated;
drop trigger if exists trg_audit_organisations on public.organisations;
create trigger trg_audit_organisations after insert or update or delete
  on public.organisations for each row execute function public.trg_capture_admin_audit();
drop trigger if exists trg_audit_organisation_members on public.organisation_members;
create trigger trg_audit_organisation_members after insert or update or delete
  on public.organisation_members for each row execute function public.trg_capture_admin_audit();
drop trigger if exists trg_audit_opportunities on public.opportunities;
create trigger trg_audit_opportunities after insert or update or delete
  on public.opportunities for each row execute function public.trg_capture_admin_audit();
