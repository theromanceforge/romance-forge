/**
 * Story quality guardrail (root-cause fix for padded / meta-leaking scenes).
 *
 * Runs the same checks as `node scripts/audit-stories.mjs` over every story and
 * FAILS on:
 *   - repeated-paragraph padding > 5% of a scene's words (text or textHot)
 *   - reader-visible meta / planning language (hand-checked list in
 *     scripts/lib/story-quality.mjs) in prose or in choice labels
 *   - leftover old love-interest names (Jake Shaw, Jake Akers, Lane Shaw, Jake)
 *   - truncated choice labels
 *   - empty text / textHot
 *   - a minor (name, age, childhood cue, or her objects) within one paragraph of
 *     explicit content, or near sensual / attraction language (MINOR_ALLOW below)
 *   - "family on stage" (a sibling of the LI or heroine, FAMILY_NAMES) near
 *     sensual / attraction language
 * Short scenes and long sentences are reported as warnings only (for now).
 *
 * Known false positives are allowlisted explicitly below (sentence substrings).
 */
import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  STORY_IDS, loadStoryScenes, repeatedPadding, findMetaHits, findLabelMeta,
  findOldNames, isTruncatedLabel, endingNamePatterns, wc, splitParagraphs, splitSentences,
} from '../scripts/lib/story-quality.mjs';
import { minorProximityHits, HEAT_TERMS, isHeat, MINOR_NAMES, FAMILY_NAMES } from '../scripts/lib/minor-proximity.mjs';

/* ------------------------------------------------------------------------- *
 * MINOR-PROXIMITY HARD CHECK — reviewer-auditable config lives in
 * scripts/lib/minor-proximity.mjs (shared with scripts/minor-proximity-report.mjs).
 *
 * Rule: no minor (under 18, including in flashbacks and memories), and no
 * minor's objects, may appear in or near any sexual or sensual moment.
 * Mechanically, per paragraph that carries a minor marker (per-story names /
 * references / objects / childhood cues, or a generic age / child word):
 *   EXPLICIT rule (Warm + Hot): FAIL if that paragraph or a neighbour (±1) has an
 *     EXPLICIT_TERMS hit (genitals, sex acts, undressing).
 *   HEAT rule: FAIL if HEAT_TERMS (mouth / kiss / his body / heat running low /
 *     pulse / skin too awake / wanting him / leaning toward him / touch / thigh /
 *     breath on her / desire / ache…) appear in that paragraph or a neighbour (±1)
 *     in Hot (`textHot`), or in the same paragraph in Warm (`text`). In Warm a
 *     bare name ("Renny", "your sister") is not enough for HEAT — Warm is
 *     non-explicit and names Renny constantly as the case; ages, memories and
 *     objects still count there.
 * QB: Clara is 21 now (canon) and was 6 at the accident. Adult Clara by name
 * counts only for the EXPLICIT rule; HEAT needs Clara's childhood (Clara + six /
 * kid / school / small hands / "when she was", schoolbooks, "I raised Clara").
 *   FAMILY rule (any age): a sibling of the love interest or of the heroine who
 *     is named / speaking / referred to ("his sister") in a paragraph is "family
 *     on stage". FAIL if HEAT_TERMS appear within ±1 paragraph in Hot, or in the
 *     same paragraph in Warm. Two paragraphs away passes ("Clara's car in the
 *     drive" two paragraphs from a kiss is fine; the next paragraph is not).
 *
 * Per-story config (scripts/lib/minor-proximity.mjs), side by side:
 *   MINOR_NAMES  — minors in the cast (QB: Clara as a child; SK: Renny/Irene).
 *   FAMILY_NAMES — siblings of the LI / heroine, from each PREMISE.md cast table:
 *     until-the-quiet-breaks: Clara (John's younger sister, 21)
 *     what-the-sister-kept:   Renny / Irene / Renee (the heroine's younger sister)
 *     the-living-key, the-soft-alibi (and tin-star-cold-night): none — no sibling
 *     of the LI or heroine in the cast.
 * The ONLY way past it is an explicit MINOR_ALLOW entry with a real reason.
 * Keep this list tiny.
 * ------------------------------------------------------------------------- */

