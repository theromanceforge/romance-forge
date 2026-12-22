import { describe, it, expect, beforeAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadCatalog, pageMeta } from '../scripts/share-meta.mjs';

vi.mock('../src/auth/supabaseClient.js', () => ({
  getSupabaseClient: () => null,
  isSupabaseConfigured: () => false,
  __resetSupabaseClientForTests: () => {},
}));

// Scribe's final catalog copy (voice-checked Oct 9). Exact text.
const BLURB = {
  'until-the-quiet-breaks':
    "Fifteen years gone. One letter that never quite asks you to come home. In Somerton the rain hasn't changed, and neither, it seems, has the man who stayed.",
  'what-the-sister-kept':
    "Seven years of Harborwick fog. Then a detective on your doorstep who says your name like it's evidence.",
  'the-living-key':
    'The witch school at Ashmere hums with old wards and older secrets. Tonight you stand your trial before the whole cliff, and the man they send for you does not look away.',
  'the-soft-alibi':
    'Crownspire is all glass and good manners. The wine is open, the hour is late, and the man across the hall needs you to remember tonight exactly his way.',
  'tin-star-cold-night':
    "Three weeks after you ran from your own wedding night, your face turns up on a murder handbill. The disgraced ex-marshal who works the ranch where you're hiding is using it to light the stove.",
  'off-the-clock':
    "You're an ER doctor on forced leave, hiding in a beach cottage on Pelican Shoal after the summer crowds have gone. You've stopped eating. Then Hollis Tillett, the man who manages the place, pockets your phone and cooks you eggs. And a storm is coming.",
  'called-home':
    "You've been home thirteen days, and you own your father's ball club. His biggest partner wants the aging catcher gone before he catches a hundred and ten games and locks in next year's salary. Then the team leaves on a twelve-day road trip, and you go with it.",
  'never-made-a-move':
    "You're maid of honor at your sister's wedding on a Maine island, and your engagement ended last month. You came off the ferry alone. Eli Keene, the best man, is waiting on the dock. He has stood beside you for six years, and he has never made a move.",
  'worth-the-wait':
    "Every woman in Cutler Gap has tried to get the lieutenant to look up from his saw. He has never so much as taken a casserole. The only woman who hasn't noticed buys her tree from his mother every December and never brings it inside. Six years he's been waiting. Six Decembers she's been working. Christmas Eve is the one night she can't hide, and the one night she's finally off.",
  'null-corridor':
    'Two surveyors alone on a company ship, mapping a stretch of dark no one has ever crossed. Then the ship starts failing, and something out there answers back.',
};
const SHORT = {
  'until-the-quiet-breaks': 'Fifteen years gone. One letter. A town in the rain, and the man who stayed.',
  'the-living-key': "The wards are singing wrong—and the handler they send for you won't look away.",
  'what-the-sister-kept': 'Seven years of fog. A detective who already knows your name.',
  'the-soft-alibi': 'A late knock. An open bottle. A neighbor who needs your version of tonight.',
  'tin-star-cold-night': 'A murder handbill with your face. A disgraced marshal. A blizzard coming.',
  'off-the-clock': "A doctor who's stopped eating. A man who cooks for her. A storm on the way.",
  'called-home': "Your father's team. His catcher. A hundred and ten games.",
  'never-made-a-move': 'A wedding week. An empty chair. The best man who never made a move.',
  'worth-the-wait': "Six years of waiting. One tree she's never brought inside.",
  'null-corridor': 'Two of you. One failing ship. And something in the dark that answers back.',
};
const HOOK = {
  'until-the-quiet-breaks': 'Somerton rain. John Shaw still waiting. A quiet that wants to break— on your terms.',
  'the-living-key': 'Ashmere. Cassian Rook. The wards are singing wrong.',
  'what-the-sister-kept': 'Harborwick fog. William Akers at the door. A secret seven years deep.',
  'the-soft-alibi': 'Crownspire glass. Nolan Greer across the hall. A story he needs you to tell his way.',
  'tin-star-cold-night': 'Montana Territory, January 1887. Gideon Pruett at the stove. Riders at the gate, and a blizzard coming in.',
  'off-the-clock': 'Pelican Shoal in October. Hollis Tillett in your kitchen. Your phone in his pocket.',
  'called-home': 'Bellwater in July. Reid Garrity behind the plate. A board that wants him gone by the deadline.',
  'never-made-a-move': 'Kittiwake Island in September. Eli Keene on the dock. A week with nowhere to hide.',
  'worth-the-wait': 'Cutler Gap in December. Ezra Whitlock on a ladder. A pie, a pager, and a tree that stays on the porch.',
  'null-corridor': 'Alone on the Solace with Torren Kael, mapping a dark no ship has crossed.',
};

