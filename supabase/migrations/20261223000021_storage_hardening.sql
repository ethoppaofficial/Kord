-- Supabase migration (applied in filename order; do not edit after applying): 20261223000021_storage_hardening.sql.
-- Full documentation: docs/codebase/04-DATABASE-SUPABASE.md
-- 20261223000021_storage_hardening.sql
-- Storage policies audit fixes (2026-12-23). Snapshot of pre-change bucket,
-- policies and function definitions: schema storage_audit_backup_20261223.
--
-- 1. Learners could delete a draft-referenced evidence object directly via
--    the Storage API, leaving a dangling lesson_assignment_submission_files
--    row. The legitimate draft-removal flow deletes the file row first
--    (remove_lesson_assignment_draft_file) and only then removes the object,
--    so protecting draft-referenced objects too does not break it.
-- 2. Extension/MIME agreement was enforced only in the frontend. The lesson
--    assignment RPCs check extension and MIME against the assignment
--    allowlists independently, so a direct-API upload of e.g. x.pdf with
--    Content-Type image/png could be attached. A trigger now enforces the
--    pairing on the file row itself, whichever path created it.
-- 3. submit_challenge_evidence (migration 17) regressed versus migration 11:
--    no storage owner check, no cross-submission reuse check, and the
--    extension was taken from the client-supplied file name. A trigger on
--    submissions restores those checks from the storage object itself
--    without rewriting the RPC.
-- 4. The upload policy only excluded AAL2 admins (not is_admin()), so a
--    suspended learner, or the admin at AAL1, could still upload orphan
--    objects they could never attach. Uploads now require an active
--    learner, matching attach/submit RPCs; no legitimate flow uploads
--    outside those RPCs.

-- ---------------------------------------------------------------------------
-- 1. Protect draft-referenced objects from learner deletion
-- ---------------------------------------------------------------------------
drop policy if exists "evidence_delete_own_or_admin" on storage.objects;
create policy "evidence_delete_own_or_admin"
on storage.objects for delete to authenticated
using (
  bucket_id = 'evidence'
  and (
    public.is_admin()
    or (
      (storage.foldername(name))[1] = auth.uid()::text
      and not exists (
        select 1
        from public.submissions s
        where s.file_path = storage.objects.name
      )
      and not exists (
        select 1
        from public.lesson_assignment_submission_files f
        where f.storage_path = storage.objects.name
      )
    )
  )
);

-- ---------------------------------------------------------------------------
-- 2. Extension <-> MIME pairing (mirrors MIME_EXTENSION_MAP in validators.js
--    and the evidence bucket allowed_mime_types)
-- ---------------------------------------------------------------------------
create or replace function public.evidence_mime_matches_extension(
  p_mime text,
  p_ext text
)
returns boolean
language sql
immutable
set search_path = pg_catalog
as $$
  select case lower(coalesce(p_ext, ''))
    when 'pdf' then lower(coalesce(p_mime, '')) = 'application/pdf'
    when 'png' then lower(coalesce(p_mime, '')) = 'image/png'
    when 'jpg' then lower(coalesce(p_mime, '')) = 'image/jpeg'
    when 'jpeg' then lower(coalesce(p_mime, '')) = 'image/jpeg'
    when 'webp' then lower(coalesce(p_mime, '')) = 'image/webp'
    when 'txt' then lower(coalesce(p_mime, '')) = 'text/plain'
    when 'md' then lower(coalesce(p_mime, '')) = 'text/markdown'
    when 'markdown' then lower(coalesce(p_mime, '')) = 'text/markdown'
    when 'csv' then lower(coalesce(p_mime, '')) = 'text/csv'
    when 'zip' then lower(coalesce(p_mime, '')) = 'application/zip'
    when 'docx' then lower(coalesce(p_mime, '')) =
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    when 'mp3' then lower(coalesce(p_mime, '')) = 'audio/mpeg'
    when 'wav' then lower(coalesce(p_mime, '')) = 'audio/wav'
    when 'm4a' then lower(coalesce(p_mime, '')) = 'audio/mp4'
    when 'webm' then lower(coalesce(p_mime, '')) in ('audio/webm', 'video/webm')
    when 'ogg' then lower(coalesce(p_mime, '')) = 'audio/ogg'
    when 'mp4' then lower(coalesce(p_mime, '')) in ('video/mp4', 'audio/mp4')
    when 'mov' then lower(coalesce(p_mime, '')) = 'video/quicktime'
    else false
  end;