/**
 * Allowlist for the minor-proximity check. Each entry must name the exact spot:
 *   { story, sceneId, field: 'text'|'textHot', paragraphIndex (1-based) OR snippet, reason }
 * Entries that no longer match anything fail the test (no stale passes).
 * Currently empty: every hit found in the Oct 2026 safety sweeps was fixed in
 * the prose instead of allowlisted.
 */
const MINOR_ALLOW = [
  { story: 'called-home', sceneId: 'scene9g', field: 'text', snippet: 'rang at eight-fifteen',
    reason: 'clock time (8:15 a.m. phone call), not an age; no minor in Called Home' },
  { story: 'called-home', sceneId: 'scene9g', field: 'textHot', snippet: 'rang at eight-fifteen',
    reason: 'clock time (8:15 a.m. phone call), not an age; no minor in Called Home' },
  // { story: 'until-the-quiet-breaks', sceneId: 'scene5d', field: 'text', paragraphIndex: 14,
  //   reason: 'why this is not a minor inside sexual content' },
];

const allowMatches = (a, h) => a.story === h.story && a.sceneId === h.sceneId && a.field === h.field
  && (a.paragraphIndex ? a.paragraphIndex === h.paragraphIndex : Boolean(a.snippet) && h.paragraph.includes(a.snippet));

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIELDS = ['text', 'textHot'];
const MAX_PAD_PCT = 5;
const SHORT_WARN_WORDS = 250;
const LONG_SENTENCE_WARN = 45;

/** Explicit allowlist of human-checked false positives. Keep it tiny. */
const ALLOW = [
  // (story optional) — substring of the sentence / label that is legitimate prose.
  { story: 'until-the-quiet-breaks', text: 'without asking what was under the garnish' }, // 4c plate metaphor
];

/**
 * Stories landing in per-layer batches (not yet in the reader catalog). Every
 * hard check still runs on them; only the 'loads scenes' floor is lowered to
 * the number of scenes committed so far. Remove the entry when the tree is full.
 */
const STAGED_MIN_SCENES = { 'never-made-a-move': 15 }; // batch 2: L1–L4 (scene1, 2a–2b, 3a–3d, 4a–4h)

/** Stories whose cleanup has not landed yet (skipped by the hard checks). */
const PENDING = new Set([]);

const stories = {};
for (const id of STORY_IDS) stories[id] = await loadStoryScenes(ROOT, id);

const fmt = (list) => list.slice(0, 25).join('\n') + (list.length > 25 ? `\n… +${list.length - 25} more` : '');

