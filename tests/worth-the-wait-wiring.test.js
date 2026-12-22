import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import shareMeta, { loadCatalog, loadRawCatalog, imageSize } from '../scripts/share-meta.mjs';
import { STORIES } from '../src/stories/index.js';
import { isKnownStory } from '../src/stories/lazy.js';

vi.mock('../src/auth/supabaseClient.js', () => ({
  getSupabaseClient: () => null,
  isSupabaseConfigured: () => false,
  __resetSupabaseClientForTests: () => {},
}));

const ID = 'worth-the-wait';
const COVER = '/brand/cover-worth-the-wait.jpg';
const SCENE_ART = [
  'scene1',
  'scene2a', 'scene2b',
  'scene3a', 'scene3b', 'scene3c', 'scene3d',
  ...[...'abcdefgh'].map((c) => `scene4${c}`),
  ...['5', '6', '7', '8'].flatMap((l) => [...'abcdefghijklmnop'].map((c) => `scene${l}${c}`)),
  ...[...'abcdefgh'].map((c) => `scene9${c}`),
  ...[...'abcdefghij'].map((c) => `scene10${c}`),
];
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

describe('Worth the Wait registry', () => {
  it('loads all 97 scenes; scene1 has choices; every scene has web JPEG art (97/97)', () => {
    expect(isKnownStory(ID)).toBe(true);
    expect(Object.keys(STORIES[ID].scenes)).toHaveLength(97);
    expect(STORIES[ID].scenes.scene1.choices.length).toBeGreaterThanOrEqual(2);
    expect(SCENE_ART).toHaveLength(97);
    expect([...SCENE_ART].sort()).toEqual(Object.keys(STORIES[ID].scenes).sort());
    for (const s of SCENE_ART) {
      const file = join(root, 'public/art', ID, `${s}.jpg`);
      expect(existsSync(file), s).toBe(true);
      expect(statSync(file).size, `${s} web size`).toBeLessThan(400_000);
      expect(existsSync(join(root, 'public/art', ID, `${s}.png`)), `${s} has no PNG`).toBe(false);
    }
  });
});

describe('Worth the Wait is public', () => {
  it('is in the public CATALOG, not preview-gated, no Coming-soon teaser, and does not spoil the Row', async () => {
    const mod = await loadApp('');
    const entry = mod.CATALOG.find((c) => c.id === ID);
    expect(entry).toBeTruthy();
    expect(entry.available).toBe(true);
    expect(entry.preview).toBeUndefined();
    expect(entry.sceneArt).toBe(true);
    expect(entry.sceneArtJpg).toBe(true);
    expect(entry.shareImage).toBe(COVER);
    expect(entry.coverSrc).toMatch(/\/brand\/cover-worth-the-wait\.jpg$/);
    expect(existsSync(join(root, 'public', COVER))).toBe(true);
    expect(imageSize(join(root, 'public', COVER))).toEqual({ width: 1280, height: 720 });
    for (const k of ['blurb', 'blurbShort', 'hook', 'pull', 'badge', 'coverAlt']) expect(entry[k], k).toBeTruthy();
    const copy = JSON.stringify(entry);
    expect(copy).not.toMatch(/\[player_name\]/);
    expect(copy).not.toMatch(/\bfirs?\b|\brow\b|forty/i);
    expect(mod.COMING_SOON.map((c) => c.id)).not.toContain(ID);
    mod.setState({ view: 'landing', storyId: ID });
    expect($(`[data-testid="story-${ID}"]`)).toBeTruthy();
    expect($(`[data-testid="soon-${ID}"]`)).toBeNull();
    expect($('#story-heading').textContent).toBe('Worth the Wait');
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
    expect(html).toMatch(/Worth the Wait/);
    expect(html).toContain(`<link rel="canonical" href="https://theromanceforge.github.io/romance-forge/${ID}/"`);
    expect(html).toContain('og:image" content="https://theromanceforge.github.io/romance-forge/brand/cover-worth-the-wait.jpg"');
    expect(html).toContain('og:image:width" content="1280"');
    expect(html).toContain('og:image:height" content="720"');
    expect(html).toContain('twitter:card');
    expect(emitted['sitemap.xml']).toContain(`/romance-forge/${ID}/</loc>`);
    expect((emitted['sitemap.xml'].match(/<loc>/g) || []).length).toBe(11);
  });
});

describe('Worth the Wait reader', () => {
  it('plays scene1 (with .jpg art) and moves to scene2a/2b, and renders .jpg through scene10j', async () => {
    const mod = await loadApp('');
    mod.setState({ view: 'reader', storyId: ID, sceneId: 'scene1', previousSceneId: '', path: ['scene1'],
      playerName: 'Tess', spice: 'warm', whatIfHighlightId: '', savePromptVisible: false });
    expect($('[data-testid="scene-art-img"]').getAttribute('src')).toMatch(/\/art\/worth-the-wait\/scene1\.jpg$/);
    const btns = document.querySelectorAll('[data-action="choose"]');
    expect(btns.length).toBeGreaterThanOrEqual(2);
    /** @type {HTMLButtonElement} */ (btns[0]).click();
    expect(mod.state.sceneId).toMatch(/^scene2[ab]$/);
    for (const s of ['scene2a', 'scene3d', 'scene4h', 'scene5p', 'scene6p', 'scene7p', 'scene8p', 'scene9h', 'scene10a', 'scene10j']) {
      mod.setState({ view: 'reader', storyId: ID, sceneId: s, previousSceneId: '', path: [s],
        playerName: 'Tess', spice: 'warm', whatIfHighlightId: '', savePromptVisible: false });
      expect($('[data-testid="scene-art-img"]').getAttribute('src')).toMatch(new RegExp(`/art/${ID}/${s}\.jpg$`));
    }
  });
});
