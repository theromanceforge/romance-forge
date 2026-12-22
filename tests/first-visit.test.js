import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// Deterministic: no live Supabase (no network setState→render mid-test).
vi.mock('../src/auth/supabaseClient.js', () => ({
  getSupabaseClient: () => null,
  isSupabaseConfigured: () => false,
  __resetSupabaseClientForTests: () => {},
}));

const $ = (sel) => document.querySelector(sel);

function typeName(value) {
  const input = /** @type {HTMLInputElement} */ ($('[data-testid="name-input"]'));
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function pickSpice(value) {
  const radio = /** @type {HTMLInputElement} */ ($(`[data-testid="spice-${value}"]`));
  radio.checked = true;
  radio.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('first visit: landing → Begin', () => {
  let mod;

  beforeAll(async () => {
    window.scrollTo = () => {};
    Element.prototype.scrollIntoView = () => {};
    document.body.innerHTML = '<div id="app"></div>';
    sessionStorage.clear();
    mod = await import('../src/main.js');
    await Promise.resolve();
  }, 60000);

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    mod.setState({
      view: 'landing',
      storyId: 'the-soft-alibi',
      spice: '',
      playerName: '',
      path: [],
      _pendingResume: false,
      _pendingWhatIfReplay: null,
      savePromptVisible: false,
    });
  });

  it('keeps a typed name when Warm/Hot is picked afterwards (landing re-render)', () => {
    typeName('Jess');
    pickSpice('warm');
    expect(mod.state.spice).toBe('warm');
    expect(/** @type {HTMLInputElement} */ ($('[data-testid="name-input"]')).value).toBe('Jess');
  });

  it('keeps a typed name when a story card is picked afterwards', () => {
    typeName('Jess');
    /** @type {HTMLButtonElement} */ ($('[data-testid="story-the-living-key"]')).click();
    expect(mod.state.storyId).toBe('the-living-key');
    expect(/** @type {HTMLInputElement} */ ($('[data-testid="name-input"]')).value).toBe('Jess');
  });

  it('keeps a typed name across async re-renders (reviews/auth refresh)', () => {
    typeName('Jess');
    mod.setState({ readersSay: [] });
    mod.render();
    expect(/** @type {HTMLInputElement} */ ($('[data-testid="name-input"]')).value).toBe('Jess');
  });

  it('name then Warm then Begin reaches scene 1 of The Soft Alibi', () => {
    typeName('Jess');
    pickSpice('warm');
    /** @type {HTMLFormElement} */ ($('#start-form')).requestSubmit();
    expect(mod.state.view).toBe('reader');
    expect(mod.state.playerName).toBe('Jess');
    expect(mod.state.spice).toBe('warm');
    expect($('[data-testid="scene"]')?.getAttribute('data-scene-id')).toBe('scene1');
    expect($('[data-testid="player-chip"]')?.textContent).toMatch(/Jess/);
  });

  it('name is optional: pre-filled friendly default, no required attr, one-tap Begin', () => {
    const form = /** @type {HTMLFormElement} */ ($('#start-form'));
    const input = /** @type {HTMLInputElement} */ ($('[data-testid="name-input"]'));
    expect(form.noValidate).toBe(true);
    expect(input.hasAttribute('required')).toBe(false);
    expect(input.value).toBe(mod.DEFAULT_PLAYER_NAME);
    expect(mod.DEFAULT_PLAYER_NAME).toBe('Rose');
    pickSpice('warm');
    /** @type {HTMLFormElement} */ ($('#start-form')).requestSubmit();
    expect(mod.state.view).toBe('reader');
    expect(mod.state.playerName).toBe('Rose');
    expect($('[data-testid="player-chip"]')?.textContent).toMatch(/Playing as Rose/);
  });

  it('a cleared name field falls back to the default instead of blocking', () => {
    typeName('   ');
    pickSpice('hot');
    /** @type {HTMLFormElement} */ ($('#start-form')).requestSubmit();
    expect(mod.state.view).toBe('reader');
    expect(mod.state.playerName).toBe('Rose');
  });

  it('name is escaped when echoed back into the input', () => {
    typeName('"><img src=x onerror=alert(1)>');
    pickSpice('hot');
    expect($('img[src="x"]')).toBeNull();
    expect(/** @type {HTMLInputElement} */ ($('[data-testid="name-input"]')).value).toBe(
      '"><img src=x onerror=alert(1)>'
    );
  });
});