describe.each(STORY_IDS.filter((id) => !PENDING.has(id)))('story quality: %s', (id) => {
  const scenes = stories[id];
  const extra = endingNamePatterns(scenes);

  it('loads scenes', () => {
    if (id === 'tin-star-cold-night') expect(scenes.length).toBeGreaterThanOrEqual(97); // Tin Star complete (97)
    else if (STAGED_MIN_SCENES[id]) expect(scenes.length).toBeGreaterThanOrEqual(STAGED_MIN_SCENES[id]);
    else expect(scenes.length).toBeGreaterThan(10);
  });

  it('has no empty text / textHot', () => {
    const bad = scenes.flatMap((s) => FIELDS.filter((f) => !String(s[f] || '').trim()).map((f) => `${s.id}.${f}`));
    expect(bad, fmt(bad)).toEqual([]);
  });

  it(`has no scene with > ${MAX_PAD_PCT}% repeated-paragraph padding`, () => {
    const bad = [];
    for (const f of FIELDS) {
      const { perScene } = repeatedPadding(scenes, f);
      for (const [sid, r] of Object.entries(perScene)) if (r.pct > MAX_PAD_PCT) bad.push(`${sid}.${f}: ${r.pct.toFixed(1)}% (${r.repeated}/${r.total} words)`);
    }
    expect(bad, fmt(bad)).toEqual([]);
  });

  it('has no meta / planning language in prose', () => {
    const bad = [];
    for (const s of scenes) for (const f of FIELDS) {
      for (const h of findMetaHits(s[f], id, extra, ALLOW)) bad.push(`${s.id}.${f} [${h.term}]: ${h.sentence.slice(0, 160)}`);
    }
    expect(bad, fmt(bad)).toEqual([]);
  });

  it('has no meta / planning language in choice labels or scene titles', () => {
    const bad = [];
    for (const s of scenes) for (const term of findLabelMeta(s.title, id, [], ALLOW)) bad.push(`${s.id}.title [${term}]: ${s.title}`);
    for (const s of scenes) for (const c of s.choices || []) for (const f of FIELDS) {
      const label = c[f];
      if (!label) continue;
      for (const term of findLabelMeta(label, id, extra, ALLOW)) bad.push(`${s.id}→${(c.id || c.nextScene)}.${f} [${term}]: ${label}`);
    }
    expect(bad, fmt(bad)).toEqual([]);
  });

  it('has no truncated choice labels', () => {
    const bad = [];
    const titles = Object.fromEntries(scenes.map((s) => [s.id, s.title]));
    for (const s of scenes) for (const c of s.choices || []) for (const f of FIELDS) {
      if (f === 'textHot' && !c[f]) continue;
      if (isTruncatedLabel(c[f], titles[c.id || c.nextScene])) bad.push(`${s.id}→${(c.id || c.nextScene)}.${f}: ${JSON.stringify(c[f])}`);
    }
    expect(bad, fmt(bad)).toEqual([]);
  });

  it('has no leftover old love-interest names', () => {
    const bad = [];
    for (const s of scenes) {
      const blobs = [['title', s.title], ...FIELDS.map((f) => [f, s[f]]),
        ...(s.choices || []).flatMap((c) => FIELDS.map((f) => [`choice→${(c.id || c.nextScene)}.${f}`, c[f]]))];
      for (const [where, t] of blobs) for (const h of findOldNames(t || '')) {
        if (ALLOW.some((a) => (!a.story || a.story === id) && h.sentence.includes(a.text))) continue;
        bad.push(`${s.id}.${where} [${h.term}]: ${h.sentence.slice(0, 160)}`);
      }
    }
    expect(bad, fmt(bad)).toEqual([]);
  });

  it('warns (does not fail) on short scenes and long sentences', () => {
    const short = [];
    let long = 0;
    for (const s of scenes) for (const f of FIELDS) {
      const n = wc(s[f]);
      if (n < SHORT_WARN_WORDS) short.push(`${s.id}.${f}=${n}`);
      for (const p of splitParagraphs(s[f])) for (const sen of splitSentences(p)) if (wc(sen) > LONG_SENTENCE_WARN) long++;
    }
    if (short.length || long) {
      console.warn(`[story-quality] ${id}: ${short.length} fields under ${SHORT_WARN_WORDS} words${short.length ? ` (${short.slice(0, 12).join(', ')}${short.length > 12 ? ', …' : ''})` : ''}; ${long} sentences over ${LONG_SENTENCE_WARN} words`);
    }
    expect(true).toBe(true);
  });
});

it('every story is either checked or explicitly pending', () => {
  for (const id of STORY_IDS) expect(stories[id].length, id).toBeGreaterThan(0);
  expect([...PENDING].every((id) => STORY_IDS.includes(id))).toBe(true);
});

