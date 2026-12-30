-- Supabase proposal package (not an applied migration): rollback_20261221_flagship_14_curriculum_restructure.sql.
-- Full documentation: docs/codebase/04-DATABASE-SUPABASE.md
-- =============================================================================
-- NON-DESTRUCTIVE LOGICAL ROLLBACK: 20261221_flagship_14_curriculum_restructure
-- Restores pre-Step-2 state from curriculum_restructure_backup without deleting
-- any rows (new draft shells are parked as 'archived' at offset positions).
-- =============================================================================
begin;

do $$
begin
  if to_regclass('curriculum_restructure_backup.phases_before') is null then
    raise exception 'curriculum_restructure_backup.phases_before does not exist.';
  end if;
end $$;

-- 1. Park newly added Step 2 shells safely as archived (zero deletes)
update public.lessons
set position = case when position < 2000 then position + 2000 else position end,
    publication_status = 'archived'
where id in (
    '14158bd6-5227-57f7-9ad0-a45ffc6aec88'::uuid,
    'cd2fa496-6a62-50b3-836c-c28861d9ab4a'::uuid,
    '5335ddae-3b01-5784-bfd8-90b2fcc7bac1'::uuid,
    '8e39212d-1473-51f4-a78c-938607980b61'::uuid,
    '476494de-9096-5808-977c-691e6e958256'::uuid,
    '220afda3-ff73-55c9-b428-cb146b847bc1'::uuid,
    'a28e6d9d-9604-5778-8e0a-0c47d29c514e'::uuid,
    'acde8527-a3bd-54ca-9783-ebb28945c71a'::uuid,
    'f260f208-47a1-5b86-93f4-a843ebb1a0b2'::uuid,
    '12d3eee2-4dac-5030-bc07-7aaaa1dd889d'::uuid,
    '9c65f738-b7b0-5036-add0-07c2a74ca684'::uuid,
    'eae90588-70db-553f-bab2-b260eada44aa'::uuid,
    '9a8c4f06-e967-5535-b1cc-e349990a2829'::uuid,
    '35669e21-c40f-54b3-8049-1132dc6351e7'::uuid,
    'c0866237-cb6b-5c37-a724-5599d6c8cca9'::uuid,
    '51bc571f-944b-5ce0-8c93-f9e6e460d4af'::uuid,
    '93c3ed1b-e133-516e-85a8-b1aa4f486b1b'::uuid,
    'f99b3c33-f8a0-5cc5-b7d4-1c96192080aa'::uuid,
    '9d116002-1d53-586e-8258-48975951e81a'::uuid,
    '9626fdb3-04b4-5d3a-beef-832209ce58ed'::uuid,
    'dd90d5cc-d985-5f76-89b5-13dcf1874389'::uuid,
    'eff003d4-b147-501f-be70-fe0812edffb7'::uuid,
    'ad2df8e3-1be6-52a8-9d2c-f017ca4a0577'::uuid,
    '70b7a035-3327-57de-94ad-adc02c2cc865'::uuid,
    '75ef668f-031e-5ecc-b832-95f77a2ac3bc'::uuid,
    '62074022-aabb-5933-bbe2-111184268d10'::uuid,
    'dc65b060-dde3-581b-b910-7bfaf770c4d4'::uuid,
    '81e96dce-a732-5ade-9292-f0cd137187cf'::uuid,
    'a2cb5593-b3e5-5fd2-9382-5742388dc926'::uuid,
    '0066be12-b956-5506-a2a1-a4562bc329b8'::uuid,
    '666bf41d-0cbb-5e7b-b2f0-8d070ad37fce'::uuid,
    'e2dd2bad-0c96-5d9b-957b-6c73ea84da87'::uuid,
    'f9f92c4e-77df-5879-a245-9da850c97b48'::uuid,
    '10dbaa17-2444-5abb-9f27-6ffcd29cb3d9'::uuid,
    '654005c9-7781-554b-b88a-fef3208695a8'::uuid,
    '4ad98f57-045b-51ee-9e5c-56bd55bcce48'::uuid,
    '6dbfef39-68f6-529b-855b-d730bfe8a31c'::uuid,
    'a49a52af-0b11-5453-9deb-f72573a1ef72'::uuid,
    '59bea9a9-3136-509f-ae60-efc1f0e80171'::uuid,
    'de3824a2-32ea-5cb4-8036-27cd251bb190'::uuid,
    '3cff1995-6b76-5f09-9162-0ebde3840f09'::uuid,
    'fee439cf-8202-5e36-8ae7-c9ed9a2794df'::uuid,
    '007e93c2-a169-5e21-b407-60f7651f5c33'::uuid,
    'e2e48b3a-3112-5a01-ac06-7c3e7337e55d'::uuid,
    'acbd0657-3983-515f-a703-569f6f237712'::uuid,
    'c2d98784-dd13-55a2-a927-71c620c67ea9'::uuid,
    '07c7a9ef-9330-550f-b233-7bbd401d8f68'::uuid,
    '185ccf19-df98-592e-b289-93209019073a'::uuid
  );

update public.phases
set position = case when position < 2000 then position + 2000 else position end,
    publication_status = 'archived'
where id in ('4d1617d4-aa72-5225-a395-02d5843d4cbf'::uuid, 'ed5e14d0-d8e8-5715-a6f8-1a7f0f357f05'::uuid, '681080b3-6ff5-563f-98ec-62630d1f8f4c'::uuid, 'ee3f0c12-f751-5e1e-a4c1-94a35df1361c'::uuid, 'e1af8265-2b01-573b-8550-2b0136ef2229'::uuid, 'c2ee965f-4247-5729-a4c8-2c38a3cdda83'::uuid);

-- 2. Offset existing flagship phases/lessons/activities before restoring pre-Step-2 positions
update public.phases p
set position = p.position + 1000
from curriculum_restructure_backup.phases_before b
where p.id = b.id
  and p.position < 1000;

update public.lessons l
set position = l.position + 1000
from curriculum_restructure_backup.lessons_before b
where l.id = b.id
  and l.position < 1000;

update public.activities a
set position = a.position + 1000
from curriculum_restructure_backup.activities_before b
where a.id = b.id
  and a.position < 1000;

-- 3. Restore courses, phases, lessons, activities, challenges from snapshot
update public.courses c
set title = b.title, updated_at = b.updated_at
from curriculum_restructure_backup.courses_before b
where c.id = b.id;

update public.phases p
set position = b.position,
    title = b.title,
    publication_status = b.publication_status
from curriculum_restructure_backup.phases_before b
where p.id = b.id;

update public.lessons l
set phase_id = b.phase_id,
    position = b.position,
    title = b.title,
    publication_status = b.publication_status
from curriculum_restructure_backup.lessons_before b
where l.id = b.id;

update public.activities a
set phase_id = b.phase_id,
    position = b.position,
    lesson_id = b.lesson_id
from curriculum_restructure_backup.activities_before b
where a.id = b.id;

update public.challenges ch
set phase_id = b.phase_id
from curriculum_restructure_backup.challenges_before b
where ch.id = b.id;

commit;
