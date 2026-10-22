import { describe, it, expect, beforeAll, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pageMeta, loadCatalog, LANDING_IMAGE, storyShareImage } from '../scripts/share-meta.mjs';
import { STORIES } from '../src/stories/index.js';
import { STORY_IDS, isKnownStory } from '../src/stories/lazy.js';

vi.mock('../src/auth/supabaseClient.js', () => ({
  getSupabaseClient: () => null,
  isSupabaseConfigured: () => false,
  __resetSupabaseClientForTests: () => {},
}));

const ID = 'tin-star-cold-night';
const root = join(__dirname, '..');
const $ = (sel) => document.querySelector(sel);
let mod;

beforeAll(async () => {
  window.scrollTo = () => {};
  Element.prototype.scrollIntoView = () => {};
  document.body.innerHTML = '<div id="app"></div>';
  mod = await import('../src/main.js');
}, 60000);

describe('Tin Star, Cold Night wiring', () => {
  it('is registered in the eager + lazy registries with all 97 scenes', () => {
    expect(isKnownStory(ID)).toBe(true);
    expect(STORY_IDS).toContain(ID);
    const story = STORIES[ID];
    expect(story.title).toBe('Tin Star, Cold Night');
    expect(story.startSceneId).toBe('scene1');
    expect(Object.keys(story.scenes)).toHaveLength(97);
    expect(story.scenes.scene1.choices).toHaveLength(2);
  });

  it('is a live CATALOG story with copy and no "Lodestar" anywhere in its entry', () => {
    const entry = mod.CATALOG.find((c) => c.id === ID);
    expect(entry.available).toBe(true);
    for (const k of ['title', 'blurb', 'blurbShort', 'hook', 'badge', 'coverAlt']) expect(entry[k], k).toBeTruthy();
    expect(JSON.stringify(entry)).not.toMatch(/lodestar/i);
    expect(entry.blurb).not.toMatch(/\[player_name\]/);
  });

  it('plays scene1 → first choice → scene2', () => {
    mod.setState({ view: 'reader', storyId: ID, sceneId: 'scene1', previousSceneId: '', path: ['scene1'],
      playerName: 'Jess', spice: 'warm', whatIfHighlightId: '', savePromptVisible: false });
    expect($('[data-testid="choice-prompt"]')).toBeTruthy();
    const btns = document.querySelectorAll('[data-action="choose"]');
    expect(btns.length).toBe(2);
    /** @type {HTMLButtonElement} */ (btns[0]).click();
    expect(mod.state.sceneId).toMatch(/^scene2[ab]$/);
    expect(mod.state.path).toEqual(['scene1', mod.state.sceneId]);
  });
});

describe('Tin Star art fallbacks (no cover / scene art yet)', () => {
  it('catalog declares no cover and no scene art, so the fallback must carry it', () => {
    const entry = mod.CATALOG.find((c) => c.id === ID);
    expect(entry.coverSrc).toBe('');
    expect(entry.sceneArt).toBe(false);
  });

  it('card and start dock use the CSS placeholder; no img points at missing art', () => {
    mod.setState({ view: 'landing', storyId: ID });
    const card = $(`[data-testid="story-${ID}"]`);
    expect(card.querySelector('img')).toBeNull();
    expect(card.querySelector('[data-testid="card-cover-fallback"]')).toBeTruthy();
    expect($('[data-testid="story-cover"]')).toBeNull();
    const fb = $('[data-testid="story-cover-fallback"]');
    expect(fb.getAttribute('role')).toBe('img');
    expect(fb.getAttribute('aria-label')).toBeTruthy();
    for (const img of document.querySelectorAll('#app img')) {
      const src = img.getAttribute('src') || '';
      expect(src, 'no img to missing tin-star art').not.toMatch(/tin-star/);
      const local = src.replace(/^\/romance-forge\//, '/').replace(/^\//, '');
      if (local && !/^https?:/.test(src)) expect(existsSync(join(root, 'public', local)), src).toBe(true);
    }
  });

  it('reader renders no scene-art frame (no empty box, no image request)', () => {
    mod.setState({ view: 'reader', storyId: ID, sceneId: 'scene1', previousSceneId: '', path: ['scene1'],
      playerName: 'Jess', spice: 'warm', whatIfHighlightId: '', savePromptVisible: false });
    expect($('[data-testid="scene-art"]')).toBeNull();
    expect(document.querySelector('#app img[src*="tin-star"]')).toBeNull();
  });

  it('other stories still render their scene-art frame', () => {
    mod.setState({ view: 'reader', storyId: 'the-soft-alibi', sceneId: 'scene1', previousSceneId: '', path: ['scene1'],
      playerName: 'Jess', spice: 'warm', whatIfHighlightId: '', savePromptVisible: false });
    expect($('[data-testid="scene-art"]')).toBeTruthy();
  });

  it('share page falls back to the landing image (an existing file) with a clean alt', () => {
    if (!existsSync(join(root, 'public/art', ID, 'scene1.jpg'))) expect(storyShareImage(ID)).toBe(LANDING_IMAGE);
    const story = loadCatalog().find((c) => c.id === ID);
    const m = pageMeta('/romance-forge/', story);
    expect(existsSync(join(root, 'public', m.imagePath))).toBe(true);
    if (m.imagePath === LANDING_IMAGE) expect(m.imageAlt).toBe('Tin Star, Cold Night — Romance Forge');
    expect(m.description).toBe(story.blurb);
    expect(JSON.stringify(m)).not.toMatch(/lodestar/i);
    // Stories with real art keep their own share image.
    expect(storyShareImage('the-soft-alibi')).toBe('/art/the-soft-alibi/scene1.jpg');
  });

  it('CSS defines the placeholder classes', () => {
    const css = readFileSync(join(root, 'src/styles.css'), 'utf8');
    expect(css).toMatch(/\.start-dock-cover--placeholder\s*\{/);
    expect(css).toMatch(/\.story-card-placeholder--ember\s*\{/);
  });
});
