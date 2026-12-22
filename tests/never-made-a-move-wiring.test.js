import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import shareMeta, { loadCatalog, loadRawCatalog } from '../scripts/share-meta.mjs';
import { STORIES } from '../src/stories/index.js';
import { isKnownStory } from '../src/stories/lazy.js';

vi.mock('../src/auth/supabaseClient.js', () => ({
  getSupabaseClient: () => null,
  isSupabaseConfigured: () => false,
  __resetSupabaseClientForTests: () => {},
}));

const ID = 'never-made-a-move';
const COVER = '/brand/cover-never-made-a-move.jpg';
const PNG_ART = ['scene1', 'scene2a', 'scene2b', 'scene3a', 'scene3b', 'scene3c', 'scene3d'];
const JPG_ART = [...'abcdefgh'].map((c) => `scene4${c}`).concat(...['5', '6', '7', '8'].map((l) => [...'abcdefghijklmnop'].map((c) => `scene${l}${c}`)), [...'abcdefgh'].map((c) => `scene9${c}`), [...'abcdefghij'].map((c) => `scene10${c}`));
const SCENE_ART = [...PNG_ART, ...JPG_ART];
const root = join(__dirname, '..');
const $ = (sel) => document.querySelector(sel);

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

describe('Never Made a Move registry', () => {
  it('loads all 97 scenes; scene1 has choices; every scene has art (97/97)', () => {
    expect(isKnownStory(ID)).toBe(true);
    expect(Object.keys(STORIES[ID].scenes)).toHaveLength(97);
    expect(STORIES[ID].scenes.scene1.choices.length).toBeGreaterThanOrEqual(2);
    for (const s of SCENE_ART) expect(STORIES[ID].scenes[s], s).toBeTruthy();
    // Full coverage: the sceneArt list is exactly the story's 97 scene ids, and each file exists (checked below).
    expect(SCENE_ART).toHaveLength(97);
    expect([...SCENE_ART].sort()).toEqual(Object.keys(STORIES[ID].scenes).sort());
    for (const s of PNG_ART) expect(existsSync(join(root, 'public/art', ID, `${s}.png`)), s).toBe(true);
    for (const s of JPG_ART) {
      const file = join(root, 'public/art', ID, `${s}.jpg`);
      expect(existsSync(file), s).toBe(true);
      expect(statSync(file).size, `${s} web size`).toBeLessThan(400_000);
      expect(existsSync(join(root, 'public/art', ID, `${s}.png`)), `${s} has no PNG`).toBe(false);
    }
  });
});

describe('Never Made a Move is public', () => {
  it('is in the public CATALOG, not preview-gated, with the JPEG cover and the explicit sceneArt list', async () => {
    const mod = await loadApp('');
    const entry = mod.CATALOG.find((c) => c.id === ID);
    expect(entry).toBeTruthy();
    expect(entry.available).toBe(true);
    expect(entry.preview).toBeUndefined();
    expect(entry.sceneArt).toEqual(SCENE_ART);
    expect(entry.sceneArtJpg).toEqual(JPG_ART);
    expect(entry.shareImage).toBe(COVER);
    expect(entry.coverSrc).toMatch(/\/brand\/cover-never-made-a-move\.jpg$/);
    expect(existsSync(join(root, 'public', COVER))).toBe(true);
    for (const k of ['blurb', 'blurbShort', 'hook', 'pull', 'badge', 'coverAlt']) expect(entry[k], k).toBeTruthy();
    expect(JSON.stringify(entry)).not.toMatch(/\[player_name\]/);
    mod.setState({ view: 'landing', storyId: ID });
    expect($(`[data-testid="story-${ID}"]`)).toBeTruthy();
    expect($('#story-heading').textContent).toBe('Never Made a Move');
  });

  it('stays public with ?preview=off and with an unrelated preview id', async () => {
    for (const q of ['?preview=off', '?preview=nope']) {
      const mod = await loadApp(q);
      expect(mod.CATALOG.map((c) => c.id)).toContain(ID);
    }
  });

  it('has a full share page and a sitemap entry', () => {
    expect(loadRawCatalog().some((c) => c.id === ID && !c.preview)).toBe(true);
    expect(loadCatalog().map((c) => c.id)).toContain(ID);
    const plugin = shareMeta();
    plugin.configResolved({ base: '/romance-forge/' });
    const bundle = { 'index.html': { type: 'asset', source: readFileSync(join(root, 'index.html'), 'utf8') } };
    const emitted = {};
    plugin.generateBundle.call({ emitFile: (f) => { emitted[f.fileName] = String(f.source); } }, {}, bundle);
    const html = emitted[`${ID}/index.html`];
    expect(html).toMatch(/Never Made a Move/);
    expect(html).toContain(`<link rel="canonical" href="https://theromanceforge.github.io/romance-forge/${ID}/"`);
    expect(html).toContain('og:image" content="https://theromanceforge.github.io/romance-forge/brand/cover-never-made-a-move.jpg"');
    expect(html).toContain('og:image:width" content="1280"');
    expect(html).toContain('og:image:height" content="720"');
    expect(html).toContain('twitter:card');
    expect(emitted['sitemap.xml']).toContain(`/romance-forge/${ID}/</loc>`);
    expect((emitted['sitemap.xml'].match(/<loc>/g) || []).length).toBe(10);
  });
});

