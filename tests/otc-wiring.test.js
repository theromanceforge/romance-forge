import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import shareMeta, { loadCatalog, loadRawCatalog, pageMeta } from '../scripts/share-meta.mjs';
import { STORIES } from '../src/stories/index.js';
import { isKnownStory } from '../src/stories/lazy.js';

vi.mock('../src/auth/supabaseClient.js', () => ({
  getSupabaseClient: () => null,
  isSupabaseConfigured: () => false,
  __resetSupabaseClientForTests: () => {},
}));

const ID = 'off-the-clock';
const root = join(__dirname, '..');
const $ = (sel) => document.querySelector(sel);

/** Fresh main.js evaluated under the given URL query (the gate is read at load). */
async function loadApp(search = '') {
  vi.resetModules();
  window.history.replaceState(null, '', `/romance-forge/${search}`);
  window.scrollTo = () => {};
  Element.prototype.scrollIntoView = () => {};
  document.body.innerHTML = '<div id="app"></div>';
  const { preloadAllStories } = await import('../src/stories/lazy.js');
  await preloadAllStories();
  return import('../src/main.js');
}

beforeEach(() => sessionStorage.clear());
afterEach(() => {
  sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});

function enterReader(mod) {
  mod.setState({ view: 'reader', storyId: ID, sceneId: 'scene1', previousSceneId: '', path: ['scene1'],
    playerName: 'Jess', spice: 'warm', whatIfHighlightId: '', savePromptVisible: false });
}

describe('Off the Clock registry', () => {
  it('loads all 97 scenes; scene1 has two choices', () => {
    expect(isKnownStory(ID)).toBe(true);
    expect(Object.keys(STORIES[ID].scenes)).toHaveLength(97);
    expect(STORIES[ID].scenes.scene1.choices).toHaveLength(2);
  });
});

describe('Off the Clock — public (preview gate removed)', () => {
  it('is in the public CATALOG and picker without ?preview', async () => {
    const mod = await loadApp('');
    expect(mod.CATALOG.map((c) => c.id)).toContain(ID);
    expect(mod.CATALOG.find((c) => c.id === ID).preview).toBeUndefined();
    mod.setState({ view: 'landing', storyId: ID });
    expect($(`[data-testid="story-${ID}"]`)).toBeTruthy();
    expect($('#story-heading').textContent).toBe('Off the Clock');
  });

  it('gets a share page with OG tags', () => {
    expect(loadRawCatalog().some((c) => c.id === ID && c.preview === true)).toBe(false);
    expect(loadCatalog().map((c) => c.id)).toContain(ID);
    const plugin = shareMeta();
    plugin.configResolved({ base: '/romance-forge/' });
    const bundle = { 'index.html': { type: 'asset', source: readFileSync(join(root, 'index.html'), 'utf8') } };
    const emitted = {};
    plugin.generateBundle.call({ emitFile: (f) => { emitted[f.fileName] = String(f.source); } }, {}, bundle);
    expect(Object.keys(emitted)).toContain(`${ID}/index.html`);
    expect(emitted[`${ID}/index.html`]).toMatch(/Off the Clock/);
  });
});

