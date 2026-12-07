import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import shareMeta, { loadCatalog, loadRawCatalog } from '../scripts/share-meta.mjs';
import { STORIES } from '../src/stories/index.js';
import { isKnownStory } from '../src/stories/lazy.js';

vi.mock('../src/auth/supabaseClient.js', () => ({
  getSupabaseClient: () => null,
  isSupabaseConfigured: () => false,
  __resetSupabaseClientForTests: () => {},
}));

const ID = 'called-home';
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

describe('Called Home registry', () => {
  it('loads all 97 scenes; scene1 has choices; art ids are real scenes', () => {
    expect(isKnownStory(ID)).toBe(true);
    expect(Object.keys(STORIES[ID].scenes)).toHaveLength(97);
    expect(STORIES[ID].scenes.scene1.choices.length).toBeGreaterThanOrEqual(2);
    for (const s of ['scene1', 'scene2a', 'scene2b']) {
      expect(STORIES[ID].scenes[s], s).toBeTruthy();
      expect(existsSync(join(root, 'public/art', ID, `${s}.png`)), s).toBe(true);
    }
  });
});

describe('Called Home is public (preview gate removed)', () => {
  it('in the public CATALOG and picker with the mitt cover, and the start dock', async () => {
    const mod = await loadApp('');
    const entry = mod.CATALOG.find((c) => c.id === ID);
    expect(entry).toBeTruthy();
    expect(entry.preview).toBeUndefined();
    mod.setState({ view: 'landing', storyId: ID });
    const card = $(`[data-testid="story-${ID}"]`);
    expect(card).toBeTruthy();
    expect(card.closest('[data-testid="story-picker"]')).toBeTruthy();
    expect(card.querySelector('img.story-card-cover').getAttribute('src')).toMatch(/\/art\/called-home\/called-home-hero-mitt\.jpg$/);
    expect($('#story-heading').textContent).toBe('Called Home');
    expect($('[data-testid="story-cover"]').getAttribute('src')).toMatch(/\/art\/called-home\/called-home-hero-mitt\.jpg$/);
    expect($('[data-testid="story-cover"]').classList.contains('start-dock-cover')).toBe(true);
    expect(existsSync(join(root, 'public/art/called-home/called-home-hero-mitt.jpg'))).toBe(true);
  });

  it('stays public with ?preview=off and with an unrelated preview id', async () => {
    let mod = await loadApp('?preview=off');
    expect(mod.CATALOG.map((c) => c.id)).toContain(ID);
    mod = await loadApp('?preview=nope');
    expect(mod.CATALOG.map((c) => c.id)).toContain(ID);
  });

  it('not in the Coming-soon row or lead teaser', async () => {
    const mod = await loadApp('');
    expect(mod.COMING_SOON.map((c) => c.id)).not.toContain(ID);
    expect(mod.COMING_SOON.map((c) => c.id)).toEqual(['worth-the-wait']);
    mod.setState({ view: 'landing' });
    expect($('[data-testid="lead-hero"]')).toBeNull();
    expect($('[data-testid="soon-called-home"]')).toBeNull();
    expect($('[data-testid="soon-worth-the-wait"]')).toBeTruthy();
  });

  it('share page / OG tags are generated for it, with the 1280x720 mitt hero', () => {
    expect(loadRawCatalog().some((c) => c.id === ID && !c.preview)).toBe(true);
    expect(loadCatalog().map((c) => c.id)).toContain(ID);
    const plugin = shareMeta();
    plugin.configResolved({ base: '/romance-forge/' });
    const bundle = { 'index.html': { type: 'asset', source: readFileSync(join(root, 'index.html'), 'utf8') } };
    const emitted = {};
    plugin.generateBundle.call({ emitFile: (f) => { emitted[f.fileName] = String(f.source); } }, {}, bundle);
    expect(Object.keys(emitted)).toContain(`${ID}/index.html`);
    expect(emitted[`${ID}/index.html`]).toMatch(/Called Home/);
    expect(emitted[`${ID}/index.html`]).toMatch(/called-home-hero-mitt\.jpg/);
  });
});

describe('Called Home reader', () => {
  it('plays scene1 (with art) → first choice → scene2 (with art)', async () => {
    const mod = await loadApp('');
    enterReader(mod);
    expect($('[data-testid="scene-art"]')).toBeTruthy();
    expect($('[data-testid="scene-art-img"]').getAttribute('src')).toContain(`/art/${ID}/scene1.png`);
    const btns = document.querySelectorAll('[data-action="choose"]');
    expect(btns.length).toBeGreaterThanOrEqual(2);
    /** @type {HTMLButtonElement} */ (btns[0]).click();
    expect(mod.state.sceneId).toMatch(/^scene2[ab]$/);
    mod.setState({}); // finish the momentum beat
    expect($('[data-testid="scene-art"]')).toBeTruthy();
  });

  it('catalog copy is present and never leaks [player_name]', async () => {
    const mod = await loadApp('');
    const entry = mod.CATALOG.find((c) => c.id === ID);
    for (const k of ['title', 'blurb', 'blurbShort', 'hook', 'pull', 'badge', 'coverAlt']) expect(entry[k], k).toBeTruthy();
    expect(JSON.stringify(entry)).not.toMatch(/\[player_name\]/);
    expect(entry.sceneArt).toEqual(['scene1', 'scene2a', 'scene2b']);
    expect(entry.shareImage).toBe('/art/called-home/called-home-hero-mitt.jpg');
  });
});
