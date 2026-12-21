/* global process, console */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const stage2 = JSON.parse(fs.readFileSync(path.join(ROOT, 'curriculum/stage2_register.json'), 'utf8'));
const research = JSON.parse(fs.readFileSync(path.join(ROOT, 'curriculum/research_source_register.json'), 'utf8'));
const videoMap = JSON.parse(fs.readFileSync(path.join(ROOT, 'curriculum/embedded_video_mapping.json'), 'utf8'));

const errors = [];
const fail = (m) => errors.push(m);

const allLessonIds = new Set(stage2.courses.flatMap((c) => c.phases.flatMap((p) => p.lessons.map((l) => l.lesson_id))));
const mappedLessonIds = new Set(research.lesson_source_mappings.map((m) => m.lesson_id));

// 1. Every single one of 184 lessons must have at least 1 research source mapping row
if (allLessonIds.size !== 184) fail(`Expected 184 baseline lessons, got ${allLessonIds.size}`);
for (const lid of allLessonIds) {
  if (!mappedLessonIds.has(lid)) fail(`Lesson missing research mapping: ${lid}`);
}

// 2. Check all embedded video mapping records match videoProvider.js constraints
const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const seenVideos = new Set();
for (const [lid, entry] of Object.entries(videoMap.by_lesson_id)) {
  if (!allLessonIds.has(lid)) fail(`Unknown lesson_id in embedded_video_mapping.json: ${lid}`);
  for (const v of entry.videos) {
    if (v.provider !== 'youtube') fail(`${lid}: unsupported provider ${v.provider}`);
    if (!YT_ID_RE.test(v.videoId)) fail(`${lid}: invalid videoId ${v.videoId}`);
    if (!v.embedUrl.startsWith('https://www.youtube-nocookie.com/embed/')) fail(`${lid}: invalid embedUrl ${v.embedUrl}`);
    if (!v.dateChecked) fail(`${lid}: missing dateChecked on ${v.videoId}`);
    if (seenVideos.has(v.videoId)) fail(`Duplicate videoId reused across lessons: ${v.videoId}`);
    seenVideos.add(v.videoId);
  }
}

// 3. Check gap register math reconciles exactly to 184
const g = research.gap_register;
const accounted =
  g.lessons_with_verified_primary_video.length +
  g.lessons_pending_video_sourcing.length +
  g.lessons_marked_video_not_needed.length;
if (accounted !== 184) fail(`Gap register total ${accounted} !== 184`);

// 4. Confirm rejected unofficial reupload is NOT present in embedded_video_mapping.json
if (seenVideos.has('fYShhSPRAxU')) fail('Rejected third-party reupload fYShhSPRAxU leaked into embedded_video_mapping.json');

console.log(`Validated research register: ${research.lesson_source_mappings.length} rows across ${mappedLessonIds.size}/184 lessons`);
console.log(`Validated embedded videos: ${seenVideos.size} unique verified videos across ${Object.keys(videoMap.by_lesson_id).length} lessons`);
console.log(`Gap register reconciliation: ${g.lessons_with_verified_primary_video.length} verified + ${g.lessons_pending_video_sourcing.length} pending + ${g.lessons_marked_video_not_needed.length} not_needed = ${accounted}`);
if (errors.length) {
  console.error(`FAILED (${errors.length} errors):`, errors);
  process.exit(1);
}
console.log('RESEARCH & VIDEO REGISTER VALIDATION PASSED (0 errors)');