describe('Never Made a Move reader', () => {
  it('plays scene1 (with art) and moves to the next scene', async () => {
    const mod = await loadApp('');
    mod.setState({ view: 'reader', storyId: ID, sceneId: 'scene1', previousSceneId: '', path: ['scene1'],
      playerName: 'Jess', spice: 'warm', whatIfHighlightId: '', savePromptVisible: false });
    expect($('[data-testid="scene-art-img"]').getAttribute('src')).toContain(`/art/${ID}/scene1.png`);
    const btns = document.querySelectorAll('[data-action="choose"]');
    expect(btns.length).toBeGreaterThanOrEqual(2);
    /** @type {HTMLButtonElement} */ (btns[0]).click();
    expect(mod.state.sceneId).toMatch(/^scene2[ab]$/);
  });

  it('mixed extensions: scene3d renders .png, scene4a renders .jpg', async () => {
    const mod = await loadApp('');
    const show = (sceneId) => {
      mod.setState({ view: 'reader', storyId: ID, sceneId, previousSceneId: '', path: [sceneId],
        playerName: 'Jess', spice: 'warm', whatIfHighlightId: '', savePromptVisible: false });
      return $('[data-testid="scene-art-img"]').getAttribute('src');
    };
    expect(show('scene3d')).toMatch(/\/art\/never-made-a-move\/scene3d\.png$/);
    expect(show('scene4a')).toMatch(/\/art\/never-made-a-move\/scene4a\.jpg$/);
    expect(show('scene4h')).toMatch(/\/art\/never-made-a-move\/scene4h\.jpg$/);
    expect(show('scene5a')).toMatch(/\/art\/never-made-a-move\/scene5a\.jpg$/);
    expect(show('scene5p')).toMatch(/\/art\/never-made-a-move\/scene5p\.jpg$/);
    expect(show('scene6a')).toMatch(/\/art\/never-made-a-move\/scene6a\.jpg$/);
    expect(show('scene6p')).toMatch(/\/art\/never-made-a-move\/scene6p\.jpg$/);
    expect(show('scene7a')).toMatch(/\/art\/never-made-a-move\/scene7a\.jpg$/);
    expect(show('scene7p')).toMatch(/\/art\/never-made-a-move\/scene7p\.jpg$/);
    expect(show('scene8a')).toMatch(/\/art\/never-made-a-move\/scene8a\.jpg$/);
    expect(show('scene8p')).toMatch(/\/art\/never-made-a-move\/scene8p\.jpg$/);
    expect(show('scene9a')).toMatch(/\/art\/never-made-a-move\/scene9a\.jpg$/);
    expect(show('scene9h')).toMatch(/\/art\/never-made-a-move\/scene9h\.jpg$/);
    expect(show('scene10a')).toMatch(/\/art\/never-made-a-move\/scene10a\.jpg$/);
    expect(show('scene10j')).toMatch(/\/art\/never-made-a-move\/scene10j\.jpg$/);
  });
});
