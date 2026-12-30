-- Supabase migration (applied in filename order; do not edit after applying): 20261223000020_admin_organisation_profile_detail.sql.
-- Full documentation: docs/codebase/04-DATABASE-SUPABASE.md
-- Admin organisation profile detail: extend admin_list_organisations with
-- owner identity, membership list and listing summaries so an administrator
-- can inspect the full employer profile before verifying. Additive and
-- idempotent; the RPC remains AAL2-admin-only via is_admin().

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
      'ownerName', (select coalesce(p.full_name, p.first_name)
        from public.organisation_members m
        join public.profiles p on p.id = m.user_id
        where m.organisation_id = o.id and m.member_role = 'owner'
          and m.membership_status = 'active'
        order by m.created_at limit 1),
      'members', coalesce((select jsonb_agg(jsonb_build_object(
          'name', coalesce(p.full_name, p.first_name),
          'memberRole', m.member_role,
          'membershipStatus', m.membership_status,
          'joinedAt', m.created_at) order by m.created_at)
        from public.organisation_members m
        join public.profiles p on p.id = m.user_id
        where m.organisation_id = o.id), '[]'::jsonb),
      'listings', coalesce((select jsonb_agg(jsonb_build_object(
          'id', op.id, 'title', op.title, 'status', op.status,
          'createdAt', op.created_at, 'publishedAt', op.published_at)
          order by op.created_at desc)
        from public.opportunities op
        where op.organisation_id = o.id), '[]'::jsonb),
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
