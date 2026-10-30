#!/usr/bin/env node
/**
 * Lint Null Corridor scenes for outline/planning voice, Soft Alibi bleed,
 * padded repeats, pasted refrains, label-voice narration, and unique word band.
 * Flags:
 *  - Choice-telegraph closers: "She could … Or …" (last ~2 paragraphs)
 *  - Meta / outline words in text, textHot, choice labels, titles
 *  - Duplicate paragraphs within text / textHot
 *  - Duplicate 6+ word sentences within a version
 *  - 6+ word sentences pasted across 3+ scenes
 *  - Label-voice phrases (equal weight, signal mud, …)
 *  - Unique word count (duplicate paragraphs removed) outside 900–1,200
 * Literal exceptions (reported separately, not errors): see LITERAL_OK
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DIR = path.join(ROOT, 'artifacts/stories/null-corridor/scenes');

const META = [
  { re: /\bforks?\b/i, term: 'fork' },
  { re: /\bhinges?\b/i, term: 'hinge' },
  { re: /\bromance hinge\b/i, term: 'romance hinge' },
  { re: /\bbranches?\b/i, term: 'branch' },
  { re: /\bbeats?\b/i, term: 'beat' },
  { re: /\bpayoffs?\b/i, term: 'payoff' },
  { re: /\bsandbags?(?:ged|ging)?\b/i, term: 'sandbag' },
  { re: /\bobstruction\b/i, term: 'obstruction' },
  { re: /\binquiry(?:-shaped)?\b/i, term: 'inquiry' },
  { re: /\bmetaphorical\b/i, term: 'metaphorical' },
  { re: /\bpaths?\b/i, term: 'path' },
  { re: /\bSoft Alibi\b/, term: 'Soft Alibi' },
  { re: /\bthis branch\b/i, term: 'this branch' },
  { re: /\bHot path\b|\bWarm path\b/, term: 'spice-path' },
];

/** Substrings where a flagged term is plainly literal / in-world OK. */
const LITERAL_OK = [
  /flight path/i,
  /cable path/i,
  /nav(?:igation)? path/i,
  /return path/i,
  /send path/i,
  /queue path/i,
  /uplink path/i,
  /data path/i,
  /signal path/i,
  /heart(?:beat)/i,
];

const LABEL_PHRASES = [
  { re: /equal weight/i, term: 'equal weight' },
  { re: /signal mud/i, term: 'signal mud' },
  { re: /negligence or signal/i, term: 'negligence or signal' },
  { re: /\bor both\b/i, term: 'or both' },
  { re: /(?<![A-Za-z])Ambiguous\.(?![A-Za-z])/g, term: 'ambiguous.' },
  { re: /(?<![A-Za-z])Tightening\.(?![A-Za-z])/g, term: 'tightening.' },
  { re: /mid-want/i, term: 'mid-want' },
  { re: /body-POV/i, term: 'body-POV' },
];

const UNIQUE_MIN = 900;
const UNIQUE_MAX = 1200;

function isLiteralOk(sentence, term) {
  if (term === 'beat' && /\bheartbeats?\b|\bheartbeat\b/i.test(sentence)) return true;
  if (term === 'path') {
    return LITERAL_OK.some((r) => r.test(sentence));
  }
  return false;
}

