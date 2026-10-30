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

const ID = 'null-corridor';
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

describe('Null Corridor registry', () => {
  it('loads all 97 scenes; scene1 has two choices', () => {
    expect(isKnownStory(ID)).toBe(true);
    expect(Object.keys(STORIES[ID].scenes)).toHaveLength(97);
    expect(STORIES[ID].scenes.scene1.choices).toHaveLength(2);
  });
});

describe('Null Corridor is public (preview gate removed)', () => {
  it('in the public CATALOG and picker with the real cover, and the start dock', async () => {
    const mod = await loadApp('');
    const entry = mod.CATALOG.find((c) => c.id === ID);
    expect(entry).toBeTruthy();
    expect(entry.preview).toBeUndefined();
    mod.setState({ view: 'landing', storyId: ID });
    const card = $(`[data-testid="story-${ID}"]`);
    expect(card).toBeTruthy();
    expect(card.closest('[data-testid="story-picker"]')).toBeTruthy();
    expect(card.querySelector('img.story-card-cover').getAttribute('src')).toMatch(/\/brand\/cover-null-corridor\.png$/);
    expect($('#story-heading').textContent).toBe('Null Corridor');
    expect($('[data-testid="story-cover"]').getAttribute('src')).toMatch(/\/brand\/cover-null-corridor\.png$/);
    expect($('[data-testid="story-cover"]').classList.contains('start-dock-cover')).toBe(true);
    expect(existsSync(join(root, 'public/brand/cover-null-corridor.png'))).toBe(true);
    expect(existsSync(join(root, 'public/brand/cover-null-corridor-square.png'))).toBe(true);
  });

  it('stays public with ?preview=off and with an unrelated preview id', async () => {
    let mod = await loadApp('?preview=off');
    expect(mod.CATALOG.map((c) => c.id)).toContain(ID);
    mod = await loadApp('?preview=nope');
    expect(mod.CATALOG.map((c) => c.id)).toContain(ID);
  });

  it('not in the Coming-soon row', async () => {
    const mod = await loadApp('');
    expect(mod.COMING_SOON.map((c) => c.id)).not.toContain(ID);
  });

  it('share page / OG tags are generated for it, with the square cover', () => {
    expect(loadRawCatalog().some((c) => c.id === ID && !c.preview)).toBe(true);
    expect(loadCatalog().map((c) => c.id)).toContain(ID);
    const plugin = shareMeta();
    plugin.configResolved({ base: '/romance-forge/' });
    const bundle = { 'index.html': { type: 'asset', source: readFileSync(join(root, 'index.html'), 'utf8') } };
    const emitted = {};
    plugin.generateBundle.call({ emitFile: (f) => { emitted[f.fileName] = String(f.source); } }, {}, bundle);
    expect(Object.keys(emitted)).toContain(`${ID}/index.html`);
    expect(emitted[`${ID}/index.html`]).toMatch(/Null Corridor/);
    expect(emitted[`${ID}/index.html`]).toMatch(/cover-null-corridor-square\.png/);
  });
});

describe('Null Corridor reader', () => {
  it('plays scene1 (art frame) → first choice → scene2 with no scene-art frame', async () => {
    const mod = await loadApp('');
    enterReader(mod);
    expect($('[data-testid="choice-prompt"]')).toBeTruthy();
    expect($('[data-testid="scene-art"]')).toBeTruthy();
    expect($('[data-testid="scene-art-img"]').getAttribute('src')).toContain(`/art/${ID}/scene1.png`);
    const btns = document.querySelectorAll('[data-action="choose"]');
    expect(btns.length).toBe(2);
    /** @type {HTMLButtonElement} */ (btns[0]).click();
    expect(mod.state.sceneId).toMatch(/^scene2[ab]$/);
    expect($('[data-testid="scene-art"]')).toBeNull();
  });

  it('catalog copy is present and never leaks [player_name]', async () => {
    const mod = await loadApp('');
    const entry = mod.CATALOG.find((c) => c.id === ID);
    for (const k of ['title', 'blurb', 'blurbShort', 'hook', 'badge', 'coverAlt']) expect(entry[k], k).toBeTruthy();
    expect(JSON.stringify(entry)).not.toMatch(/\[player_name\]/);
    expect(entry.sceneArt).toEqual(['scene1']);
    // Editor-final card copy.
    expect(entry.blurb).toBe('Two surveyors alone on a company ship, mapping a stretch of dark no one has ever crossed. Then the ship starts failing, and something out there answers back.');
    expect(entry.blurbShort).toBe('Two of you. One failing ship. And something in the dark that answers back.');
    expect(entry.hook).toBe('Alone on the Solace with Torren Kael, mapping a dark no ship has crossed.');
    expect(entry.pull).toBe("The air is thinning. Something out there is listening. And he's always one breath away.");
    expect(entry.badge).toBe('10 endings · Warm & Hot / Deep-space romance');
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