describe('Off the Clock with ?preview=off-the-clock (harmless now that it is public)', () => {
  it('shows the card with the real cover, and the start dock', async () => {
    const mod = await loadApp(`?preview=${ID}`);
    expect(mod.CATALOG.map((c) => c.id)).toContain(ID);
    mod.setState({ view: 'landing', storyId: ID });
    const card = $(`[data-testid="story-${ID}"]`);
    expect(card).toBeTruthy();
    expect(card.closest('[data-testid="story-picker"]')).toBeTruthy();
    expect(card.querySelector('img.story-card-cover').getAttribute('src')).toMatch(/\/brand\/cover-off-the-clock\.png$/);
    expect($('#story-heading').textContent).toBe('Off the Clock');
    expect($('[data-testid="story-cover"]').getAttribute('src')).toMatch(/\/brand\/cover-off-the-clock\.png$/);
    expect($('[data-testid="story-cover"]').classList.contains('start-dock-cover')).toBe(true);
    expect(existsSync(join(root, 'public/brand/cover-off-the-clock.png'))).toBe(true);
    expect(existsSync(join(root, 'public/brand/cover-off-the-clock-square.png'))).toBe(true);
  });

  it('stays public with ?preview=off', async () => {
    const mod = await loadApp('?preview=off');
    expect(mod.CATALOG.map((c) => c.id)).toContain(ID);
  });

  it('plays scene1 (with art) → first choice → scene2 (no frame)', async () => {
    const mod = await loadApp(`?preview=${ID}`);
    enterReader(mod);
    expect($('[data-testid="choice-prompt"]')).toBeTruthy();
    expect($('[data-testid="scene-art"]')).toBeTruthy();
    const btns = document.querySelectorAll('[data-action="choose"]');
    expect(btns.length).toBe(2);
    /** @type {HTMLButtonElement} */ (btns[0]).click();
    expect(mod.state.sceneId).toMatch(/^scene2[ab]$/);
    expect($('[data-testid="scene-art"]')).toBeNull();
  });

  it('catalog copy is present and never leaks [player_name]', async () => {
    const mod = await loadApp(`?preview=${ID}`);
    const entry = mod.CATALOG.find((c) => c.id === ID);
    for (const k of ['title', 'blurb', 'blurbShort', 'hook', 'badge', 'coverAlt']) expect(entry[k], k).toBeTruthy();
    expect(JSON.stringify(entry)).not.toMatch(/\[player_name\]/);
    expect(entry.sceneArt).toEqual(['scene1']);
    // Catalog copy.
    expect(entry.blurb).toBe("You're an ER doctor on forced leave, hiding in a beach cottage on Pelican Shoal after the summer crowds have gone. You've stopped eating. Then Hollis Tillett, the man who manages the place, pockets your phone and cooks you eggs. And a storm is coming.");
    expect(entry.blurbShort).toBe("A doctor who's stopped eating. A man who cooks for her. A storm on the way.");
    expect(entry.hook).toBe('Pelican Shoal in October. Hollis Tillett in your kitchen. Your phone in his pocket.');
    expect(entry.pull).toBe('Eat that, and you get it back Sunday.');
    expect(entry.badge).toBe('10 endings · Warm & Hot / Beach-town romance');
    expect(entry.coverAlt).toMatch(/^Off the Clock — a woman and a man .*porch/);
  });
});

describe('Off the Clock Coming-soon card vs live card', () => {
  it('no ?preview: shows once, as the live card (no Coming-soon card)', async () => {
    const mod = await loadApp('');
    mod.setState({ view: 'landing' });
    expect(document.querySelectorAll(`[data-story-id="${ID}"]`).length).toBe(1);
    expect($('[data-testid="soon-off-the-clock"]')).toBeNull();
    expect(mod.COMING_SOON.map((c) => c.id)).not.toContain(ID);
  });
  it('?preview: shows once, as the live card (no Coming-soon card)', async () => {
    const mod = await loadApp(`?preview=${ID}`);
    mod.setState({ view: 'landing' });
    expect(document.querySelectorAll(`[data-story-id="${ID}"]`).length).toBe(1);
    expect($(`[data-testid="story-${ID}"]`)).toBeTruthy();
    expect($('[data-testid="soon-off-the-clock"]')).toBeNull();
    expect(mod.COMING_SOON.map((c) => c.id)).not.toContain(ID);
    expect($('[data-testid="soon-called-home"]')).toBeTruthy();
  });
});

describe('Off the Clock share image (once ungated)', () => {
  it('OG points at the square cover with the cover alt', () => {
    const story = loadRawCatalog().find((c) => c.id === ID);
    const m = pageMeta('/romance-forge/', story);
    expect(m.imagePath).toBe('/brand/cover-off-the-clock-square.png');
    expect(existsSync(join(root, 'public', m.imagePath))).toBe(true);
    expect(m.image).toBe('https://theromanceforge.github.io/romance-forge/brand/cover-off-the-clock-square.png');
    expect(m.imageAlt).toBe(story.coverAlt);
    expect(m.description).toBe(story.blurb);
  });
  it('scene1 art file is committed as-is', () => {
    expect(existsSync(join(root, 'public/art', ID, 'scene1.png'))).toBe(true);
  });
});

describe('Scene-art fallback stays scoped', () => {
  it('other stories still render their scene-art frame', async () => {
    const mod = await loadApp('');
    mod.setState({ view: 'reader', storyId: 'the-soft-alibi', sceneId: 'scene1', previousSceneId: '', path: ['scene1'],
      playerName: 'Jess', spice: 'warm', whatIfHighlightId: '', savePromptVisible: false });
    expect($('[data-testid="scene-art"]')).toBeTruthy();
  });
});
