import { describe, it, expect, beforeAll, vi } from 'vitest';
import { getSceneArtPath } from '../src/engine.js';
import { assetUrl } from '../src/assetUrl.js';

vi.mock('../src/auth/supabaseClient.js', () => ({
  getSupabaseClient: () => null,
  isSupabaseConfigured: () => false,
  __resetSupabaseClientForTests: () => {},
}));

const LIVE = ['until-the-quiet-breaks', 'what-the-sister-kept', 'the-living-key', 'the-soft-alibi'];
const TS = 'tin-star-cold-night';
const NC = 'null-corridor';
const $ = (sel) => document.querySelector(sel);
let mod;

beforeAll(async () => {
  sessionStorage.clear();
  window.history.replaceState(null, '', `/romance-forge/?preview=${TS},${NC}`);
  window.scrollTo = () => {};
  Element.prototype.scrollIntoView = () => {};
  document.body.innerHTML = '<div id="app"></div>';
  mod = await import('../src/main.js');
}, 60000);

function enter(storyId, sceneId) {
  mod.setState({ view: 'reader', storyId, sceneId, previousSceneId: '', path: ['scene1', sceneId].filter((v, i, a) => a.indexOf(v) === i),
    playerName: 'Jess', spice: 'warm', whatIfHighlightId: '', savePromptVisible: false });
}

describe('sceneArt switch: true | false | string[]', () => {
  it('every live story resolves exactly as before (frame on every scene, same art src)', () => {
    for (const id of LIVE) {
      const story = mod.STORIES[id];
      for (const scene of Object.values(story.scenes)) {
        // Old rule: sceneArt !== false → frame; src = assetUrl(getSceneArtPath(id, scene)).
        expect(mod.hasSceneArt(id, scene.id), `${id}/${scene.id}`).toBe(true);
        enter(id, scene.id);
        const fig = $('[data-testid="scene-art"]');
        expect(fig, `${id}/${scene.id} frame`).toBeTruthy();
        expect(fig.getAttribute('data-art-src')).toBe(assetUrl(getSceneArtPath(id, scene)));
      }
    }
  });

  it('a gated story with sceneArt:false still renders no frame anywhere', () => {
    const id = mod.STORIES[NC] ? NC : null;
    if (!id || mod.CATALOG.find((c) => c.id === id)?.sceneArt !== false) return;
    for (const scene of Object.values(mod.STORIES[id].scenes)) expect(mod.hasSceneArt(id, scene.id)).toBe(false);
  });

  it('Tin Star: scene1, 2a-2b, 3a-3d, 4a-4h, 5a-5p show art; scene6a shows no frame and requests no image', () => {
    if (!mod.STORIES[TS]) return; // story not on this branch
    const ART = ['scene1', 'scene2a', 'scene2b', 'scene3a', 'scene3b', 'scene3c', 'scene3d', 'scene4a', 'scene4b', 'scene4c', 'scene4d', 'scene4e', 'scene4f', 'scene4g', 'scene4h', 'scene5a', 'scene5b', 'scene5c', 'scene5d', 'scene5e', 'scene5f', 'scene5g', 'scene5h', 'scene5i', 'scene5j', 'scene5k', 'scene5l', 'scene5m', 'scene5n', 'scene5o', 'scene5p'];
    expect(mod.CATALOG.find((c) => c.id === TS).sceneArt).toEqual(ART);
    enter(TS, 'scene1');
    const fig = $('[data-testid="scene-art"]');
    expect(fig).toBeTruthy();
    expect($('[data-testid="scene-art-img"]').getAttribute('src')).toBe(assetUrl(`/art/${TS}/scene1.png`));
    for (const id of ART.slice(1)) {
      enter(TS, id);
      expect($('[data-testid="scene-art-img"]').getAttribute('src')).toBe(assetUrl(`/art/${TS}/${id}.png`));
    }
    enter(TS, 'scene6a');
    expect($('[data-testid="scene-art"]')).toBeNull();
    expect(document.querySelector('#app img[src*="/art/"]')).toBeNull();
    for (const scene of Object.values(mod.STORIES[TS].scenes)) {
      expect(mod.hasSceneArt(TS, scene.id)).toBe(ART.includes(scene.id));
    }
  });
});