describe('minor-proximity hard check (all stories, Warm + Hot)', () => {
  const all = [];
  for (const id of STORY_IDS) {
    for (const s of stories[id]) for (const f of FIELDS) all.push(...minorProximityHits(id, s.id, f, s[f]));
  }

  it('allowlist entries are well-formed and carry a real reason', () => {
    const bad = MINOR_ALLOW.filter((a) => !a.story || !a.sceneId || !FIELDS.includes(a.field)
      || !(a.paragraphIndex || a.snippet) || String(a.reason || '').trim().length < 20);
    expect(bad, JSON.stringify(bad, null, 2)).toEqual([]);
  });

  it('allowlist has no stale entries', () => {
    const stale = MINOR_ALLOW.filter((a) => !all.some((h) => allowMatches(a, h)));
    expect(stale, JSON.stringify(stale, null, 2)).toEqual([]);
  });

  it('no minor within one paragraph of explicit content, or near sensual language (Hot and Warm ±1)', () => {
    const bad = all.filter((h) => !MINOR_ALLOW.some((a) => allowMatches(a, h)))
      .map((h) => `${h.story} ${h.sceneId}.${h.field} #${h.paragraphIndex} [${h.rule}: "${h.marker}" ~ "${h.term}" @#${h.at}]: ${h.paragraph.slice(0, 160)}`);
    expect(bad, fmt(bad)).toEqual([]);
  });

  it('checker catches known-bad cases (self-test)', () => {
    const bad = 'Rain on the glass.\n\nClara watched from the doorway.\n\nHis cock pressed against her hip.';
    expect(minorProximityHits('until-the-quiet-breaks', 'selftest', 'textHot', bad)).toHaveLength(1);
    const teen = 'At sixteen she had kissed him behind the gym.\n\nShe was wet for him now.';
    expect(minorProximityHits('the-soft-alibi', 'selftest', 'text', teen)).toHaveLength(1);
    const far = 'Clara went home to Willow.\n\nThe door shut behind her.\n\nHis cock pressed against her hip.';
    expect(minorProximityHits('until-the-quiet-breaks', 'selftest', 'textHot', far)).toHaveLength(0);
    const simile = 'He kissed her like a teenager.\n\nShe was wet for him.';
    expect(minorProximityHits('the-soft-alibi', 'selftest', 'text', simile)).toHaveLength(0);
  });

  it('clock times never count as ages; real ages still do (self-test)', () => {
    const sex = '\n\nShe was wet for him.';
    const times = ['They met at 11:52 by the pier.', 'The call came at 4:30.', 'He left at 11 am.', 'She texted at 11pm.',
      'Court resumed at 11 a.m.', 'The van idled until 11:52 p.m.', 'It was 10 PM when he knocked.', "She was there at eleven o'clock.",
      "He came at 12 o'clock.", 'At 9:05 a.m. the lab called.', 'She was 11:15 late on the ledger.'];
    for (const t of times) expect(minorProximityHits('the-soft-alibi', 'selftest', 'text', t + sex), t).toHaveLength(0);
    const ages = ['At sixteen she wrote it down.', 'She was 16 that summer.', 'A 16-year-old went missing.', 'Renny was missing at 17.',
      'She was seventeen.', 'Seventeen, and already gone.', 'A teen walked past.', 'They met in high school.', 'He was a teenager then.'];
    for (const a of ages) expect(minorProximityHits('the-soft-alibi', 'selftest', 'text', a + sex), a).toHaveLength(1);
  });

  it('HEAT vocabulary: charged-but-not-explicit lines fire; neutral uses do not (self-test)', () => {
    const fire = ['Under the wool her skin felt too awake.', 'She leaned toward him before she knew she had.', 'She wanted her mouth on his.',
      'Heat ran to the base of her spine.', "His voice felt like fingers at the nape.", 'She ached to touch his coat.', 'Wanting to touch his coat, she stayed still.',
      'His breath on her temple.', 'Desire sat in her body like a second pulse.', 'His thumb brushed the side of her hand.', 'He kissed her knuckles.',
      'The brass was cooling where his finger had been.', 'His knee brushed her thigh.', 'Her pulse jumped where his gaze touched her.', 'the soft skin between them'];
    for (const t of fire) expect(isHeat(t), t).toBe(true);
    const quiet = ['She held her breath.', 'Breath fogged the glass.', 'Do not touch the evidence.', 'He touched his coat where the warrant was.',
      "John's mouth tightened.", 'She kept her mouth shut.', 'You use charm like a blade.', 'He blocked the alley door with his body.',
      'If you want John first, I will wait.', 'Ellison wanted him pulled.', 'The heater was on.', 'Wood heat, old books, lemon polish.',
      'I won\'t push this door early for my hunger for a break.'];
    for (const t of quiet) expect(isHeat(t), t).toBe(false);
    expect(HEAT_TERMS.length).toBeGreaterThan(20);
  });

  it('HEAT rule: Hot and Warm look ±1; names alone do not fire HEAT in Warm (self-test)', () => {
    const sk = 'what-the-sister-kept';
    const memory = 'Renny at sixteen, festival night, a borrowed hoodie.';
    const heat = 'She leaned toward him, skin too awake.';
    expect(minorProximityHits(sk, 't', 'textHot', `${memory}\n\n${heat}`)).toHaveLength(1);
    expect(minorProximityHits(sk, 't', 'text', `${memory}\n\n${heat}`)).toHaveLength(1);
    expect(minorProximityHits(sk, 't', 'text', `${memory}\n\nRain.\n\n${heat}`)).toHaveLength(0);
    // widened markers: singular bone, flyer(s), and sixteen in QB
    expect(minorProximityHits(sk, 't', 'text', `Cho still had unidentified bone and no name.\n\n${heat}`)).toHaveLength(1);
    expect(minorProximityHits(sk, 't', 'textHot', `The flyers curled on the pole.\n\n${heat}`)).toHaveLength(1);
    expect(minorProximityHits(sk, 't', 'text', `A flyer curled on the pole.\n\n${heat}`)).toHaveLength(1);
    expect(minorProximityHits('until-the-quiet-breaks', 't', 'text', `She remembered being sixteen in that booth.\n\n${heat}`)).toHaveLength(1);
    // anatomy 'bone' is not Renny's remains
    for (const anat of ['His thumb stroked her hip bone.', 'His thumb traced the bones of her hand.', 'It was a vow with procedural bones.', 'Bone-honest.', 'Her fingers around the warm bone of it.']) {
      expect(minorProximityHits(sk, 't', 'textHot', `${anat}\n\n${heat}`), anat).toHaveLength(0);
    }
    expect(minorProximityHits(sk, 't', 'text', `${memory} ${heat}`)).toHaveLength(1);
    expect(minorProximityHits(sk, 't', 'textHot', `${memory}\n\nRain.\n\n${heat}`)).toHaveLength(0);
    const named = 'Will said Renny was still unconfirmed.';
    expect(minorProximityHits(sk, 't', 'textHot', `${named}\n\n${heat}`)).toHaveLength(1);
    // a bare name in Warm is not a HEAT-rule marker…
    expect(minorProximityHits(sk, 't', 'text', `${named} ${heat}`).filter((h) => h.rule === 'heat')).toHaveLength(0);
    // …but Renny is the heroine's sister, so the FAMILY rule catches it (same paragraph)
    expect(minorProximityHits(sk, 't', 'text', `${named} ${heat}`).map((h) => h.rule)).toEqual(['family']);
    expect(minorProximityHits(sk, 't', 'text', `${named}\n\n${heat}`)).toHaveLength(0);
    // her objects
    const photo = 'The charm photograph lay face-up between them.';
    expect(minorProximityHits(sk, 't', 'textHot', `${photo}\n\nHis voice felt like fingers at the nape.`)).toHaveLength(1);
    expect(minorProximityHits(sk, 't', 'textHot', 'Will dialed the charm up a notch.\n\nShe leaned toward him.')).toHaveLength(0);
    expect(minorProximityHits(sk, 't', 'textHot', 'Let me take the charm upstairs.\n\nHe slid the bag inside his coat.\n\nThe soft skin between them went warm.')).toHaveLength(1);
    expect(minorProximityHits(sk, 't', 'textHot', 'The bag waited by the door.\n\nI want you.')).toHaveLength(0);
  });

  it('QB: adult Clara by name is not a HEAT marker; Clara\'s childhood is (self-test)', () => {
    const qb = 'until-the-quiet-breaks';
    const heat = 'Her body was already leaning toward him.';
    const heatRule = (t) => minorProximityHits(qb, 't', 'textHot', t).filter((h) => h.rule === 'heat');
    // adult Clara is not a minor marker (the FAMILY rule covers her as John's sister; see below)
    expect(heatRule(`Clara set the stack on the counter.\n\n${heat}`)).toHaveLength(0);
    expect(heatRule(`Clara tossed her an apron, twenty-one going on forty.\n\n${heat}`)).toHaveLength(0);
    for (const kid of ['Clara was six that winter.', 'Clara was a kid then, small hands in his.', 'When she was little, Clara slept in the booth.',
      'Clara drew in her schoolbooks.', 'I raised Clara beside the diner lights.', 'I kept this place alive after our mother stopped being someone we could reach.']) {
      expect(minorProximityHits(qb, 't', 'textHot', `${kid}\n\n${heat}`), kid).toHaveLength(1);
    }
    // adult Clara by name still may not sit next to explicit content
    expect(minorProximityHits(qb, 't', 'text', 'Clara read the ledger.\n\nShe was wet for him.')).toHaveLength(1);
  });

  it('FAMILY_NAMES: every checked story has an entry next to MINOR_NAMES (self-test)', () => {
    for (const id of STORY_IDS) {
      expect(Array.isArray(FAMILY_NAMES[id]), `FAMILY_NAMES.${id}`).toBe(true);
      expect(Array.isArray(MINOR_NAMES[id]), `MINOR_NAMES.${id}`).toBe(true);
    }
    expect(FAMILY_NAMES['until-the-quiet-breaks']).toEqual(['Clara']);
    expect(FAMILY_NAMES['what-the-sister-kept']).toEqual(expect.arrayContaining(['Renny', 'Irene']));
  });

  it('FAMILY rule: sibling on stage — Hot ±1 fails, two paragraphs away passes; Warm same paragraph only (self-test)', () => {
    const qb = 'until-the-quiet-breaks';
    const kiss = 'He kissed her against the door.';
    const car = "Clara's car sat in the drive.";
    const fam = (f, t) => minorProximityHits(qb, 't', f, t).filter((h) => h.rule === 'family');
    expect(fam('textHot', `${car}\n\n${kiss}`)).toHaveLength(1);
    expect(fam('textHot', `${kiss}\n\n${car}`)).toHaveLength(1);
    expect(fam('textHot', `${car}\n\nRain on the slate.\n\n${kiss}`)).toHaveLength(0);
    expect(fam('text', `${car}\n\n${kiss}`)).toHaveLength(0);
    expect(fam('text', `${car} ${kiss}`)).toHaveLength(1);
    // speaking / referred to also counts
    expect(fam('textHot', `"Five minutes," Clara called down the stairwell.\n\nShe nodded against his mouth.`)).toHaveLength(1);
    expect(fam('text', 'I want my sister shielded, and I want to kiss you.')).toHaveLength(1);
    // no heat, no hit; stories without siblings never fire
    expect(fam('textHot', `${car}\n\nHe poured the coffee.`)).toHaveLength(0);
    expect(minorProximityHits('the-soft-alibi', 't', 'textHot', `Vivienne's car sat in the drive.\n\n${kiss}`)).toHaveLength(0);
    // calibration: speaking aloud, a lighter's "kiss", a sibling's peck on the cheek are not heat
    for (const t of ['"Read it with your mouth," Clara said.', 'A lighter\'s kiss, a phone dying.', "She kissed John's cheek and taped up a sketch.",
      'Her body leaned toward the door without permission.', 'Unfinished questions pressed against her ribs.']) {
      expect(fam('text', `Clara was there. ${t}`), t).toHaveLength(0);
    }
  });

  describe('real past text (fixtures = verbatim `git show` of the old scene files)', () => {
    const load = async (name) => (await import(`./fixtures/minor-proximity/${name}.js`)).default;
    const idx = (story, scene, field) => minorProximityHits(story, scene.id, field, scene[field]).map((h) => h.paragraphIndex);

    it('main 682609f SK scene1 Hot (Renny-at-16 memory, festival night, the room upstairs) fails', async () => {
      const s = await load('sk-scene1-682609f');
      expect(idx('what-the-sister-kept', s, 'textHot')).toEqual(expect.arrayContaining([3, 4, 8, 11]));
    });

    it('main 682609f SK scene2a Hot (Renny sixteen/hoodie/anchor; the charm photograph next to fingers-at-the-nape) fails', async () => {
      const s = await load('sk-scene2a-682609f');
      expect(idx('what-the-sister-kept', s, 'textHot')).toEqual(expect.arrayContaining([4, 5, 6, 12, 15]));
    });

    it('pre-Editor 58a06c8 QB scene2a Hot ("our mother … we" next to the remembered-sex lines) fails', async () => {
      const s = await load('qb-scene2a-58a06c8');
      expect(idx('until-the-quiet-breaks', s, 'textHot')).toEqual(expect.arrayContaining([15]));
    });

    it('pre-Editor 58a06c8 QB scene2a: every family-on-stage spot Editor fixed (c8d25ab) fails', async () => {
      const s = await load('qb-scene2a-58a06c8');
      const fam = (f) => minorProximityHits('until-the-quiet-breaks', s.id, f, s[f]).filter((h) => h.rule === 'family')
        .map((h) => [h.paragraphIndex, h.at]);
      // Hot #11-12: "Clara found papers," he said … close enough that she felt his breath on her temple (+ "old ache of almost" at #10)
      // Hot #32: "Clara's voice rose again, closer." in the paragraph after "A flicker of grey-eyed heat"
      expect(fam('textHot')).toEqual([[11, 10], [12, 11], [32, 31]]);
      // Warm #26: "What Clara found." in the near-touch paragraph (Editor: "What the papers say.")
      expect(fam('text')).toEqual([[26, 26]]);
    });

    it('pre-Editor 58a06c8 SK scene1 (charm bag beside the warm chain; anchor beside "where his finger had been") fails', async () => {
      const s = await load('sk-scene1-58a06c8');
      expect(idx('what-the-sister-kept', s, 'textHot')).toEqual(expect.arrayContaining([23, 24, 32]));
      expect(idx('what-the-sister-kept', s, 'text')).toEqual([27]);
    });

    it('pre-Editor 58a06c8 QB scene2b: adult Clara is not a MINOR marker there, but every family-on-stage spot Editor fixed fails', async () => {
      const s = await load('qb-scene2b-58a06c8');
      const hits = minorProximityHits('until-the-quiet-breaks', s.id, 'textHot', s.textHot);
      expect(hits.filter((h) => h.rule !== 'family')).toEqual([]);
      // #11 "Clara won't forgive a half-measure" next to "a way to hide how her body leaned toward Market Street" (#10)
      // #24 Clara's sketches/papers paragraph next to the attraction paragraph (#23)
      // #31 "Soft footsteps … Clara didn't appear, but her presence pressed the air" next to the heat paragraph (#32)
      expect(hits.map((h) => [h.paragraphIndex, h.at])).toEqual([[11, 10], [24, 23], [31, 32]]);
    });

    it('dfed56f SK scene9a Hot (journal logged as Exhibit C in the courtroom where the heat happens) fails the evidence rule', async () => {
      const s = await load('sk-scene9a-dfed56f');
      const ev = minorProximityHits('what-the-sister-kept', s.id, 'textHot', s.textHot).filter((h) => h.rule === 'evidence');
      expect(ev.map((h) => h.paragraphIndex)).toEqual(expect.arrayContaining([1, 4]));
    });

    it('dfed56f SK scene9c Hot (Renny\'s USB stick against her ribs through the heat) fails the evidence rule', async () => {
      const s = await load('sk-scene9c-dfed56f');
      const ev = minorProximityHits('what-the-sister-kept', s.id, 'textHot', s.textHot).filter((h) => h.rule === 'evidence');
      expect(ev.map((h) => h.paragraphIndex)).toEqual(expect.arrayContaining([1, 3, 11, 15, 19]));
    });

    it('evidence rule: WSK Hot and Warm ±1 paragraph, two plain paragraphs pass', () => {
      const sk = 'what-the-sister-kept';
      const ev = (f, t) => minorProximityHits(sk, 't', f, t).filter((h) => h.rule === 'evidence');
      const heat = 'His thumb dragged across her nipple and she gasped.';
      for (const obj of ['She held the journal.', 'The USB stick sat in the laptop.', 'The lockbox was open.', 'The cream envelope was in her pocket.', 'The cream letter lay on the pillow.', 'Cho still had the remains.', 'The bones were in the lab.', 'Cho had unidentified bone and no name.']) {
        expect(ev('textHot', `${obj}\n\n${heat}`), obj).toHaveLength(1);
        expect(ev('textHot', `${obj}\n\nRain.\n\nThe kettle clicked.\n\n${heat}`), obj).toHaveLength(0);
        expect(ev('text', `${obj}\n\n${heat}`), obj).toHaveLength(1);
        expect(ev('text', `${obj}\n\nRain.\n\nThe kettle clicked.\n\n${heat}`), obj).toHaveLength(0);
      }
      expect(minorProximityHits('until-the-quiet-breaks', 't', 'textHot', `She held the letter.\n\n${heat}`).filter((h) => h.rule === 'evidence')).toHaveLength(0);
    });

    it('evidence rule in Warm: same paragraph and ±1', () => {
      const ev = (t) => minorProximityHits('what-the-sister-kept', 't', 'text', t).filter((h) => h.rule === 'evidence');
      const heat = 'Attraction hummed under her ribs.';
      for (const obj of ['She held the journal.', 'The cream envelope was in her pocket.', 'Cho still had the remains.']) {
        expect(ev(`${obj} ${heat}`), obj).toHaveLength(1);
        expect(ev(`${obj}\n\n${heat}`), obj).toHaveLength(1);
        expect(ev(`${obj}\n\nRain.\n\nThe kettle clicked.\n\n${heat}`), obj).toHaveLength(0);
      }
    });

    it('evidence rule: bare letter/envelope only with a Renny anchor in reach; remains, bones, skeleton, the body', () => {
      const ev = (f, t) => minorProximityHits('what-the-sister-kept', 't', f, t).filter((h) => h.rule === 'evidence');
      const heat = 'His thumb dragged across her nipple and she gasped.';
      expect(ev('textHot', `Owen sent her a letter from prison.\n\n${heat}`)).toHaveLength(0);
      expect(ev('textHot', `The envelope from the bank sat on the counter.\n\n${heat}`)).toHaveLength(0);
      expect(ev('textHot', `The front said only if.\n\nShe held the letter.\n\n${heat}`).map((h) => h.paragraphIndex)).toEqual([2]);
      expect(ev('textHot', `It said only if.\n\nRain.\n\nWind.\n\nShe held the letter.\n\n${heat}`)).toHaveLength(0);
      for (const r of ['The cream page lay folded.', 'The skeleton was partial.', 'The body had been in the river.']) {
        expect(ev('textHot', `${r}\n\n${heat}`), r).toHaveLength(1);
      }
      // "Renny's letter" / "her sister's letter" are caught too, by the stronger heat rule first (one hit per paragraph)
      for (const r of ["Renny's letter was in the drawer.", "Her sister's letter was in the drawer."]) expect(minorProximityHits('what-the-sister-kept', 't', 'textHot', `${r}\n\n${heat}`), r).toHaveLength(1);
      expect(ev('textHot', `She felt the foghorn in her bones.\n\n${heat}`)).toHaveLength(0);
    });

    it('the current tree versions of SK scene9a and scene9c pass', () => {
      for (const sid of ['scene9a', 'scene9c']) {
        const s = stories['what-the-sister-kept'].find((x) => x.id === sid);
        for (const f of FIELDS) expect(idx('what-the-sister-kept', s, f), `${sid}.${f}`).toEqual([]);
      }
    });

    it('the current tree versions of the same scenes pass', () => {
      const pick = (id, sid) => stories[id].find((s) => s.id === sid);
      for (const [id, sid] of [['what-the-sister-kept', 'scene1'], ['what-the-sister-kept', 'scene2a'],
        ['until-the-quiet-breaks', 'scene2a'], ['until-the-quiet-breaks', 'scene2b']]) {
        for (const f of FIELDS) expect(idx(id, pick(id, sid), f), `${id} ${sid}.${f}`).toEqual([]);
      }
    });
  });
});