function paragraphs(text) {
  return String(text || '')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

function normalizePara(p) {
  return p.replace(/\s+/g, ' ').trim();
}

function splitSentences(text) {
  const flat = String(text || '').replace(/\s+/g, ' ').trim();
  if (!flat) return [];
  // Split on sentence-ending punctuation followed by whitespace or end.
  const parts = flat.split(/(?<=[.!?])\s+/);
  return parts.map((s) => s.trim()).filter(Boolean);
}

function wordCount(text) {
  return String(text || '')
    .split(/\s+/)
    .filter(Boolean).length;
}

function uniqueWordCount(text) {
  const seen = new Set();
  const kept = [];
  for (const p of paragraphs(text)) {
    const k = normalizePara(p);
    if (!seen.has(k)) {
      seen.add(k);
      kept.push(p);
    }
  }
  return wordCount(kept.join(' '));
}

function telegraphHits(text) {
  const paras = paragraphs(text);
  const hits = [];
  for (const p of paras) {
    if (/\bShe could\b/i.test(p) && /\bOr she could\b/i.test(p)) {
      hits.push(p.slice(0, 140));
    }
  }
  for (const p of paras.slice(-3)) {
    if (/\bShe could\b/i.test(p) && /\bOr\b|\bor she could\b|—or\b/i.test(p)) {
      if (!hits.includes(p.slice(0, 140))) hits.push(p.slice(0, 140));
    }
    if (
      /\bShe could\b[^.]{10,200}(?:—or|\bor\b)/i.test(p) &&
      /choose|fork|mute|listen|walk|shield|chase|open|refuse|take|keep|hunt|drip|admit|cooperat/i.test(p)
    ) {
      if (!hits.includes(p.slice(0, 140))) hits.push(p.slice(0, 140));
    }
  }
  for (const p of paras.slice(-4)) {
    if (/Those are (the|my) (roads|offers|choices)/i.test(p) || /\bThose two\.\b/i.test(p)) {
      if (!hits.includes(p.slice(0, 140))) hits.push('[menu] ' + p.slice(0, 120));
    }
    if (/\b(Break up slash|break apart or break open|Break-open or soft-net)\b/i.test(p)) {
      if (!hits.includes(p.slice(0, 140))) hits.push('[sa-echo] ' + p.slice(0, 120));
    }
  }
  return hits;
}

function metaHits(surface, text) {
  const hits = [];
  const exceptions = [];
  const s = String(text || '');
  for (const { re, term } of META) {
    let m;
    const r = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
    while ((m = r.exec(s))) {
      const start = Math.max(0, m.index - 40);
      const snip = s.slice(start, m.index + m[0].length + 40).replace(/\s+/g, ' ');
      if (isLiteralOk(snip, term)) {
        exceptions.push({ surface, term, snip });
      } else {
        hits.push({ surface, term, snip });
      }
    }
  }
  return { hits, exceptions };
}

function duplicateParagraphHits(field, text) {
  const counts = new Map();
  for (const p of paragraphs(text)) {
    const k = normalizePara(p);
    if (!counts.has(k)) counts.set(k, { count: 0, sample: p.slice(0, 100) });
    counts.get(k).count++;
  }
  const hits = [];
  for (const [, v] of counts) {
    if (v.count > 1) {
      hits.push({
        field,
        kind: 'dup-para',
        detail: `×${v.count}: ${v.sample}`,
        count: v.count,
      });
    }
  }
  return hits;
}

function duplicateSentenceHits(field, text) {
  const counts = new Map();
  for (const s of splitSentences(text)) {
    const words = s.split(/\s+/).filter(Boolean);
    if (words.length < 6) continue;
    const k = normalizePara(s).toLowerCase();
    if (!counts.has(k)) counts.set(k, { count: 0, sample: s.slice(0, 120), words: words.length });
    counts.get(k).count++;
  }
  const hits = [];
  for (const [, v] of counts) {
    if (v.count > 1) {
      hits.push({
        field,
        kind: 'dup-sentence',
        detail: `×${v.count} (${v.words}w): ${v.sample}`,
        count: v.count,
      });
    }
  }
  return hits;
}

function labelHits(field, text) {
  const hits = [];
  const s = String(text || '');
  for (const { re, term } of LABEL_PHRASES) {
    const r = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
    let m;
    while ((m = r.exec(s))) {
      const start = Math.max(0, m.index - 30);
      const snip = s.slice(start, m.index + m[0].length + 30).replace(/\s+/g, ' ');
      hits.push({ field, kind: 'label', term, snip });
    }
  }
  return hits;
}

const files = fs.readdirSync(DIR).filter((f) => /^scene.*\.js$/.test(f)).sort();
const report = {
  errors: [],
  exceptions: [],
  telegraph: 0,
  meta: 0,
  dupPara: 0,
  dupSentence: 0,
  refrain: 0,
  label: 0,
  wordBand: 0,
  uniqueWords: {},
};

/** Collect 6+ word sentences per scene (union of text+textHot keys → scene set built later). */
const sentenceToScenes = new Map();
const scenePayloads = [];

for (const file of files) {
  const mod = await import(pathToFileURL(path.join(DIR, file)).href + '?t=' + Date.now());
  const sc = mod.default;
  scenePayloads.push(sc);

  report.uniqueWords[sc.id] = {};

  for (const field of ['text', 'textHot']) {
    for (const t of telegraphHits(sc[field])) {
      report.telegraph++;
      report.errors.push({ id: sc.id, field, kind: 'telegraph', detail: t });
    }
    const { hits, exceptions } = metaHits(field, sc[field]);
    report.meta += hits.length;
    report.errors.push(...hits.map((h) => ({ id: sc.id, ...h, kind: 'meta' })));
    report.exceptions.push(...exceptions.map((e) => ({ id: sc.id, ...e })));

    for (const h of duplicateParagraphHits(field, sc[field])) {
      report.dupPara++;
      report.errors.push({ id: sc.id, ...h });
    }
    for (const h of duplicateSentenceHits(field, sc[field])) {
      report.dupSentence++;
      report.errors.push({ id: sc.id, ...h });
    }
    for (const h of labelHits(field, sc[field])) {
      report.label++;
      report.errors.push({ id: sc.id, ...h });
    }

    const uniq = uniqueWordCount(sc[field]);
    report.uniqueWords[sc.id][field] = uniq;
    if (uniq < UNIQUE_MIN || uniq > UNIQUE_MAX) {
      report.wordBand++;
      report.errors.push({
        id: sc.id,
        field,
        kind: 'word-band',
        detail: `unique words ${uniq} (need ${UNIQUE_MIN}–${UNIQUE_MAX})`,
        count: uniq,
      });
    }

    // Track sentences for cross-scene refrain check (per scene, once)
    const seenInScene = new Set();
    for (const s of splitSentences(sc[field])) {
      const words = s.split(/\s+/).filter(Boolean);
      if (words.length < 6) continue;
      const k = normalizePara(s).toLowerCase();
      if (seenInScene.has(k)) continue;
      seenInScene.add(k);
      if (!sentenceToScenes.has(k)) sentenceToScenes.set(k, { sample: s.slice(0, 120), scenes: new Set() });
      sentenceToScenes.get(k).scenes.add(sc.id);
    }
  }

  const { hits: th, exceptions: te } = metaHits('title', sc.title || '');
  report.meta += th.length;
  report.errors.push(...th.map((h) => ({ id: sc.id, ...h, kind: 'meta' })));
  report.exceptions.push(...te.map((e) => ({ id: sc.id, ...e })));
  for (const c of sc.choices || []) {
    for (const field of ['text', 'textHot']) {
      const { hits, exceptions } = metaHits(`choice:${c.id}.${field}`, c[field] || '');
      report.meta += hits.length;
      report.errors.push(...hits.map((h) => ({ id: sc.id, ...h, kind: 'meta' })));
      report.exceptions.push(...exceptions.map((e) => ({ id: sc.id, ...e })));
    }
  }
}

// Cross-scene refrains: sentence in 3+ different scenes
for (const [, v] of sentenceToScenes) {
  if (v.scenes.size >= 3) {
    report.refrain++;
    report.errors.push({
      id: [...v.scenes].sort().join(','),
      field: 'cross',
      kind: 'refrain',
      detail: `in ${v.scenes.size} scenes: ${v.sample}`,
      count: v.scenes.size,
      scenes: [...v.scenes].sort(),
    });
  }
}

const failCount =
  report.telegraph +
  report.meta +
  report.dupPara +
  report.dupSentence +
  report.refrain +
  report.label +
  report.wordBand;

const mode = process.argv.includes('--json') ? 'json' : 'text';
if (mode === 'json') {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`Null Corridor lint: ${files.length} scenes`);
  console.log(`  telegraph closers: ${report.telegraph}`);
  console.log(`  meta hits:         ${report.meta}`);
  console.log(`  dup paragraphs:    ${report.dupPara}`);
  console.log(`  dup sentences:     ${report.dupSentence}`);
  console.log(`  cross refrains:    ${report.refrain}`);
  console.log(`  label phrases:     ${report.label}`);
  console.log(`  word-band fails:   ${report.wordBand}`);
  console.log(`  literal exceptions:${report.exceptions.length}`);
  console.log(`  TOTAL FAIL:       ${failCount}`);
  const byKind = {};
  for (const e of report.errors) {
    const k =
      e.kind === 'telegraph'
        ? 'telegraph'
        : e.kind === 'meta'
          ? e.term || 'meta'
          : e.kind === 'label'
            ? 'label:' + e.term
            : e.kind;
    byKind[k] = (byKind[k] || 0) + 1;
  }
  console.log('  by term:', byKind);
  if (report.exceptions.length) {
    console.log('\nLiteral exceptions:');
    for (const e of report.exceptions.slice(0, 30)) {
      console.log(`  ${e.id} [${e.term}] …${e.snip}…`);
    }
    if (report.exceptions.length > 30) console.log(`  … +${report.exceptions.length - 30} more`);
  }
  console.log('\nUnique word counts:');
  for (const id of Object.keys(report.uniqueWords).sort()) {
    const u = report.uniqueWords[id];
    const mark = (n) => (n < UNIQUE_MIN || n > UNIQUE_MAX ? ' FAIL' : '');
    console.log(`  ${id}  Warm=${u.text}${mark(u.text)}  Hot=${u.textHot}${mark(u.textHot)}`);
  }
  if (report.errors.length) {
    console.log('\nFirst 60 errors:');
    for (const e of report.errors.slice(0, 60)) {
      console.log(
        `  ${e.id}.${e.field || e.surface} [${e.kind}${e.term ? ':' + e.term : ''}] ${e.detail || e.snip || ''}`,
      );
    }
    if (report.errors.length > 60) console.log(`  … +${report.errors.length - 60} more`);
  }
  process.exitCode = failCount > 0 ? 1 : 0;
}
