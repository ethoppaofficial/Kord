#!/usr/bin/env node
/* global process, console, fetch, AbortSignal */
/**
 * Live YouTube embeddability & metadata verifier.
 * Uses YouTube's official oEmbed endpoint + embed page check (no API key needed).
 * Never fabricates titles, channels, or embeddability results.
 */

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;

export async function verifyYouTubeVideo(videoId) {
  if (!YOUTUBE_ID_RE.test(videoId)) {
    return { videoId, ok: false, embeddable: 'no', verification_status: 'inaccessible', reason: 'Invalid 11-char ID' };
  }
  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const embedUrl = `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1`;
  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`;
  const checkedAt = new Date().toISOString().slice(0, 10);

  try {
    const res = await fetch(oembedUrl, { signal: AbortSignal.timeout(8000) });
    if (res.status === 401 || res.status === 403) {
      return { videoId, watchUrl, embedUrl, ok: false, embeddable: 'no', verification_status: 'verified', reason: `oEmbed HTTP ${res.status} (embedding disabled or restricted)`, date_checked: checkedAt };
    }
    if (!res.ok) {
      return { videoId, watchUrl, embedUrl, ok: false, embeddable: 'no', verification_status: 'inaccessible', reason: `oEmbed HTTP ${res.status}`, date_checked: checkedAt };
    }
    const meta = await res.json();

    // Secondary check on actual embed endpoint html for unavailable/error markers
    let embedCheck = 'yes';
    let embedNote = 'oEmbed HTTP 200';
    try {
      const eRes = await fetch(`https://www.youtube.com/embed/${videoId}`, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(8000),
      });
      if (!eRes.ok) {
        embedCheck = 'unverified';
        embedNote = `oEmbed 200, embed page HTTP ${eRes.status}`;
      } else {
        const html = await eRes.text();
        if (/"playableInEmbed":false|"status":"UNPLAYABLE"|"status":"LOGIN_REQUIRED"/i.test(html)) {
          embedCheck = 'no';
          embedNote = 'Embed page indicates playback disabled/login required';
        } else if (/"playableInEmbed":true/i.test(html)) {
          embedCheck = 'yes';
          embedNote = 'oEmbed 200 + playableInEmbed:true confirmed';
        } else {
          embedCheck = 'yes';
          embedNote = 'oEmbed 200 + embed HTML HTTP 200 (no restriction flags)';
        }
      }
    } catch {
      embedCheck = 'unverified';
      embedNote = 'oEmbed 200; embed HTML check timed out';
    }

    return {
      videoId,
      watchUrl,
      embedUrl,
      ok: embedCheck === 'yes',
      title: meta.title,
      author_name: meta.author_name,
      author_url: meta.author_url,
      embeddable: embedCheck,
      verification_status: embedCheck === 'yes' ? 'verified' : 'partially_verified',
      verification_note: embedNote,
      date_checked: checkedAt,
    };
  } catch (err) {
    return {
      videoId,
      watchUrl,
      embedUrl,
      ok: false,
      embeddable: 'unverified',
      verification_status: 'inaccessible',
      reason: String(err?.message || err),
      date_checked: checkedAt,
    };
  }
}

// CLI mode: pass one or more YouTube IDs or URLs
if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  if (!args.length) {
    console.error('Usage: node verify_youtube_candidates.mjs <videoId|url> [...]');
    process.exit(1);
  }
  const ids = args.map((raw) => {
    if (YOUTUBE_ID_RE.test(raw)) return raw;
    const m = raw.match(/(?:v=|youtu\.be\/|\/embed\/|\/shorts\/)([A-Za-z0-9_-]{11})/);
    return m ? m[1] : raw;
  });
  const results = await Promise.all(ids.map((id) => verifyYouTubeVideo(id)));
  console.log(JSON.stringify(results, null, 2));
}