describe('first visit: mobile sticky Begin', () => {
  let mod;

  beforeAll(async () => {
    mod = await import('../src/main.js');
  }, 60000);

  beforeEach(() => {
    sessionStorage.clear();
    mod.setState({
      view: 'landing',
      storyId: 'the-living-key',
      spice: '',
      playerName: '',
      path: [],
      _pendingResume: false,
      _pendingWhatIfReplay: null,
      savePromptVisible: false,
    });
  });

  it('explains a missing Warm/Hot pick instead of silently scrolling', () => {
    typeName('Jess');
    /** @type {HTMLButtonElement} */ ($('[data-action="sticky-begin"]')).click();
    const err = /** @type {HTMLElement} */ ($('[data-testid="start-error"]'));
    expect(mod.state.view).toBe('landing');
    expect(err.hidden).toBe(false);
    expect(err.textContent).toMatch(/Warm or Hot/);
  });

  it('starts with the default name when only Warm/Hot is picked', () => {
    pickSpice('warm');
    /** @type {HTMLButtonElement} */ ($('[data-action="sticky-begin"]')).click();
    expect(mod.state.view).toBe('reader');
    expect(mod.state.playerName).toBe('Rose');
  });

  it('starts The Living Key when name + spice are set', () => {
    pickSpice('warm');
    typeName('Jess');
    /** @type {HTMLButtonElement} */ ($('[data-action="sticky-begin"]')).click();
    expect(mod.state.view).toBe('reader');
    expect(mod.state.storyId).toBe('the-living-key');
    expect($('[data-testid="scene"]')?.getAttribute('data-scene-id')).toBe('scene1');
  });
});

describe('first visit: scene 1 layout', () => {
  it('scene art reserves its space while loading (no prose jump when it arrives)', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const css = fs.readFileSync(path.resolve(__dirname, '../src/styles.css'), 'utf8');
    // The effective rule is the appended, higher-specificity override.
    const rule = css.match(/\.scene-body \.scene-art\[hidden\]\s*\{([^}]*)\}/);
    expect(rule).toBeTruthy();
    expect(rule[1]).not.toMatch(/display:\s*none/);
    expect(rule[1]).toMatch(/visibility:\s*hidden/);
    const src = fs.readFileSync(path.resolve(__dirname, '../src/main.js'), 'utf8');
    // width/height attrs give the browser the aspect ratio before load; they must
    // match the shipped art (all public/art/**/*.png are 1280×720 JPEGs).
    expect(src).toMatch(/class="scene-art-img"[\s\S]{0,200}width="1280"[\s\S]{0,40}height="720"/);
  });
});

