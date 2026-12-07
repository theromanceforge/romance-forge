import { describe, it, expect, beforeAll } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { loadRawCatalog } from '../scripts/share-meta.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ID = 'worth-the-wait';

let mod;
let card;
beforeAll(async () => {
  window.scrollTo = () => {};
  document.body.innerHTML = '<div id="app"></div>';
  mod = await import('../src/main.js');
  mod.setState({ view: 'landing' });
  card = document.querySelector(`[data-testid="soon-${ID}"]`);
});

describe('Worth the Wait coming-soon teaser', () => {
  it('shows a Coming-soon card with title, kicker and a short teaser', () => {
    expect(card).toBeTruthy();
    expect(card.querySelector('.soon-card-kicker').textContent).toBe('Coming soon');
    expect(card.querySelector('.soon-card-title').textContent).toBe('Worth the Wait');
    const teaser = card.querySelector('.soon-card-teaser').textContent;
    expect(teaser).toMatch(/Ezra Whitlock/);
    expect(teaser).toMatch(/Tess Marlowe/);
    expect(teaser).toMatch(/Cutler Gap/);
    expect(teaser.split(/\s+/).length).toBeLessThanOrEqual(30);
  });

  it('does not spoil the Row of forty firs', () => {
    const src = readFileSync(join(root, 'src/main.js'), 'utf8');
    const entry = src.slice(src.indexOf(`id: '${ID}'`), src.indexOf('function renderLeadHeroHtml'));
    expect(entry).not.toMatch(/\bfirs?\b|\brow\b|forty/i);
  });

  it('cannot be started: not in CATALOG, no picker card, no Begin, no share page', () => {
    expect(mod.CATALOG.map((c) => c.id)).not.toContain(ID);
    expect(document.querySelector(`[data-action="pick-story"][data-story-id="${ID}"]`)).toBeNull();
    expect(card.querySelector('button, a')).toBeNull();
    expect(loadRawCatalog().map((c) => c.id)).not.toContain(ID);
    expect(existsSync(join(root, 'src/stories', `${ID}.js`))).toBe(false);
  });

  it('art swap: planned cover path first, brand placeholder as fallback that exists', () => {
    const img = card.querySelector('img.soon-card-art');
    expect(img.getAttribute('src')).toMatch(/\/art\/worth-the-wait\/cover\.png$/);
    expect(img.getAttribute('onerror')).toMatch(/\/brand\/logo-heart-anvil\.png/);
    expect(existsSync(join(root, 'public/brand/logo-heart-anvil.png'))).toBe(true);
    expect(img.getAttribute('alt')).toBeTruthy();
  });
});