$$;

revoke all on function public.evidence_mime_matches_extension(text, text) from public, anon;

create or replace function public.trg_validate_lesson_assignment_file_mime()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ext text := lower(coalesce(
    nullif(regexp_replace(new.storage_path, '^.*\.', ''), new.storage_path), ''));
  v_mime text := lower(trim(coalesce(new.detected_mime_type, '')));
begin
  if v_mime = '' then
    select lower(coalesce(o.metadata ->> 'mimetype', ''))
      into v_mime
      from storage.objects o
     where o.bucket_id = 'evidence' and o.name = new.storage_path;
    v_mime := coalesce(v_mime, '');
  end if;

  if not public.evidence_mime_matches_extension(v_mime, v_ext) then
    raise exception 'File extension ".%" does not match MIME type "%"',
      v_ext, coalesce(nullif(v_mime, ''), 'unknown');
  end if;

  return new;
end;
$$;

revoke all on function public.trg_validate_lesson_assignment_file_mime() from public, anon;

drop trigger if exists trg_validate_lesson_assignment_file_mime
  on public.lesson_assignment_submission_files;
create trigger trg_validate_lesson_assignment_file_mime
  before insert or update of storage_path, detected_mime_type
  on public.lesson_assignment_submission_files
  for each row
  execute function public.trg_validate_lesson_assignment_file_mime();

-- ---------------------------------------------------------------------------
-- 3. Challenge submission file linkage: object must exist, belong to the
--    submitting learner, carry a bucket-allowed extension matching its
--    stored MIME type, and not be reused across learners/challenges.
-- ---------------------------------------------------------------------------
create or replace function public.trg_validate_challenge_submission_file()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_obj record;
  v_ext text;
  v_mime text;
begin
  if new.file_path is null or trim(new.file_path) = '' then
    return new;
  end if;

  v_ext := lower(coalesce(
    nullif(regexp_replace(new.file_path, '^.*\.', ''), new.file_path), ''));

  select o.owner, o.owner_id, o.metadata
    into v_obj
    from storage.objects o
   where o.bucket_id = 'evidence' and o.name = new.file_path;

  if not found then
    raise exception 'Uploaded evidence file not found in private storage';
  end if;

  if (v_obj.owner is not null and v_obj.owner <> new.user_id)
     or (nullif(v_obj.owner_id, '') is not null
         and v_obj.owner_id <> new.user_id::text) then
    raise exception 'Uploaded evidence file is not owned by the submitting learner';
  end if;

  v_mime := lower(coalesce(nullif(trim(coalesce(v_obj.metadata ->> 'mimetype', '')), ''), ''));
  if not public.evidence_mime_matches_extension(v_mime, v_ext) then
    raise exception 'File extension ".%" does not match MIME type "%"',
      v_ext, coalesce(nullif(v_mime, ''), 'unknown');
  end if;

  if exists (
    select 1
      from public.submissions s
     where s.file_path = new.file_path
       and s.id <> new.id
       and (s.user_id <> new.user_id or s.challenge_id <> new.challenge_id)
  ) then
    raise exception 'Uploaded evidence file cannot be reused across submissions';
  end if;

  return new;
end;
$$;

revoke all on function public.trg_validate_challenge_submission_file() from public, anon;

drop trigger if exists trg_validate_challenge_submission_file
  on public.submissions;
create trigger trg_validate_challenge_submission_file
  before insert or update of file_path
  on public.submissions
  for each row
  execute function public.trg_validate_challenge_submission_file();

-- ---------------------------------------------------------------------------
-- 4. Uploads require an active learner (was: merely not an AAL2 admin)
-- ---------------------------------------------------------------------------
drop policy if exists "evidence_upload_own_folder" on storage.objects;
create policy "evidence_upload_own_folder"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'evidence'
  and public.is_active_learner()
  and position('..' in name) = 0
  and left(name, 1) <> '/'
  and coalesce(array_length(string_to_array(name, '/'), 1), 0) >= 2
  and (storage.foldername(name))[1] = auth.uid()::text
  and lower(storage.extension(name)) = any(array[
    'pdf','png','jpg','jpeg','webp','txt','md','csv','zip','docx',
    'mp3','wav','m4a','webm','ogg','mp4','mov'
  ])
);
