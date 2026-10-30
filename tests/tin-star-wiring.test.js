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

const ID = 'tin-star-cold-night';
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

describe('Tin Star, Cold Night registry', () => {
  it('loads all 97 scenes; scene1 has two choices', () => {
    expect(isKnownStory(ID)).toBe(true);
    expect(Object.keys(STORIES[ID].scenes)).toHaveLength(97);
    expect(STORIES[ID].scenes.scene1.choices).toHaveLength(2);
  });
});

describe('Tin Star, Cold Night — public (preview gate removed)', () => {
  it('is in the public CATALOG and picker with the real cover and start dock', async () => {
    const mod = await loadApp('');
    expect(mod.CATALOG.map((c) => c.id)).toContain(ID);
    expect(mod.CATALOG.find((c) => c.id === ID).preview).toBeUndefined();
    mod.setState({ view: 'landing', storyId: ID });
    const card = $(`[data-testid="story-${ID}"]`);
    expect(card).toBeTruthy();
    expect(card.closest('[data-testid="story-picker"]')).toBeTruthy();
    expect(card.querySelector('img.story-card-cover').getAttribute('src')).toMatch(/\/brand\/cover-tin-star-cold-night\.png$/);
    expect($('#story-heading').textContent).toBe('Tin Star, Cold Night');
    expect($('[data-testid="story-cover"]').getAttribute('src')).toMatch(/\/brand\/cover-tin-star-cold-night\.png$/);
    expect(existsSync(join(root, 'public/brand/cover-tin-star-cold-night.png'))).toBe(true);
    expect(existsSync(join(root, 'public/brand/cover-tin-star-cold-night-square.png'))).toBe(true);
  });

  it('stays public with ?preview=off and is not also listed as Coming soon', async () => {
    const mod = await loadApp('?preview=off');
    expect(mod.CATALOG.map((c) => c.id)).toContain(ID);
    expect(mod.COMING_SOON.map((c) => c.id)).not.toContain(ID);
  });

  it('gets a share page with OG tags using the square cover', () => {
    expect(loadRawCatalog().some((c) => c.id === ID && c.preview === true)).toBe(false);
    expect(loadCatalog().map((c) => c.id)).toContain(ID);
    const plugin = shareMeta();
    plugin.configResolved({ base: '/romance-forge/' });
    const bundle = { 'index.html': { type: 'asset', source: readFileSync(join(root, 'index.html'), 'utf8') } };
    const emitted = {};
    plugin.generateBundle.call({ emitFile: (f) => { emitted[f.fileName] = String(f.source); } }, {}, bundle);
    expect(Object.keys(emitted)).toContain(`${ID}/index.html`);
    expect(emitted[`${ID}/index.html`]).toMatch(/Tin Star, Cold Night/);
    expect(emitted[`${ID}/index.html`]).toContain('cover-tin-star-cold-night-square.png');
  });

  it('plays scene1 (with art) → first choice → scene2 (has art)', async () => {
    const mod = await loadApp(`?preview=${ID}`);
    enterReader(mod);
    expect($('[data-testid="choice-prompt"]')).toBeTruthy();
    expect($('[data-testid="scene-art"]')).toBeTruthy();
    const btns = document.querySelectorAll('[data-action="choose"]');
    expect(btns.length).toBe(2);
    /** @type {HTMLButtonElement} */ (btns[0]).click();
    expect(mod.state.sceneId).toMatch(/^scene2[ab]$/);
    // scene2a/2b art rendering is covered in scene-art-switch.test.js
    expect(mod.hasSceneArt(ID, mod.state.sceneId)).toBe(true);
  });

  it('catalog copy is present and never leaks [player_name]', async () => {
    const mod = await loadApp(`?preview=${ID}`);
    const entry = mod.CATALOG.find((c) => c.id === ID);
    for (const k of ['title', 'blurb', 'blurbShort', 'hook', 'badge', 'coverAlt']) expect(entry[k], k).toBeTruthy();
    expect(JSON.stringify(entry)).not.toMatch(/\[player_name\]/);
    expect(entry.sceneArt).toEqual(['scene1', 'scene2a', 'scene2b', 'scene3a', 'scene3b', 'scene3c', 'scene3d', 'scene4a', 'scene4b', 'scene4c', 'scene4d', 'scene4e', 'scene4f', 'scene4g', 'scene4h', 'scene5a', 'scene5b', 'scene5c', 'scene5d', 'scene5e', 'scene5f', 'scene5g', 'scene5h', 'scene5i', 'scene5j', 'scene5k', 'scene5l', 'scene5m', 'scene5n', 'scene5o', 'scene5p']);
    // Approved copy (Oct 22).
    expect(entry.blurb).toBe("Three weeks after you ran from your own wedding night, your face turns up on a murder handbill. The disgraced ex-marshal who works the ranch where you're hiding is using it to light the stove.");
    expect(entry.blurbShort).toBe('A murder handbill with your face. A disgraced marshal. A blizzard coming.');
    expect(entry.hook).toBe('Montana Territory, January 1887. Gideon Pruett at the stove. Riders at the gate, and a blizzard coming in.');
    expect(entry.badge).toBe('10 endings · Warm & Hot / Western romance');
    expect(JSON.stringify(entry)).not.toMatch(/lodestar/i);
  });
});

describe('Tin Star share image (once ungated)', () => {
  it('OG points at the square cover with the cover alt', () => {
    const story = loadRawCatalog().find((c) => c.id === ID);
    const m = pageMeta('/romance-forge/', story);
    expect(m.imagePath).toBe('/brand/cover-tin-star-cold-night-square.png');
    expect(existsSync(join(root, 'public', m.imagePath))).toBe(true);
    expect(m.image).toBe('https://theromanceforge.github.io/romance-forge/brand/cover-tin-star-cold-night-square.png');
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
