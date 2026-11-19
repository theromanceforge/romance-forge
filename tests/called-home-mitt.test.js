import { describe, it, expect, afterEach, vi } from 'vitest';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('../src/auth/supabaseClient.js', () => ({
  getSupabaseClient: () => null,
  isSupabaseConfigured: () => false,
  __resetSupabaseClientForTests: () => {},
}));

const root = join(__dirname, '..');
async function loadApp(search = '') {
  vi.resetModules();
  window.history.replaceState(null, '', `/romance-forge/${search}`);
  window.scrollTo = () => {};
  document.body.innerHTML = '<div id="app"></div>';
  const mod = await import('../src/main.js');
  mod.setState({ view: 'landing', storyId: 'called-home' });
  return {
    lead: document.querySelector('[data-testid="lead-cover"]'),
    cover: document.querySelector('[data-testid="story-called-home"] img.story-card-cover'),
  };
}
afterEach(() => { sessionStorage.clear(); window.history.replaceState(null, '', '/'); });

describe('Called Home hero (mitt) on the public card', () => {
  it('public landing has no Coming-soon lead; the live card uses the mitt', async () => {
    const { lead, cover } = await loadApp('');
    expect(lead).toBeNull();
    expect(cover).toBeTruthy();
    expect(cover.getAttribute('src')).toMatch(/\/art\/called-home\/called-home-hero-mitt\.jpg$/);
  });
  it('new file exists, old one untouched, no heavier than the old hero', () => {
    const neu = join(root, 'public/art/called-home/called-home-hero-mitt.jpg');
    const old = join(root, 'public/art/called-home/palette-test-mood.jpg');
    expect(existsSync(neu) && existsSync(old)).toBe(true);
    expect(statSync(neu).size).toBeLessThanOrEqual(statSync(old).size);
  });
});