describe('first visit: pre-story copy budget', () => {
  let mod;
  beforeAll(async () => {
    mod = await import('../src/main.js');
  }, 60000);

  it('landing text from top to Begin stays short (one blurb, no brand essay)', () => {
    mod.setState({ view: 'landing', storyId: 'the-soft-alibi', savePromptVisible: false });
    const main = document.querySelector('[data-testid="landing"]');
    const begin = document.querySelector('[data-testid="start-btn"]');
    const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    const words = [];
    let n;
    while ((n = walker.nextNode())) {
      if (begin.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING) break;
      // Coming-soon teasers (Called Home hero, coming-soon row) are not on the
      // path to Begin (nothing to pick or start there), so they are outside the
      // budget; everything else from the top of the page to Begin counts.
      // .blurb-short is the phone stand-in for .blurb-full (only one shows).
      if (
        n.parentElement?.closest(
          '[hidden], .visually-hidden, .sticky-begin, .blurb-short, [data-testid="lead-hero"], [data-testid="coming-soon-row"]'
        )
      ) {
        continue;
      }
      words.push(...(n.textContent.match(/[A-Za-z0-9’'-]+/g) || []));
    }
    // Was ~281 words (4 blurbs + forge-strip essay + pull/chips/hint).
    // Counts: site header, how-it-works, live grid (titles, CTAs, selected
    // blurb), start dock (title, hook, badge), Warm/Hot options, Begin.
    // +12 for two more live picker cards (Tin Star, Off the Clock: title + CTA).
    // +2 for Called Home's live picker card (title; CTA is the cover, not words).
    // +7 for Never Made a Move's live picker card (4-word title + "Tap to start").
    // +6 for Worth the Wait's live picker card (3-word title + "Tap to start").
    expect(words.length).toBeLessThanOrEqual(147);
    expect(document.querySelectorAll('.story-card-blurb.blurb-full').length).toBe(1);
    expect(document.querySelectorAll('.story-card-blurb.blurb-short').length).toBe(1);
    expect(document.querySelector('.story-card.selected .blurb-full')).toBeTruthy();
  });
});

describe('phone reader chrome', () => {
  const css = fs.readFileSync(path.resolve(__dirname, '../src/styles.css'), 'utf8');

  it('cue is fixed above the safe area, above content, and follows a zoomed visual viewport', () => {
    const rule = css.match(/\.choice-cue \{[^}]*\}/)[0];
    expect(rule).toMatch(/position: fixed/);
    expect(rule).toMatch(/bottom: calc\(0\.9rem \+ env\(safe-area-inset-bottom, 0px\) \+ var\(--cue-lift, 0px\)\)/);
    expect(rule).toMatch(/left: calc\(50% \+ var\(--cue-dx, 0px\)\)/);
    expect(Number(rule.match(/z-index: (\d+)/)[1])).toBeGreaterThanOrEqual(50);
    // Entrance animation never starts invisible.
    const kf = css.match(/@keyframes choice-cue-in \{[\s\S]*?from \{([^}]*)\}/)[1];
    expect(kf).not.toMatch(/opacity: 0;/);
  });

  it('page disables double-tap zoom (pinch still allowed) and Sign in aligns on the chapter row', () => {
    expect(css).toMatch(/html \{\s*touch-action: manipulation;/);
    expect(css).toMatch(/\.reader-meta \.auth-header-control \{\s*margin-left: auto;\s*align-self: center;/);
    expect(css).toMatch(/\.reader-meta \.auth-header-btn \{\s*margin: 0;/);
  });

  it('styles.css braces balance (appended blocks and merges stay well-formed)', () => {
    const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
    let depth = 0;
    for (const ch of bare) {
      if (ch === '{') depth += 1;
      if (ch === '}') depth -= 1;
      expect(depth).toBeGreaterThanOrEqual(0);
    }
    expect(depth).toBe(0);
  });

  it('favicon + apple-touch-icon are small resized copies of the brand logo', () => {
    const html = fs.readFileSync(path.resolve(__dirname, '../index.html'), 'utf8');
    expect(html).toMatch(/<link rel="icon" type="image\/png" sizes="64x64" href="\/brand\/favicon-64\.png" \/>/);
    expect(html).toMatch(/<link rel="apple-touch-icon" sizes="180x180" href="\/brand\/apple-touch-icon-180\.png" \/>/);
    expect(html).not.toMatch(/rel="(icon|apple-touch-icon)"[^>]*logo-heart-anvil/);
    for (const [file, size, maxBytes] of [
      ['favicon-64.png', 64, 10 * 1024],
      ['apple-touch-icon-180.png', 180, 40 * 1024],
    ]) {
      const buf = fs.readFileSync(path.resolve(__dirname, '../public/brand', file));
      // PNG signature + IHDR width/height (big-endian at bytes 16..23)
      expect(buf.subarray(1, 4).toString('latin1')).toBe('PNG');
      expect(buf.readUInt32BE(16)).toBe(size);
      expect(buf.readUInt32BE(20)).toBe(size);
      expect(buf.length).toBeLessThan(maxBytes);
    }
  });
});