let mod;
beforeAll(async () => {
  window.scrollTo = () => {};
  document.body.innerHTML = '<div id="app"></div>';
  mod = await import('../src/main.js');
}, 60000);

describe('catalog teaser copy (Scribe final)', () => {
  it('blurb, blurbShort and hook match Scribe exactly', () => {
    for (const c of mod.CATALOG) {
      expect(c.blurb, c.id).toBe(BLURB[c.id]);
      expect(c.blurbShort, c.id).toBe(SHORT[c.id]);
      expect(c.hook, c.id).toBe(HOOK[c.id]);
    }
  });

  it('old hook-spoiling phrases are gone from blurbs and hooks', () => {
    const text = mod.CATALOG.map((c) => `${c.blurb} ${c.blurbShort} ${c.hook}`).join(' ');
    for (const spoiler of [/missing sister/i, /cold case/i, /where Vivienne went/i, /Mrs\. Greer/i, /neighbor-mistress/i, /living key could/i, /Renny/]) {
      expect(text).not.toMatch(spoiler);
    }
  });

  it('share previews (og/twitter description) use the new blurb', () => {
    const catalog = loadCatalog(readFileSync(join(__dirname, '../src/main.js'), 'utf8'));
    for (const c of catalog) {
      expect(c.blurb).toBe(BLURB[c.id]);
      expect(pageMeta('/romance-forge/', c).description).toBe(BLURB[c.id]);
    }
  });

  it('selected card renders full blurb + phone one-liner (CSS swaps them <640px)', () => {
    mod.setState({ view: 'landing', storyId: 'the-soft-alibi' });
    const card = document.querySelector('[data-testid="story-the-soft-alibi"]');
    expect(card.querySelector('[data-testid="blurb-full"]').textContent).toBe(BLURB['the-soft-alibi']);
    expect(card.querySelector('[data-testid="blurb-short"]').textContent).toBe(SHORT['the-soft-alibi']);
    const css = readFileSync(join(__dirname, '../src/styles.css'), 'utf8');
    expect(css).toMatch(
      /\.page\.landing\.cover-landing \.catalog-card \.story-card-blurb\.blurb-full\s*\{\s*display:\s*block;\s*-webkit-line-clamp:\s*unset;/,
    );
    // Must out-rank `.page.landing.cover-landing .catalog-card .story-card-blurb`
    // (display:-webkit-box line clamp), which otherwise shows both spans.
    expect(css).toMatch(
      /\.page\.landing\.cover-landing \.catalog-card \.story-card-blurb\.blurb-short\s*\{\s*display:\s*none;/,
    );
    expect(css).toMatch(
      /@media \(max-width: 639px\)\s*\{\s*\.story-card-blurb\.blurb-full,\s*\.page\.landing\.cover-landing \.catalog-card \.story-card-blurb\.blurb-full\s*\{\s*display:\s*none;/,
    );
  });
});

describe('cover alt + badge (Chief-approved, spoiler-free)', () => {
  it('SA/SK cover alt text and SA badge', () => {
    const by = Object.fromEntries(mod.CATALOG.map((c) => [c.id, c]));
    expect(by['the-soft-alibi'].coverAlt).toBe('The Soft Alibi — Crownspire glass at a late hour');
    expect(by['what-the-sister-kept'].coverAlt).toBe('What the Sister Kept — a doorway in Harborwick fog');
    expect(by['the-soft-alibi'].badge).toBe('10 endings · Warm & Hot / Glass-tower romance');
  });
});
