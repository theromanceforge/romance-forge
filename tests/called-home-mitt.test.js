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
  mod.setState({ view: 'landing' });
  return document.querySelector('[data-testid="lead-cover"]');
}
afterEach(() => { sessionStorage.clear(); window.history.replaceState(null, '', '/'); });

describe('Called Home hero (mitt) preview', () => {
  it('default landing keeps the current hero', async () => {
    const img = await loadApp('');
    expect(img.getAttribute('src')).toMatch(/\/art\/called-home\/palette-test-mood\.jpg$/);
  });
  it('?preview=called-home-mitt shows the new hero; persists; ?preview=off clears', async () => {
    let img = await loadApp('?preview=called-home-mitt');
    expect(img.getAttribute('src')).toMatch(/\/art\/called-home\/called-home-hero-mitt\.jpg$/);
    expect(img.getAttribute('alt')).toMatch(/^Called Home — /);
    img = await loadApp('');
    expect(img.getAttribute('src')).toMatch(/called-home-hero-mitt\.jpg$/);
    img = await loadApp('?preview=off');
    expect(img.getAttribute('src')).toMatch(/palette-test-mood\.jpg$/);
  });
  it('new file exists, old one untouched, no heavier than the old hero', () => {
    const neu = join(root, 'public/art/called-home/called-home-hero-mitt.jpg');
    const old = join(root, 'public/art/called-home/palette-test-mood.jpg');
    expect(existsSync(neu) && existsSync(old)).toBe(true);
    expect(statSync(neu).size).toBeLessThanOrEqual(statSync(old).size);
  });
});
