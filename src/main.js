import {
  LOADED_STORIES as STORIES,
  DEFAULT_STORY_ID,
  START_SCENE_ID,
  getLoadedStory,
  isKnownStory,
  loadStory,
  prefetchStory,
} from './stories/lazy.js';

/**
 * Loaded story by id (throws if its chunk hasn't loaded yet).
 * @param {string} id
 * @returns {import('./engine.js').Story}
 */
function getStory(id) {
  const s = getLoadedStory(id);
  if (!s) throw new Error(`Story not loaded: ${id}`);
  return s;
}
import {
  substituteName,
  getScene,
  getSceneText,
  getChoiceText,
  getChoices,
  isEnding,
  resolveChoice,
  getSceneArtPath,
} from './engine.js';
import { createGuestSession, isGuest, saveUserId, GUEST_USER_ID } from './auth/session.js';
import {
  CLOUD_AUTH_NOT_CONFIGURED,
  handoffGuestToMockAccount,
  isAuthMockEnabled,
  isMockAuthAllowed,
  loadPersistedAuthSession,
  MOCK_USER_ID,
  persistAuthSession,
  setAuthMockEnabled,
} from './auth/mock.js';
import {
  fetchAuthSession,
  handoffGuestToCloudAccount,
  isSupabaseConfigured,
  onAuthSessionChange,
  signInWithPassword,
  signOutCloud,
  signUpWithPassword,
} from './auth/cloud.js';
import { getSupabaseClient } from './auth/supabaseClient.js';
import { renderAuthHeaderControl, renderAuthModal } from './auth/ui.js';
import { appendPath, createSaveRecord, trimPathToScene } from './save/record.js';
import {
  createLocalSaveStore,
  createCloudSaveStoreStub,
  createSupabaseSaveStore,
} from './save/store.js';
import { shouldShowSavePrompt, markSavePromptDismissed } from './save/prompt.js';
import { resumeSceneLabel, humanizeSceneId } from './save/resumeLabel.js';
import { getAdsConfig } from './ads/config.js';
import { shouldShowInterstitial, isEndingDestination } from './ads/shouldShow.js';
import {
  selectWhatIfCards,
  renderWhatIfMapHtml,
  renderWhatIfCompactHtml,
  pathForReplayFrom,
  saveLastFinished,
  loadLastFinished,
  clearLastFinished,
} from './whatIf.js';
import { showInterstitial, ensureAdSenseScript } from './ads/interstitial.js';
import {
  bumpAdsStat,
  getStoryAdsShown,
  bumpStoryAdsShown,
  resetStoryAdsShown,
} from './ads/stats.js';
import {
  getGuestReview,
  setGuestReview,
  dismissGuestReview,
  hasGuestReviewDecision,
  REVIEW_BODY_MAX,
} from './reviews/localStore.js';
import {
  createSupabaseReviewStore,
  createReviewStoreStub,
  createReviewRecord,
  aggregateFromStars,
} from './reviews/supabaseStore.js';
import { assetUrl } from './assetUrl.js';
import { track, bindOutboundTracking } from './analytics.js';

/** Public brand sprite — base-aware so Pages does not 404 at domain root. */
document.documentElement.style.setProperty(
  '--brand-icons-grid',
  `url("${assetUrl('/brand/icons-grid.png')}")`
);

import {
  shouldShowReviewPrompt,
  renderEndingReviewPanel,
  renderCatalogStarLine,
  renderReadersSayStrip,
  renderCsMailtoLink,
  csMailtoHref,
  defaultReviewDisplayName,
  CS_EMAIL,
} from './reviews/ui.js';

const SPICE_KEY = 'romanceForge.spice';
/** Friendly default heroine name: the name step is optional (one-tap Begin). */
export const DEFAULT_PLAYER_NAME = 'Rose';

/** Typed name, or the friendly default when the field is left empty. */
function resolvePlayerName(raw) {
  const name = String(raw ?? '').trim();
  return name || DEFAULT_PLAYER_NAME;
}

/** Analytics only records a name the reader actually chose (not the default). */
function chosenNameForAnalytics(name) {
  return name === DEFAULT_PLAYER_NAME ? '' : name;
}
const STORY_KEY = 'romanceForge.storyId';

const localSaveStore = createLocalSaveStore();
const supabaseClient = getSupabaseClient();
const cloudConfigured = Boolean(supabaseClient) && isSupabaseConfigured();
/** Live cloud when env present; stub otherwise (tests / no env). */
const cloudSaveStore = supabaseClient
  ? createSupabaseSaveStore(supabaseClient)
  : createCloudSaveStoreStub();
const cloudReviewStore = supabaseClient
  ? createSupabaseReviewStore(supabaseClient)
  : createReviewStoreStub();

/** @returns {import('./engine.js').Story} */
function activeStory() {
  const id = state?.storyId;
  return getLoadedStory(id || DEFAULT_STORY_ID);
}

/** Brand cover path for a story slug. */
function storyCoverPath(storyId) {
  const id = storyId || DEFAULT_STORY_ID;
  return assetUrl(`/brand/cover-${id}.png`);
}

/** Cover for a CATALOG entry; '' when the story has no cover art yet (render the placeholder). */
function coverSrcFor(entry) {
  if (!entry) return storyCoverPath(DEFAULT_STORY_ID);
  if (typeof entry.coverSrc === 'string') return entry.coverSrc;
  return storyCoverPath(entry.id);
}

/**
 * Whether the reader renders an art frame for a scene. CATALOG `sceneArt`:
 * true/omitted = every scene, false = none, string[] = only those scene ids.
 */
function hasSceneArt(storyId, sceneId) {
  const entry = CATALOG.find((c) => c.id === storyId);
  if (!entry || entry.sceneArt === undefined || entry.sceneArt === true) return true;
  if (Array.isArray(entry.sceneArt)) return entry.sceneArt.includes(sceneId);
  return entry.sceneArt !== false;
}

/** Scene art URL: `.png` by default; scene ids in CATALOG `sceneArtJpg` ship as `.jpg` (web copies). */
function sceneArtSrc(storyId, scene) {
  const path = getSceneArtPath(storyId, scene);
  const entry = CATALOG.find((c) => c.id === storyId);
  return entry?.sceneArtJpg === true || entry?.sceneArtJpg?.includes(scene.id) ? path.replace(/\.png$/, '.jpg') : path;
}

/** Branded ink-and-ember cover stand-in (no image request) for stories without cover art. */
function coverPlaceholderHtml(entry) {
  return `<div
            class="start-dock-cover start-dock-cover--placeholder"
            role="img"
            aria-label="${escapeHtml(entry.coverAlt || entry.title)}"
            data-testid="story-cover-fallback"
          >
            <img class="cover-placeholder-mark" src="${assetUrl('/brand/logo-heart-anvil.png')}" alt="" width="64" height="64" aria-hidden="true" />
            <span class="cover-placeholder-title" aria-hidden="true">${escapeHtml(entry.title)}</span>
          </div>`;
}

function persistGuestProgress(partial = {}) {
  const sceneId = partial.sceneId ?? state.sceneId;
  const path = partial.path ?? state.path;
  const storySlug = partial.storyId ?? state.storyId ?? DEFAULT_STORY_ID;
  if (!sceneId || !path?.length) return;
  const record = createSaveRecord({
    userId: saveUserId(state.auth),
    storySlug,
    sceneId,
    path,
  });
  localSaveStore.save(record);
  // Authenticated: also persist to cloud (fire-and-forget; guest path unchanged).
  if (!isGuest(state.auth) && cloudConfigured) {
    Promise.resolve(cloudSaveStore.save(record)).catch((err) => {
      console.warn('[save] cloud persist failed', err?.message || err);
    });
  }
}

/**
 * Prefer cloud (via local userId cache seeded on login) over guest local when authenticated.
 * Sync for landing resume UI; cloud is refreshed async on auth.
 */
function loadGuestSave(storySlug = state.storyId || DEFAULT_STORY_ID) {
  if (state.cloudResume && state.cloudResume.storySlug === storySlug) {
    return state.cloudResume;
  }
  const uid = saveUserId(state.auth);
  const own = localSaveStore.load(uid, storySlug);
  if (own) return own;
  if (!isGuest(state.auth)) {
    return localSaveStore.load(GUEST_USER_ID, storySlug);
  }
  return null;
}

async function refreshCloudResume(storySlug = state.storyId || DEFAULT_STORY_ID) {
  if (isGuest(state.auth) || !cloudConfigured) {
    if (state.cloudResume) setState({ cloudResume: null });
    return;
  }
  try {
    const remote = await cloudSaveStore.load(state.auth.userId, storySlug);
    if (remote) {
      localSaveStore.save(remote);
      setState({ cloudResume: remote });
      return;
    }
  } catch (err) {
    console.warn('[save] cloud resume load failed', err?.message || err);
  }
  const local = localSaveStore.load(state.auth.userId, storySlug);
  setState({ cloudResume: local });
}

async function applyAuthenticatedSession(session, statusMessage = '') {
  const storySlug = state.storyId || DEFAULT_STORY_ID;
  const inProgress =
    state.path?.length && state.sceneId
      ? { sceneId: state.sceneId, path: state.path }
      : null;
  try {
    await handoffGuestToCloudAccount({
      localStore: localSaveStore,
      cloudStore: cloudConfigured ? cloudSaveStore : null,
      storySlug,
      userId: session.userId,
      inProgress,
    });
  } catch (err) {
    console.warn('[auth] guest handoff failed', err?.message || err);
  }
  persistAuthSession(session);
  setState({
    auth: session,
    authModalOpen: false,
    authStatusMessage: statusMessage,
    savePromptVisible: false,
  });
  await refreshCloudResume(storySlug);
}

function maybeOfferSavePrompt(trigger) {
  if (
    !shouldShowSavePrompt({
      session: state.auth,
      alreadyShown: state.savePromptShown,
    })
  ) {
    return;
  }
  state = {
    ...state,
    savePromptShown: true,
    savePromptVisible: true,
    savePromptTrigger: trigger,
  };
}


function clearGuestSave(storySlug = state.storyId || DEFAULT_STORY_ID) {
  const clear = localSaveStore.clear;
  if (typeof clear === 'function') {
    clear.call(localSaveStore, saveUserId(state.auth), storySlug);
  }
}

function openAuthModal(tab = 'signin', statusMessage = '') {
  setState({
    authModalOpen: true,
    authModalTab: tab === 'signup' ? 'signup' : 'signin',
    authStatusMessage: statusMessage,
  });
}

function closeAuthModal() {
  setState({ authModalOpen: false, authStatusMessage: '' });
}

function authModalHtml() {
  return renderAuthModal({
    open: state.authModalOpen,
    tab: state.authModalTab,
    session: state.auth,
    statusMessage: state.authStatusMessage,
    mockEnabled: isAuthMockEnabled(),
    cloudConfigured,
  });
}

function authHeaderHtml() {
  return renderAuthHeaderControl({ session: state.auth });
}

/**
 * Local mock handoff: copy guest SaveRecord → mock-user, set AuthSession.
 * Pure local — no network.
 */
function runMockAccountHandoff() {
  const storySlug = state.storyId || DEFAULT_STORY_ID;
  const { session, copied } = handoffGuestToMockAccount({
    localStore: localSaveStore,
    storySlug,
  });
  // Also copy in-progress reader path if guest has no stored record yet.
  if (!copied && state.path?.length && state.sceneId) {
    const record = createSaveRecord({
      userId: MOCK_USER_ID,
      storySlug,
      sceneId: state.sceneId,
      path: state.path,
    });
    localSaveStore.save(record);
  }
  persistAuthSession(session);
  setState({
    auth: session,
    authModalOpen: false,
    authStatusMessage: '',
    savePromptVisible: false,
  });
}


/** Persist guest progress on tab hide/close; offer save prompt flags for next landing (no alert). */
function handleGuestPageHide() {
  if (state.view !== 'reader') return;
  persistGuestProgress();
  if (isGuest(state.auth)) maybeOfferSavePrompt('exit');
}

/** Closing line on the ending screen when a story has no `endingLine` of its own. */
const DEFAULT_ENDING_LINE = 'Your story ends here — for now.';

/** @type {{ id: string, title: string, blurb: string, blurbShort: string, available: boolean, preview?: boolean, accentSrc?: string, coverSrc: string, sceneArt?: boolean | string[], sceneArtJpg?: string[], shareImage?: string, coverAlt: string, hook: string, pull: string, chips: string[], badge: string, endingLine?: string, whatIf?: Array<{ sceneId: string, choiceIndex?: number, target?: string, tease?: string }> }} */
const CATALOG = [
  {
    id: 'until-the-quiet-breaks',
    title: 'Until the Quiet Breaks',
    blurb:
      "Fifteen years gone. One letter that never quite asks you to come home. In Somerton the rain hasn't changed, and neither, it seems, has the man who stayed.",
    /** Phone one-liner (<640px) shown instead of the full blurb. */
    blurbShort: "Fifteen years gone. One letter. A town in the rain, and the man who stayed.",
    available: true,
    accentSrc: assetUrl('/brand/cover-until-the-quiet-breaks-square.png'),
    coverSrc: assetUrl('/brand/cover-until-the-quiet-breaks.png'),
    coverAlt: 'Until the Quiet Breaks — rainy Somerton station woodcut',
    hook: 'Somerton rain. John Shaw still waiting. A quiet that wants to break— on your terms.',
    pull: 'The blue door still waits in the rain.',
    chips: ['Somerton rain', 'John Shaw', '10 endings'],
    badge: '10 endings · Warm & Hot',
    endingLine: "The quiet isn't done with you.",
  },
  {
    id: 'what-the-sister-kept',
    title: 'What the Sister Kept',
    blurb:
      "Seven years of Harborwick fog. Then a detective on your doorstep who says your name like it's evidence.",
    /** Phone one-liner (<640px) shown instead of the full blurb. */
    blurbShort: "Seven years of fog. A detective who already knows your name.",
    available: true,
    accentSrc: assetUrl('/brand/cover-what-the-sister-kept-square.png'),
    coverSrc: assetUrl('/brand/cover-what-the-sister-kept.png'),
    coverAlt: 'What the Sister Kept — a doorway in Harborwick fog',
    hook: "Harborwick fog. William Akers at the door. A secret seven years deep.",
    pull: 'Hope and dread share the doorway.',
    chips: ['Harborwick', 'William Akers', 'Cold case'],
    badge: 'Mystery · Warm & Hot',
  },
  {
    id: 'the-living-key',
    title: 'The Living Key',
    blurb:
      "The witch school at Ashmere hums with old wards and older secrets. Tonight you stand your trial before the whole cliff, and the man they send for you does not look away.",
    /** Phone one-liner (<640px) shown instead of the full blurb. */
    blurbShort: "The wards are singing wrong—and the handler they send for you won't look away.",
    available: true,
    accentSrc: assetUrl('/brand/cover-the-living-key-square.png'),
    coverSrc: assetUrl('/brand/cover-the-living-key.png'),
    coverAlt: 'The Living Key — Ashmere wards woodcut',
    hook: 'Ashmere. Cassian Rook. The wards are singing wrong.',
    pull: 'A living key. A dying ward-song. A choice that remakes the cliff.',
    chips: ['Ashmere', 'Cassian Rook', '10 endings'],
    badge: '10 endings · Warm & Hot / Magical romance',
  },
  {
    id: 'the-soft-alibi',
    title: 'The Soft Alibi',
    blurb:
      "Crownspire is all glass and good manners. The wine is open, the hour is late, and the man across the hall needs you to remember tonight exactly his way.",
    /** Phone one-liner (<640px) shown instead of the full blurb. */
    blurbShort: "A late knock. An open bottle. A neighbor who needs your version of tonight.",
    available: true,
    accentSrc: assetUrl('/brand/cover-the-soft-alibi-square.png'),
    coverSrc: assetUrl('/brand/cover-the-soft-alibi.png'),
    coverAlt: 'The Soft Alibi — Crownspire glass at a late hour',
    hook: "Crownspire glass. Nolan Greer across the hall. A story he needs you to tell his way.",
    pull: 'Wine on marble. Unused perfume. The softest alibi money can buy.',
    chips: ['Crownspire', 'Nolan Greer', '10 endings'],
    badge: '10 endings · Warm & Hot / Glass-tower romance',
  },
  {
    id: 'tin-star-cold-night',
    title: 'Tin Star, Cold Night',
    blurb:
      "Three weeks after you ran from your own wedding night, your face turns up on a murder handbill. The disgraced ex-marshal who works the ranch where you're hiding is using it to light the stove.",
    /** Phone one-liner (<640px) shown instead of the full blurb. */
    blurbShort: 'A murder handbill with your face. A disgraced marshal. A blizzard coming.',
    available: true,
    accentSrc: assetUrl('/brand/cover-tin-star-cold-night-square.png'),
    coverSrc: assetUrl('/brand/cover-tin-star-cold-night.png'),
    coverAlt: 'Tin Star, Cold Night — Romance Forge',
    // Scene art wired: scene1, scene2a-2b, scene3a-3d, scene4a-4h, scene5a-5p, 6a-6p; other scenes render no frame.
    sceneArt: ['scene1', 'scene2a', 'scene2b', 'scene3a', 'scene3b', 'scene3c', 'scene3d', 'scene4a', 'scene4b', 'scene4c', 'scene4d', 'scene4e', 'scene4f', 'scene4g', 'scene4h', 'scene5a', 'scene5b', 'scene5c', 'scene5d', 'scene5e', 'scene5f', 'scene5g', 'scene5h', 'scene5i', 'scene5j', 'scene5k', 'scene5l', 'scene5m', 'scene5n', 'scene5o', 'scene5p'],
    // Share-page OG image (when ungated): the square cover.
    shareImage: '/brand/cover-tin-star-cold-night-square.png',
    hook: 'Montana Territory, January 1887. Gideon Pruett at the stove. Riders at the gate, and a blizzard coming in.',
    pull: 'Wanted for murder. Five hundred dollars. The county isn\'t particular.',
    chips: ['Montana Territory', 'Gideon Pruett', '10 endings'],
    badge: '10 endings · Warm & Hot / Western romance',
  },
  {
    id: 'off-the-clock',
    title: 'Off the Clock',
    // Catalog copy: PREMISE.md facts only (nothing past scene 1).
    blurb:
      "You're an ER doctor on forced leave, hiding in a beach cottage on Pelican Shoal after the summer crowds have gone. You've stopped eating. Then Hollis Tillett, the man who manages the place, pockets your phone and cooks you eggs. And a storm is coming.",
    /** Phone one-liner (<640px) shown instead of the full blurb. */
    blurbShort: "A doctor who's stopped eating. A man who cooks for her. A storm on the way.",
    available: true,
    accentSrc: assetUrl('/brand/cover-off-the-clock-square.png'),
    coverSrc: assetUrl('/brand/cover-off-the-clock.png'),
    coverAlt: 'Off the Clock — a woman and a man close together on the porch of a weathered beach cottage, gray sea behind them, a lamp lit inside',
    // Only scene1 has art: frame on scene1, none elsewhere (no 404s).
    sceneArt: ['scene1'],
    // Share-page OG image (when ungated): the square cover.
    shareImage: '/brand/cover-off-the-clock-square.png',
    hook: 'Pelican Shoal in October. Hollis Tillett in your kitchen. Your phone in his pocket.',
    pull: 'Eat that, and you get it back Sunday.',
    chips: ['Outer Banks', 'Hollis Tillett', '10 endings'],
    badge: '10 endings · Warm & Hot / Beach-town romance',
  },
  {
    id: 'called-home',
    title: 'Called Home',
    blurb:
      "You've been home thirteen days, and you own your father's ball club. His biggest partner wants the aging catcher gone before he catches a hundred and ten games and locks in next year's salary. Then the team leaves on a twelve-day road trip, and you go with it.",
    /** Phone one-liner (<640px) shown instead of the full blurb. */
    blurbShort: "Your father's team. His catcher. A hundred and ten games.",
    available: true,
    accentSrc: assetUrl('/art/called-home/called-home-hero-mitt.jpg'),
    coverSrc: assetUrl('/art/called-home/called-home-hero-mitt.jpg'),
    coverAlt: 'Called Home — two people at a ballpark fence at night, a cap and mitt in his hand',
    // Scene art: scene1, scene2a, scene2b; other scenes render no frame.
    sceneArt: ['scene1', 'scene2a', 'scene2b'],
    shareImage: '/art/called-home/called-home-hero-mitt.jpg',
    hook: 'Bellwater in July. Reid Garrity behind the plate. A board that wants him gone by the deadline.',
    pull: 'Nobody his age catches a hundred and ten.',
    chips: ['Bellwater', 'Reid Garrity', '10 endings'],
    badge: '10 endings · Warm & Hot / Sports romance',
  },
  {
    id: 'never-made-a-move',
    title: 'Never Made a Move',
    // Catalog copy: PREMISE logline facts only (nothing past scene 1; the confession stays hidden).
    blurb:
      "You're maid of honor at your sister's wedding on a Maine island, and your engagement ended last month. You came off the ferry alone. Eli Keene, the best man, is waiting on the dock. He has stood beside you for six years, and he has never made a move.",
    /** Phone one-liner (<640px) shown instead of the full blurb. */
    blurbShort: 'A wedding week. An empty chair. The best man who never made a move.',
    available: true,
    accentSrc: assetUrl('/brand/cover-never-made-a-move.jpg'),
    coverSrc: assetUrl('/brand/cover-never-made-a-move.jpg'),
    coverAlt: 'Never Made a Move — a woman and a man apart on a cliff lawn at dusk, a white clapboard inn behind them, a box of autumn flowers between',
    // Scene art: every scene, scene1-scene10j (97/97). scene1-3d are PNG; L4-L10 are web JPEG.
    sceneArt: [
      'scene1', 'scene2a', 'scene2b', 'scene3a', 'scene3b', 'scene3c', 'scene3d',
      'scene4a', 'scene4b', 'scene4c', 'scene4d', 'scene4e', 'scene4f', 'scene4g', 'scene4h', 'scene5a', 'scene5b', 'scene5c', 'scene5d', 'scene5e', 'scene5f', 'scene5g', 'scene5h', 'scene5i', 'scene5j', 'scene5k', 'scene5l', 'scene5m', 'scene5n', 'scene5o', 'scene5p',
      'scene6a', 'scene6b', 'scene6c', 'scene6d', 'scene6e', 'scene6f', 'scene6g', 'scene6h', 'scene6i', 'scene6j', 'scene6k', 'scene6l', 'scene6m', 'scene6n', 'scene6o', 'scene6p',
      'scene7a', 'scene7b', 'scene7c', 'scene7d', 'scene7e', 'scene7f', 'scene7g', 'scene7h', 'scene7i', 'scene7j', 'scene7k', 'scene7l', 'scene7m', 'scene7n', 'scene7o', 'scene7p',
      'scene8a', 'scene8b', 'scene8c', 'scene8d', 'scene8e', 'scene8f', 'scene8g', 'scene8h', 'scene8i', 'scene8j', 'scene8k', 'scene8l', 'scene8m', 'scene8n', 'scene8o', 'scene8p',
      'scene9a', 'scene9b', 'scene9c', 'scene9d', 'scene9e', 'scene9f', 'scene9g', 'scene9h',
      'scene10a', 'scene10b', 'scene10c', 'scene10d', 'scene10e', 'scene10f', 'scene10g', 'scene10h', 'scene10i', 'scene10j',
    ],
    // Layers 4-10 art is web JPEG; scene1-3d stay PNG.
    sceneArtJpg: [
      'scene4a', 'scene4b', 'scene4c', 'scene4d', 'scene4e', 'scene4f', 'scene4g', 'scene4h', 'scene5a', 'scene5b', 'scene5c', 'scene5d', 'scene5e', 'scene5f', 'scene5g', 'scene5h', 'scene5i', 'scene5j', 'scene5k', 'scene5l', 'scene5m', 'scene5n', 'scene5o', 'scene5p',
      'scene6a', 'scene6b', 'scene6c', 'scene6d', 'scene6e', 'scene6f', 'scene6g', 'scene6h', 'scene6i', 'scene6j', 'scene6k', 'scene6l', 'scene6m', 'scene6n', 'scene6o', 'scene6p',
      'scene7a', 'scene7b', 'scene7c', 'scene7d', 'scene7e', 'scene7f', 'scene7g', 'scene7h', 'scene7i', 'scene7j', 'scene7k', 'scene7l', 'scene7m', 'scene7n', 'scene7o', 'scene7p',
      'scene8a', 'scene8b', 'scene8c', 'scene8d', 'scene8e', 'scene8f', 'scene8g', 'scene8h', 'scene8i', 'scene8j', 'scene8k', 'scene8l', 'scene8m', 'scene8n', 'scene8o', 'scene8p',
      'scene9a', 'scene9b', 'scene9c', 'scene9d', 'scene9e', 'scene9f', 'scene9g', 'scene9h',
      'scene10a', 'scene10b', 'scene10c', 'scene10d', 'scene10e', 'scene10f', 'scene10g', 'scene10h', 'scene10i', 'scene10j',
    ],
    shareImage: '/brand/cover-never-made-a-move.jpg',
    hook: 'Kittiwake Island in September. Eli Keene on the dock. A week with nowhere to hide.',
    pull: 'He starts a sentence on the dock, and he does not finish it.',
    chips: ['Kittiwake Island', 'Eli Keene', '10 endings'],
    badge: '10 endings · Warm & Hot / Wedding-week romance',
  },
  {
    id: 'worth-the-wait',
    title: 'Worth the Wait',
    // Catalog copy: Editor-cleared PREMISE logline facts only (no spoilers).
    blurb:
      "Every woman in Cutler Gap has tried to get the lieutenant to look up from his saw. He has never so much as taken a casserole. The only woman who hasn't noticed buys her tree from his mother every December and never brings it inside. Six years he's been waiting. Six Decembers she's been working. Christmas Eve is the one night she can't hide, and the one night she's finally off.",
    /** Phone one-liner (<640px) shown instead of the full blurb. */
    blurbShort: "Six years of waiting. One tree she's never brought inside.",
    available: true,
    accentSrc: assetUrl('/brand/cover-worth-the-wait.jpg'),
    coverSrc: assetUrl('/brand/cover-worth-the-wait.jpg'),
    coverAlt: 'Worth the Wait — a snowy mountain hillside below a lit red barn and farmhouse at dusk, engraved in ink',
    // All 97 scenes ship as progressive web JPEGs.
    sceneArt: true,
    sceneArtJpg: true,
    shareImage: '/brand/cover-worth-the-wait.jpg',
    hook: 'Cutler Gap in December. Ezra Whitlock on a ladder. A pie, a pager, and a tree that stays on the porch.',
    pull: "He's turned down every casserole in three counties. She's the only one who never brought one.",
    chips: ['Cutler Gap', 'Ezra Whitlock', '10 endings'],
    badge: '10 endings · Warm & Hot / Holiday romance',
  },
  {
    id: 'null-corridor',
    title: 'Null Corridor',
    blurb:
      'Two surveyors alone on a company ship, mapping a stretch of dark no one has ever crossed. Then the ship starts failing, and something out there answers back.',
    /** Phone one-liner (<640px) shown instead of the full blurb. */
    blurbShort: 'Two of you. One failing ship. And something in the dark that answers back.',
    available: true,
    accentSrc: assetUrl('/brand/cover-null-corridor-square.png'),
    coverSrc: assetUrl('/brand/cover-null-corridor.png'),
    coverAlt: 'Null Corridor — a small survey ship alone in the dark between stars',
    // Scene art so far: scene1 only; other scenes render no frame.
    sceneArt: ['scene1'],
    // Share-page OG image: the square cover.
    shareImage: '/brand/cover-null-corridor-square.png',
    hook: 'Alone on the Solace with Torren Kael, mapping a dark no ship has crossed.',
    pull: "The air is thinning. Something out there is listening. And he's always one breath away.",
    chips: ['The Solace', 'Torren Kael', '10 endings'],
    badge: '10 endings · Warm & Hot / Deep-space romance',
  },
];

/**
 * Preview gate: stories with `preview: true` are dropped from CATALOG (picker,
 * start dock, saves, share pages) unless named in ?preview=<id>[,<id>]. The
 * switch persists for the tab (sessionStorage) so in-app navigation keeps it;
 * ?preview=off clears it.
 */
const PREVIEW_KEY = 'romanceForge.preview';
function previewIds() {
  const ids = new Set();
  try {
    const q = new URLSearchParams(location.search).get('preview');
    if (q === 'off' || q === '') sessionStorage.removeItem(PREVIEW_KEY);
    else if (q) sessionStorage.setItem(PREVIEW_KEY, q);
    const v = sessionStorage.getItem(PREVIEW_KEY) || '';
    for (const id of v.split(',')) if (id.trim()) ids.add(id.trim());
  } catch {
    /* ignore */
  }
  return ids;
}
const PREVIEW_IDS = previewIds();
for (let i = CATALOG.length - 1; i >= 0; i -= 1) {
  if (CATALOG[i].preview && !PREVIEW_IDS.has(CATALOG[i].id)) CATALOG.splice(i, 1);
}

/**
 * Coming-soon teasers. Deliberately NOT in CATALOG:
 * no picker card, no share page, no storyId, no Begin — they cannot be started.
 * Called Home (Story 8) is the lead hero; both also appear in the coming-soon row.
 * Art is TEMPORARY palette-test mood art until Forge Artist cuts covers.
 * Palettes are scoped in styles.css by data-story-id; live stories keep ink-and-ember.
 */
/**
 * Hero preview: ?preview=called-home-mitt swaps in the new Called Home hero
 * (tab-persistent via the shared 'romanceForge.preview' key; ?preview=off clears).
 * Default (public) hero is unchanged.
 */
function heroPreviewOn(id) {
  try {
    const q = new URLSearchParams(location.search).get('preview');
    if (q === 'off' || q === '') sessionStorage.removeItem('romanceForge.preview');
    else if (q) sessionStorage.setItem('romanceForge.preview', q);
    return (sessionStorage.getItem('romanceForge.preview') || '').split(',').map((x) => x.trim()).includes(id);
  } catch {
    return false;
  }
}
const CALLED_HOME_MITT = heroPreviewOn('called-home-mitt');

const COMING_SOON = [
  {
    id: 'called-home',
    title: 'Called Home',
    lead: true,
    teaser: "The owner's daughter inherits her father's team, and the board wants the aging catcher gone.",
    heroSrc: CALLED_HOME_MITT
      ? assetUrl('/art/called-home/called-home-hero-mitt.jpg')
      : assetUrl('/art/called-home/palette-test-mood.jpg'),
    heroAlt: CALLED_HOME_MITT
      ? 'Called Home — two people at a ballpark fence at night, a cap and mitt in his hand'
      : 'Called Home — night ballpark under the lights',
  },
  {
    id: 'off-the-clock',
    title: 'Off the Clock',
    lead: false,
    teaser: '',
    heroSrc: assetUrl('/art/off-the-clock/palette-test-mood.jpg'),
    heroAlt: 'Off the Clock — storm-gray sea and a lit kitchen window',
  },
];
// A teaser whose story is live in CATALOG (e.g. unlocked via ?preview=) drops its Coming-soon card.
for (let i = COMING_SOON.length - 1; i >= 0; i -= 1) {
  if (CATALOG.some((c) => c.id === COMING_SOON[i].id)) COMING_SOON.splice(i, 1);
}

function renderLeadHeroHtml() {
  const lead = COMING_SOON.find((c) => c.lead);
  if (!lead) return '';
  return `
      <section
        class="lead-hero"
        data-story-id="${escapeHtml(lead.id)}"
        data-testid="lead-hero"
        aria-labelledby="lead-hero-title"
      >
        <div class="lead-cover">
          <img
            class="lead-cover-art"
            src="${escapeHtml(lead.heroSrc)}"
            alt="${escapeHtml(lead.heroAlt)}"
            width="1280"
            height="720"
            data-testid="lead-cover"
          />
          <div class="lead-shade" aria-hidden="true"></div>
          <span class="lead-kicker">Coming soon</span>
          <div class="lead-overlay">
            <h2 id="lead-hero-title" class="lead-title">${escapeHtml(lead.title)}</h2>
            ${lead.teaser ? `<p class="lead-teaser" data-testid="lead-teaser">${escapeHtml(lead.teaser)}</p>` : ''}
          </div>
        </div>
      </section>`;
}

function renderComingSoonRowHtml() {
  if (!COMING_SOON.length) return '';
  const cardsHtml = COMING_SOON.map(
    (c) => `
      <aside class="soon-card" data-story-id="${escapeHtml(c.id)}" data-testid="soon-${escapeHtml(c.id)}">
        <img class="soon-card-art" src="${escapeHtml(c.heroSrc)}" alt="${escapeHtml(c.heroAlt)}" width="1280" height="720" />
        <div class="soon-card-body">
          <span class="soon-card-kicker">Coming soon</span>
          <h3 class="soon-card-title">${escapeHtml(c.title)}</h3>
          ${c.teaser ? `<p class="soon-card-teaser">${escapeHtml(c.teaser)}</p>` : ''}
        </div>
      </aside>`
  ).join('');
  return `
      <section class="coming-soon-row" data-testid="coming-soon-row" aria-label="Coming soon">
        <h2 class="section-heading">Coming soon</h2>
        <div class="coming-soon-grid">
          ${cardsHtml}
        </div>
      </section>`;
}

function catalogEntry(storyId) {
  return CATALOG.find((c) => c.id === storyId) || CATALOG.find((c) => c.available) || CATALOG[0];
}

/** Per-story ending-screen line (optional CATALOG `endingLine`), else the neutral default. */
function endingLineFor(storyId) {
  const line = CATALOG.find((c) => c.id === storyId)?.endingLine;
  return typeof line === 'string' && line.trim() ? line.trim() : DEFAULT_ENDING_LINE;
}

function entryTitleFor(storyId) {
  return catalogEntry(storyId)?.title || 'Romance Forge';
}

const app = document.getElementById('app');

function readStoredSpice() {
  try {
    const v = sessionStorage.getItem(SPICE_KEY);
    if (v === 'warm' || v === 'hot') return v;
  } catch {
    /* ignore */
  }
  return '';
}

function readStoredStoryId() {
  // Share links: <base><story-id>/ (static page with that story's OG tags).
  const fromPath = (location.pathname || '').split('/').filter(Boolean).pop();
  if (fromPath && CATALOG.some((c) => c.id === fromPath && c.available)) return fromPath;
  try {
    const v = sessionStorage.getItem(STORY_KEY);
    if (v && CATALOG.some((c) => c.id === v && c.available)) return v;
  } catch {
    /* ignore */
  }
  return CATALOG.find((c) => c.available)?.id || '';
}

/** @type {{ view: 'landing' | 'reader', playerName: string, sceneId: string, previousSceneId: string, spice: '' | 'warm' | 'hot', storyId: string, path: string[], whatIfHighlightId: string, auth: import('./auth/session.js').AuthSession, savePromptShown: boolean, savePromptVisible: boolean, savePromptTrigger: '' | 'choice' | 'exit', authModalOpen: boolean, authModalTab: 'signin' | 'signup', authStatusMessage: string, _pendingResume: boolean, _pendingWhatIfReplay: null | { sceneId: string, path: string[], highlightId: string }, _transitioning?: boolean }} */
let state = {
  view: 'landing',
  playerName: '',
  sceneId: START_SCENE_ID,
  previousSceneId: '',
  spice: readStoredSpice(),
  storyId: readStoredStoryId(),
  path: [],
  whatIfHighlightId: '',
  auth: loadPersistedAuthSession(),
  savePromptShown: false,
  savePromptVisible: false,
  savePromptTrigger: '',
  authModalOpen: false,
  authModalTab: 'signin',
  authStatusMessage: '',
  _pendingResume: false,
  /** @type {null | { sceneId: string, path: string[], highlightId: string }} */
  _pendingWhatIfReplay: null,
  /** @type {import('./save/record.js').SaveRecord | null} */
  cloudResume: null,
  /** @type {Record<string, { average: number, count: number }>} */
  reviewAggregates: {},
  /** @type {import('./reviews/supabaseStore.js').ReviewRecord[]} */
  readersSay: [],
  /** Selected star count while composing an ending review (1–5 or 0). */
  reviewDraftStars: 0,
};

function setState(partial) {
  state = { ...state, ...partial };
  if (partial.spice === 'warm' || partial.spice === 'hot') {
    try {
      sessionStorage.setItem(SPICE_KEY, partial.spice);
    } catch {
      /* ignore */
    }
  }
  if (partial.storyId) {
    try {
      sessionStorage.setItem(STORY_KEY, partial.storyId);
    } catch {
      /* ignore */
    }
  }
  render();
}


async function refreshReviewAggregates() {
  if (!cloudConfigured) return;
  const ids = CATALOG.filter((c) => c.available).map((c) => c.id);
  /** @type {Record<string, { average: number, count: number }>} */
  const next = { ...state.reviewAggregates };
  await Promise.all(
    ids.map(async (id) => {
      try {
        const agg = await cloudReviewStore.fetchAggregate(id);
        next[id] = agg;
      } catch (err) {
        console.warn('[reviews] aggregate', id, err?.message || err);
      }
    })
  );
  setState({ reviewAggregates: next });
}

async function refreshReadersSay(storySlug = state.storyId || DEFAULT_STORY_ID) {
  if (!cloudConfigured || !storySlug) {
    if (state.readersSay?.length) setState({ readersSay: [] });
    return;
  }
  try {
    const latest = await cloudReviewStore.fetchLatest(storySlug, 3);
    setState({ readersSay: latest });
  } catch (err) {
    console.warn('[reviews] readers say failed', err?.message || err);
  }
}

const _reviewHydrateInflight = new Set();
function maybeHydrateCloudReview(storySlug = state.storyId || DEFAULT_STORY_ID) {
  if (!storySlug || isGuest(state.auth) || !cloudConfigured) return;
  if (hasGuestReviewDecision(storySlug)) return;
  if (_reviewHydrateInflight.has(storySlug)) return;
  _reviewHydrateInflight.add(storySlug);
  Promise.resolve(cloudReviewStore.getOwn(state.auth.userId, storySlug))
    .then((own) => {
      if (!own || hasGuestReviewDecision(storySlug)) return;
      setGuestReview({
        status: 'submitted',
        storyId: storySlug,
        stars: own.stars,
        body: own.body || '',
        displayName: own.displayName || 'Reader',
        spice: own.spice === 'hot' ? 'hot' : 'warm',
        createdAt: Date.now(),
      });
      setState({ reviewDraftStars: 0 });
    })
    .catch((err) => {
      console.warn('[reviews] hydrate own failed', err?.message || err);
    })
    .finally(() => {
      _reviewHydrateInflight.delete(storySlug);
    });
}

function submitEndingReview() {
  const storyId = state.storyId || DEFAULT_STORY_ID;
  const stars = state.reviewDraftStars;
  const errEl = app.querySelector('[data-testid="review-error"]');
  if (!stars || stars < 1 || stars > 5) {
    if (errEl) {
      errEl.hidden = false;
      errEl.textContent = 'Pick a star rating (1–5) to submit.';
    }
    return;
  }
  const bodyEl = /** @type {HTMLTextAreaElement | null} */ (
    app.querySelector('[data-testid="review-body"]')
  );
  const nameEl = /** @type {HTMLInputElement | null} */ (
    app.querySelector('[data-testid="review-display-name"]')
  );
  const body = (bodyEl?.value || '').trim().slice(0, REVIEW_BODY_MAX);
  const spice = state.spice === 'hot' ? 'hot' : 'warm';
  const displayName = defaultReviewDisplayName({
    isGuest: isGuest(state.auth),
    playerName: nameEl?.value || state.playerName,
  });

  const guestRecord = {
    status: /** @type {const} */ ('submitted'),
    storyId,
    stars,
    body,
    displayName,
    spice,
    createdAt: Date.now(),
  };
  setGuestReview(guestRecord);
  track('review_submitted', {
    storyId,
    spice,
    meta: { stars, guest: isGuest(state.auth) },
  });

  if (!isGuest(state.auth) && cloudConfigured) {
    const record = createReviewRecord({
      userId: state.auth.userId,
      storySlug: storyId,
      stars,
      body,
      displayName,
      spice,
    });
    Promise.resolve(cloudReviewStore.upsert(record))
      .then(() => refreshReviewAggregates())
      .catch((err) => {
        console.warn('[reviews] cloud upsert failed', err?.message || err);
      });
  }

  setState({ reviewDraftStars: 0 });
}

function renderLanding() {
  const spice = state.spice;
  const entry = catalogEntry(state.storyId);
  const coverSrc = coverSrcFor(entry);
  // Quiet Breaks scene1 art remains a known public asset for tests/branding.
  // '/art/until-the-quiet-breaks/scene1.png'
  const current = activeStory();
  const guestSave = loadGuestSave(state.storyId || DEFAULT_STORY_ID);
  const resumeLabel = guestSave?.sceneId
    ? current
      ? resumeSceneLabel(guestSave.sceneId, current)
      : humanizeSceneId(guestSave.sceneId)
    : '';
  const resumeHtml =
    guestSave && guestSave.sceneId && guestSave.path?.length
      ? `<div class="resume-offer" data-testid="resume-offer">
              <p class="resume-hint">You left off at ${escapeHtml(resumeLabel)}.</p>
              <button type="button" class="btn secondary" data-action="resume" data-testid="resume-btn">
                Continue where you left off
              </button>
              <button type="button" class="btn ghost start-fresh" data-action="start-fresh" data-testid="start-fresh-btn">
                Start fresh
              </button>
            </div>`
      : '';
  // In flow above the story picker (not pinned) so it can't sit under the sticky Begin bar.
  const landingSavePromptHtml = state.savePromptVisible
    ? `<aside class="save-prompt save-prompt--inline save-prompt--landing" data-testid="save-prompt" role="status">
         <p>Save your place — guest progress stays on this browser.</p>
         <div class="save-prompt-actions">
           <button type="button" class="btn secondary" data-action="open-auth-save" data-testid="save-across-devices">
             Save across devices
           </button>
           <button type="button" class="btn ghost" data-action="dismiss-save-prompt" data-testid="dismiss-save-prompt">
             Not now
           </button>
         </div>
       </aside>`
    : '';

  const lastFinished = loadLastFinished();
  const lastFinishedValid =
    lastFinished &&
    CATALOG.some((c) => c.id === lastFinished.storyId && c.available);
  if (lastFinishedValid && !getLoadedStory(lastFinished.storyId)) {
    // What-if strip needs that story's scenes: load, then re-render.
    loadStory(lastFinished.storyId).then(() => {
      if (state.view === 'landing') render();
    }, () => {});
  }
  let landingWhatIfHtml = '';
  if (lastFinishedValid && getLoadedStory(lastFinished.storyId)) {
    const finishedStory = getStory(lastFinished.storyId);
    const finishedEntry = catalogEntry(lastFinished.storyId);
    const compactCards = selectWhatIfCards(finishedStory, lastFinished.path, {
      spice: lastFinished.spice === 'hot' ? 'hot' : 'warm',
      max: 2,
      overrides: Array.isArray(finishedEntry?.whatIf) ? finishedEntry.whatIf : undefined,
    });
    landingWhatIfHtml = renderWhatIfCompactHtml(compactCards, {
      escapeHtml,
      storyTitle: entryTitleFor(lastFinished.storyId),
    });
  }

  const pickerHtml = `
        <fieldset class="story-picker catalog-picker" data-testid="story-picker">
          <legend class="section-heading">Live stories <span class="req" aria-hidden="true">*</span></legend>
          <div class="story-grid catalog-covers" role="list">
            ${CATALOG.map((c) => {
              const selected = state.storyId === c.id;
              const disabled = !c.available;
              const artSrc = c.coverSrc || c.accentSrc;
              const art = artSrc
                ? `<img class="story-card-cover" src="${escapeHtml(artSrc)}" alt="" width="320" height="480" loading="lazy" />`
                : `<span class="story-card-placeholder story-card-placeholder--ember" aria-hidden="true" data-testid="card-cover-fallback"></span>`;
              return `
              <button
                type="button"
                class="story-card catalog-card${selected ? ' selected' : ''}${disabled ? ' disabled' : ''}"
                data-action="pick-story"
                data-story-id="${escapeHtml(c.id)}"
                data-testid="story-${escapeHtml(c.id)}"
                ${disabled ? 'disabled' : ''}
                ${selected ? 'aria-pressed="true"' : 'aria-pressed="false"'}
              >
                ${art}
                <span class="story-card-body">
                  <span class="story-card-title">${escapeHtml(c.title)}</span>
                  ${
                    selected
                      ? `<span class="story-card-blurb blurb-full" data-testid="blurb-full">${escapeHtml(c.blurb)}</span>
                  <span class="story-card-blurb blurb-short" data-testid="blurb-short">${escapeHtml(c.blurbShort || c.blurb)}</span>`
                      : ''
                  }
                  ${renderCatalogStarLine(state.reviewAggregates[c.id])}
                  <span class="story-card-cta">${selected ? 'Selected — start below' : 'Tap to start'}</span>
                </span>
              </button>`;
            }).join('')}
          </div>
        </fieldset>`;

  // Keep pre-story copy to the minimum: one line of what this is, then the picker.
  const forgeStripHtml = `
      <section class="forge-strip forge-strip--compact how-it-works" data-testid="forge-strip" aria-label="How it works">
        <h2 class="section-heading">How it works</h2>
        <p class="forge-strip-what">Interactive romance: you read by choosing.</p>
      </section>`;

  const siteHeaderHtml = `
      <header class="site-header" data-testid="site-header">
        <div class="site-header-brand">
          <img
            class="site-header-logo"
            src="${assetUrl('/brand/logo-heart-anvil.png')}"
            alt=""
            width="40"
            height="40"
            aria-hidden="true"
          />
          <div class="site-header-text">
            <p class="site-header-mark">Romance Forge</p>
            <p class="site-header-tag">Ink, ember, and the stories you choose</p>
          </div>
        </div>
        ${authHeaderHtml()}
      </header>`;

  return `
    <main class="page landing cover-landing" data-testid="landing">
      <div class="landing-room" aria-hidden="true"></div>
      ${siteHeaderHtml}
      ${renderLeadHeroHtml()}
      ${forgeStripHtml}
      ${landingSavePromptHtml}
      ${landingWhatIfHtml}
      <section class="live-catalog" aria-labelledby="story-heading" data-testid="start-reading">
        ${pickerHtml}
        <div class="start-dock" data-testid="start-dock">
          ${
            coverSrc
              ? `<img
            class="start-dock-cover"
            src="${escapeHtml(coverSrc)}"
            alt="${escapeHtml(entry.coverAlt || entry.title)}"
            width="1024"
            height="1536"
            data-testid="story-cover"
          />`
              : coverPlaceholderHtml(entry)
          }
          <div class="start-dock-body">
            <h1 id="story-heading" class="cover-title">${escapeHtml(entry.title)}</h1>
            <p class="cover-hook">${escapeHtml(entry.hook || '')}</p>
            <span class="story-badge live cover-badge">${escapeHtml(entry.badge || '')}</span>
            ${renderReadersSayStrip(state.readersSay)}
            <fieldset class="spice-meter cover-spice" data-testid="spice-meter">
              <legend class="visually-hidden">Spice level</legend>
              <div class="spice-options" role="radiogroup" aria-label="Spice level">
                <label class="spice-option${spice === 'warm' ? ' selected' : ''}">
                  <input
                    type="radio"
                    name="spice"
                    value="warm"
                    data-testid="spice-warm"
                    ${spice === 'warm' ? 'checked' : ''}
                    required
                  />
                  <span class="spice-label">Warm</span>
                  <span class="spice-desc">Yearning · soft-close emotional heat</span>
                </label>
                <label class="spice-option${spice === 'hot' ? ' selected' : ''}">
                  <input
                    type="radio"
                    name="spice"
                    value="hot"
                    data-testid="spice-hot"
                    ${spice === 'hot' ? 'checked' : ''}
                  />
                  <span class="spice-label">Hot</span>
                  <span class="spice-desc">Explicit body-POV smut</span>
                </label>
              </div>
            </fieldset>
            <form id="start-form" class="start-form cover-start" novalidate>
              <label for="player-name" class="visually-hidden">Your name</label>
              <input
                id="player-name"
                name="playerName"
                type="text"
                maxlength="40"
                placeholder="Your name (optional)"
                autocomplete="given-name"
                value="${escapeHtml(state.playerName || DEFAULT_PLAYER_NAME)}"
                data-testid="name-input"
              />
              <p class="form-error" data-testid="start-error" hidden></p>
              <button type="submit" class="btn primary cover-begin" data-testid="start-btn">
                Begin the story
              </button>
            </form>
            ${resumeHtml}
          </div>
        </div>
      </section>
      ${renderComingSoonRowHtml()}

      <footer class="site-footer quiet">
        <p>Romance Forge · woodcut romance, forged by choice</p>
        <p class="footer-contact">
          ${renderCsMailtoLink(entry.title, { className: 'cs-mailto footer-cs', testId: 'footer-cs-mailto', label: 'Contact us' })}
          <span class="footer-sep" aria-hidden="true">·</span>
          <a href="mailto:${CS_EMAIL}">${CS_EMAIL}</a>
        </p>
      </footer>

      <div class="sticky-begin" data-testid="sticky-begin" hidden>
        <button type="button" class="btn primary sticky-begin-btn" data-action="sticky-begin">
          Begin the story
        </button>
      </div>
      ${authModalHtml()}
    </main>
  `;
}

function renderReader() {
  const story = activeStory();
  const scene = getScene(story, state.sceneId);
  const spice = state.spice === 'hot' ? 'hot' : 'warm';
  const raw = getSceneText(scene, spice);
  const body = substituteName(raw, state.playerName);
  const ending = isEnding(scene);
  if (ending) maybeHydrateCloudReview(state.storyId || DEFAULT_STORY_ID);
  const choices = ending ? [] : getChoices(scene);
  // Reader: inline card after the choices (in flow) so it never covers prose or choices.
  const savePromptHtml = state.savePromptVisible
    ? `<aside class="save-prompt save-prompt--inline" data-testid="save-prompt" role="status">
         <p>Save your place — guest progress stays on this browser.</p>
         <div class="save-prompt-actions">
           <button type="button" class="btn secondary" data-action="open-auth-save" data-testid="save-across-devices">
             Save across devices
           </button>
           <button type="button" class="btn ghost" data-action="dismiss-save-prompt" data-testid="dismiss-save-prompt">
             Not now
           </button>
         </div>
       </aside>`
    : '';

  const replayHtml = state.previousSceneId
    ? `<button type="button" class="btn ghost" data-action="replay-last" data-testid="replay-last-btn">
         Replay last choice
       </button>`
    : '';

  const storyTitle = story.title || entryTitleFor(state.storyId);
  const guestDecision = getGuestReview(state.storyId || DEFAULT_STORY_ID);
  const showReview = shouldShowReviewPrompt({
    isEnding: ending,
    hasDecision: Boolean(guestDecision),
  });
  const reviewHtml = ending
    ? renderEndingReviewPanel({
        storyId: state.storyId || DEFAULT_STORY_ID,
        storyTitle,
        spice: spice,
        defaultDisplayName: defaultReviewDisplayName({
          isGuest: isGuest(state.auth),
          playerName: state.playerName,
        }),
        decision: showReview ? null : guestDecision,
      })
    : '';

  const whatIfOverrides = catalogEntry(state.storyId || DEFAULT_STORY_ID)?.whatIf;
  const whatIfCards = ending
    ? selectWhatIfCards(story, state.path, {
        spice,
        overrides: Array.isArray(whatIfOverrides) ? whatIfOverrides : undefined,
      })
    : [];
  const whatIfHtml = ending
    ? renderWhatIfMapHtml(whatIfCards, { escapeHtml })
    : "";

  const choicesHtml = ending
    ? `<div class="ending-block" data-testid="ending-block">
         <p class="ending-note" data-testid="ending-note">${escapeHtml(endingLineFor(state.storyId || DEFAULT_STORY_ID))}</p>
         ${reviewHtml}
         ${whatIfHtml}
         <button type="button" class="btn secondary" data-action="restart" data-testid="restart-btn">
           Restart
         </button>
         ${replayHtml}
       </div>`
    : `<p class="choice-prompt" data-testid="choice-prompt">What do you do?</p>
      <div class="choices" data-testid="choices" role="group" aria-label="Choices">
        ${choices
          .map(
            (c) => {
              const highlighted = state.whatIfHighlightId && state.whatIfHighlightId === c.id;
              const cls = highlighted ? "btn choice choice--what-if-highlight" : "btn choice";
              return `
          <button
            type="button"
            class="${cls}"
            data-action="choose"
            data-choice-id="${c.id}"
            data-testid="choice-${c.id}"
            ${highlighted ? "aria-description=\"Road not taken — suggested replay\"" : ""}
          >${escapeHtml(getChoiceText(c, spice))}</button>`;
            }
          )
          .join("")}
      </div>
      ${
        // Nothing to restart on the opening scene — keep it away from the first choice.
        state.sceneId === story.startSceneId
          ? ''
          : `<button type="button" class="btn ghost" data-action="restart" data-testid="restart-btn">
        Restart
      </button>`
      }`;

  const hasHotBody = Boolean(scene.textHot);
  const spiceSwapHtml = `
        <div class="spice-swap" data-testid="spice-swap" role="group" aria-label="Spice level">
          <button
            type="button"
            class="spice-swap-btn${spice === 'warm' ? ' is-active' : ''}"
            data-action="set-spice"
            data-spice="warm"
            data-testid="spice-swap-warm"
            aria-pressed="${spice === 'warm' ? 'true' : 'false'}"
          >Warm</button>
          <button
            type="button"
            class="spice-swap-btn${spice === 'hot' ? ' is-active' : ''}"
            data-action="set-spice"
            data-spice="hot"
            data-testid="spice-swap-hot"
            aria-pressed="${spice === 'hot' ? 'true' : 'false'}"
            ${hasHotBody ? '' : 'disabled aria-disabled="true" title="Hot prose unavailable for this scene"'}
          >Hot</button>
        </div>`;

  const artSrc = assetUrl(sceneArtSrc(state.storyId || DEFAULT_STORY_ID, scene));
  const artAlt = scene.title
    ? `Illustration: ${scene.title}`
    : 'Story illustration';
  // Stories without scene art (CATALOG sceneArt:false) render no frame at all.
  const artHtml = !hasSceneArt(state.storyId || DEFAULT_STORY_ID, scene.id) ? '' : `
        <figure class="scene-art" data-testid="scene-art" data-art-src="${escapeHtml(artSrc)}" hidden>
          <img
            class="scene-art-img"
            src="${escapeHtml(artSrc)}"
            alt="${escapeHtml(artAlt)}"
            width="1280"
            height="720"
            loading="eager"
            decoding="async"
            data-testid="scene-art-img"
          />
        </figure>`;

  return `
    <main class="page reader" data-testid="reader" data-spice="${spice}">
      <header class="reader-header">
        <div class="reader-brand">
          <img
            class="brand-logo tiny"
            src="${assetUrl('/brand/logo-heart-anvil.png')}"
            alt=""
            width="40"
            height="40"
            aria-hidden="true"
          />
          <div>
            <p class="brand-mark small">Romance Forge</p>
            <p class="story-title">${escapeHtml(story.title)}</p>
          </div>
        </div>
        ${scene.title ? `<h1 class="scene-title">${escapeHtml(scene.title)}</h1>` : ''}
        <div class="reader-meta">
          <p class="player-chip" data-testid="player-chip">
            Playing as ${escapeHtml(state.playerName)}
          </p>
          ${spiceSwapHtml}
          ${
            scene.layer
              ? `<p class="layer-progress" data-testid="layer-progress">Chapter ${scene.layer} of 10</p>`
              : ''
          }
          ${authHeaderHtml()}
        </div>
      </header>

      <article class="scene scene-enter" data-testid="scene" data-scene-id="${scene.id}">
        <div class="scene-body" data-testid="scene-body">
          ${artHtml}
          <div class="scene-text" data-testid="scene-text">${formatParagraphs(body)}</div>
        </div>
        ${choicesHtml}
      </article>
      ${
        ending
          ? ''
          : `<button type="button" class="choice-cue" data-action="scroll-to-choices" data-testid="choice-cue" hidden>
        Your choice is below <span class="choice-cue-arrow" aria-hidden="true">↓</span>
      </button>`
      }
      ${savePromptHtml}
      ${authModalHtml()}
    </main>
  `;
}


/**
 * Reveal scene art when the image loads; on missing art, fall back to the
 * active story brand cover (do not hide the figure).
 */
function bindSceneArt() {
  const figure = app.querySelector('[data-testid="scene-art"]');
  const img = app.querySelector('[data-testid="scene-art-img"]');
  if (!figure || !img) return;

  const coverSrc = coverSrcFor(catalogEntry(state.storyId || DEFAULT_STORY_ID));

  const reveal = () => {
    figure.hidden = false;
    figure.removeAttribute('hidden');
    figure.classList.add('loaded');
    figure.removeAttribute('data-art-missing');
  };

  const useCoverFallback = () => {
    if (img.dataset.artFallback === '1') {
      // Cover itself failed — still reveal the figure (never blank-hide).
      reveal();
      return;
    }
    if (!coverSrc) {
      // No scene art and no cover: drop the frame entirely (no empty box).
      figure.remove();
      return;
    }
    img.dataset.artFallback = '1';
    figure.setAttribute('data-art-fallback', 'cover');
    img.addEventListener('load', reveal, { once: true });
    img.addEventListener('error', useCoverFallback, { once: true });
    img.src = coverSrc;
  };

  const settle = () => {
    if (img.naturalWidth > 0) reveal();
    else useCoverFallback();
  };

  img.addEventListener('load', reveal, { once: true });
  img.addEventListener('error', useCoverFallback, { once: true });

  // Cached / already-decoded images: complete can be true before listeners attach.
  if (img.complete) {
    settle();
    return;
  }

  // decode() surfaces success even when load raced the listener attach.
  if (typeof img.decode === 'function') {
    img.decode().then(reveal).catch(() => {
      if (img.complete) settle();
    });
  }
}

function formatParagraphs(text) {
  return text
    .trim()
    .split(/\n\n+/)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br />')}</p>`)
    .join('');
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const MOMENTUM_MS = 240;
/** How long the armed "Tap again to restart" state lasts. */
const RESTART_CONFIRM_MS = 4000;

/** One-shot: after a what-if replay render, scroll/focus the highlighted choice. */
let _pendingWhatIfFocus = false;

function requestWhatIfHighlightFocus() {
  _pendingWhatIfFocus = true;
}

/**
 * After render, bring .choice--what-if-highlight into view (centered) and focus it.
 * Instant scroll only (no smooth) so prefers-reduced-motion is respected.
 * Falls back to scrollTo(0, 0) if the highlight is missing.
 */
function scheduleWhatIfHighlightFocus() {
  if (!_pendingWhatIfFocus) return;
  _pendingWhatIfFocus = false;
  const run = () => {
    const el = /** @type {HTMLElement | null} */ (
      app.querySelector('.choice--what-if-highlight')
    );
    if (!el) {
      window.scrollTo(0, 0);
      return;
    }
    try {
      el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'auto' });
    } catch {
      window.scrollTo(0, 0);
      return;
    }
    try {
      el.focus({ preventScroll: true });
    } catch {
      /* jsdom / inert */
    }
  };
  // Double rAF: wait for layout after momentum → reader swap.
  requestAnimationFrame(() => {
    requestAnimationFrame(run);
  });
}


/**
 * Brief “…” beat, then next scene — keeps spice/story flow moving with no dead air.
 * @param {Partial<typeof state>} partial
 */
function advanceWithMomentum(partial) {
  state = { ...state, ...partial, _transitioning: true };
  stopChoiceCue();
  app.innerHTML = `
    <main class="page reader momentum" data-testid="momentum" aria-live="polite">
      <p class="momentum-beat" data-testid="momentum-beat">…</p>
    </main>
  `;
  window.setTimeout(() => {
    state = { ...state, _transitioning: false };
    render();
  }, MOMENTUM_MS);
}

/** Last view/scene reported to analytics — fire page_view / scene_view on transitions only. */
let _trackedView = '';
let _trackedScene = '';

function trackViewTransition() {
  try {
    if (state.view === 'landing') {
      if (_trackedView !== 'landing') track('page_view', { meta: { view: 'landing' } });
      _trackedView = 'landing';
      _trackedScene = '';
      return;
    }
    _trackedView = 'reader';
    const key = `${state.storyId}|${state.sceneId}`;
    if (key === _trackedScene) return;
    _trackedScene = key;
    const scene = getScene(activeStory(), state.sceneId);
    const props = {
      storyId: state.storyId || DEFAULT_STORY_ID,
      spice: state.spice,
      layer: scene.layer,
      sceneId: state.sceneId,
    };
    track('scene_view', props);
    if (isEnding(scene)) {
      track('story_complete', props);
      try {
        saveLastFinished({
          storyId: state.storyId || DEFAULT_STORY_ID,
          path: Array.isArray(state.path) ? state.path : [],
          spice: state.spice === 'hot' ? 'hot' : 'warm',
        });
      } catch {
        /* sessionStorage must never affect rendering */
      }
    }
  } catch {
    /* analytics must never affect rendering */
  }
}

/** IntersectionObserver for the "Your choice is below" cue (one per rendered scene). */
let _choiceCueObserver = null;
/** Removes the cue's visualViewport listeners (one per rendered scene). */
let _choiceCueUnpin = null;
/** story|scene whose choices the reader has already reached (cue stays gone on re-render). */
let _choiceCueSeen = '';

function stopChoiceCue() {
  if (_choiceCueObserver) {
    _choiceCueObserver.disconnect();
    _choiceCueObserver = null;
  }
  if (_choiceCueUnpin) {
    _choiceCueUnpin();
    _choiceCueUnpin = null;
  }
}

/**
 * position:fixed follows the layout viewport. When the page is zoomed (pinch,
 * double-tap, iOS input zoom) the visible area is smaller, so a bottom-fixed
 * pill can sit below what the reader sees. Keep it on the visual viewport.
 * @param {HTMLElement} cue
 * @returns {() => void} cleanup
 */
function pinCueToVisualViewport(cue) {
  const vv = typeof window !== 'undefined' ? window.visualViewport : null;
  if (!vv || typeof vv.addEventListener !== 'function') return () => {};
  const place = () => {
    const layoutH = window.innerHeight || document.documentElement.clientHeight || 0;
    const layoutW = window.innerWidth || document.documentElement.clientWidth || 0;
    const lift = Math.max(0, layoutH - (vv.offsetTop + vv.height));
    const dx = vv.offsetLeft + vv.width / 2 - layoutW / 2;
    if (lift < 1 && Math.abs(dx) < 1) {
      cue.style.removeProperty('--cue-lift');
      cue.style.removeProperty('--cue-dx');
      return;
    }
    cue.style.setProperty('--cue-lift', `${Math.round(lift)}px`);
    cue.style.setProperty('--cue-dx', `${Math.round(dx)}px`);
  };
  place();
  vv.addEventListener('resize', place);
  vv.addEventListener('scroll', place);
  return () => {
    vv.removeEventListener('resize', place);
    vv.removeEventListener('scroll', place);
  };
}

/**
 * Show a subtle "Your choice is below ↓" pill while the scene's choices are
 * below the viewport (long scenes, e.g. scene 1). Hides for good once the
 * choices scroll into view; tapping scrolls to them. No-op without IO.
 */
function bindChoiceCue() {
  stopChoiceCue();
  const cue = /** @type {HTMLButtonElement | null} */ (app.querySelector('[data-testid="choice-cue"]'));
  const target = /** @type {HTMLElement | null} */ (app.querySelector('[data-testid="choice-prompt"]'));
  if (!cue || !target || typeof IntersectionObserver !== 'function') return;
  const key = `${state.storyId}|${state.sceneId}`;
  if (_choiceCueSeen === key) return;
  const done = () => {
    _choiceCueSeen = key;
    cue.hidden = true;
    if (_choiceCueObserver === io) _choiceCueObserver = null;
    io.disconnect();
    if (_choiceCueUnpin === unpin) _choiceCueUnpin = null;
    unpin();
  };
  const io = new IntersectionObserver((entries) => {
    const entry = entries[entries.length - 1];
    if (!entry) return;
    // In view, or already scrolled past (top above the viewport) → reader found them.
    if (entry.isIntersecting || entry.boundingClientRect.top < 0) {
      done();
      return;
    }
    cue.hidden = false;
  });
  const unpin = pinCueToVisualViewport(cue);
  _choiceCueUnpin = unpin;
  // Show on the very first frame when the choices start below the fold
  // (don't wait for the first IO callback); IO then keeps it in sync.
  const top = target.getBoundingClientRect().top;
  const viewH = window.innerHeight || document.documentElement.clientHeight || 0;
  if (viewH > 0 && top > viewH) cue.hidden = false;
  io.observe(target);
  _choiceCueObserver = io;
  cue.addEventListener('click', () => {
    let reduce = false;
    try {
      reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    } catch {
      /* ignore */
    }
    target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    done();
    /** @type {HTMLElement | null} */ (app.querySelector('[data-action="choose"]'))?.focus({
      preventScroll: true,
    });
  });
}

// —— Browser Back inside a story ——
// Each scene the reader reaches gets a history entry, so Back steps to the
// previous scene and, from scene 1, to the catalog — never off the site.
let _handlingPop = false;

function historyOk() {
  try {
    return typeof history !== 'undefined' && typeof history.pushState === 'function';
  } catch {
    return false;
  }
}

/** Record the reader's current scene as a history entry (no-op if it already is). */
function syncReaderHistory() {
  if (!historyOk() || _handlingPop || state.view !== 'reader' || state._transitioning) return;
  try {
    const cur = history.state;
    if (cur?.rf === 'scene' && cur.storyId === state.storyId && cur.sceneId === state.sceneId) return;
    const depth = cur?.rf === 'scene' ? (Number(cur.depth) || 1) + 1 : 1;
    if (cur?.rf !== 'scene' && cur?.rf !== 'landing') {
      // First entry into a story from an untagged landing entry: tag it so Back lands there.
      history.replaceState({ ...(cur && typeof cur === 'object' ? cur : {}), rf: 'landing' }, '');
    }
    history.pushState(
      {
        rf: 'scene',
        storyId: state.storyId,
        sceneId: state.sceneId,
        path: Array.isArray(state.path) ? [...state.path] : [],
        depth,
      },
      ''
    );
  } catch {
    /* history must never break reading */
  }
}

/**
 * Leave the reader via the app (Restart): rewind our scene entries. The
 * resulting popstate lands on the catalog entry while we already show the
 * catalog, so onPopState treats it as a no-op.
 */
function rewindReaderHistory() {
  if (!historyOk()) return;
  try {
    const cur = history.state;
    const depth = cur?.rf === 'scene' ? Number(cur.depth) || 0 : 0;
    if (depth > 0) history.go(-depth);
  } catch {
    /* ignore */
  }
}

function onPopState(e) {
  const st = e?.state;
  _handlingPop = true;
  try {
    const story = st?.rf === 'scene' ? STORIES[st.storyId] : null;
    const knownUnloaded = st?.rf === 'scene' && !story && isKnownStory(st.storyId);
    if (knownUnloaded || (story && story.scenes?.[st.sceneId])) {
      // Back/forward to a scene: no ads, no choice event (scene_view still fires).
      const path = Array.isArray(st.path) && st.path.length ? [...st.path] : [st.sceneId];
      if (_choiceCueObserver) {
        _choiceCueObserver.disconnect();
        _choiceCueObserver = null;
      }
      setState({
        view: 'reader',
        storyId: st.storyId,
        sceneId: st.sceneId,
        path,
        previousSceneId: '',
        whatIfHighlightId: '',
        playerName: state.playerName || DEFAULT_PLAYER_NAME,
        spice: state.spice === 'hot' ? 'hot' : 'warm',
        savePromptVisible: false,
        _transitioning: false,
      });
      persistGuestProgress({ sceneId: st.sceneId, path });
      return;
    }
    if (state.view === 'reader') {
      // Back from scene 1 (or an unknown entry) → catalog; progress kept for Continue.
      persistGuestProgress();
      setState({
        view: 'landing',
        previousSceneId: '',
        path: [],
        whatIfHighlightId: '',
        _transitioning: false,
      });
    }
  } finally {
    _handlingPop = false;
  }
}

let _renderedView = '';
/** Until this time (ms), landing re-renders re-run revealSpiceMeter(). */
let _revealUntil = 0;

/** Reader shell while a story's chunk downloads (first open of that story). */
function renderStoryLoading() {
  return `
    <main class="page reader momentum" data-testid="story-loading" aria-live="polite" aria-busy="true">
      <p class="momentum-beat" data-testid="momentum-beat">…</p>
    </main>
  `;
}

let _loadFailures = 0;

function render() {
  if (state.view === 'reader') {
    const id = state.storyId || DEFAULT_STORY_ID;
    const loaded = getLoadedStory(id);
    if (!loaded) {
      // _renderedView stays as-is so the real reader render still scrolls to top.
      app.innerHTML = renderStoryLoading();
      loadStory(id).then(
        () => {
          _loadFailures = 0;
          if (state.view === 'reader' && (state.storyId || DEFAULT_STORY_ID) === id) render();
        },
        () => {
          // Chunk failed (offline / deploy swap): back to the catalog with a note.
          _loadFailures += 1;
          if (state.view !== 'reader') return;
          setState({ view: 'landing' });
          const err = app.querySelector('[data-testid="start-error"]');
          if (err) {
            err.hidden = false;
            err.textContent = 'That story didn’t load — check your connection and tap Begin again.';
          }
        }
      );
      return;
    }
    if (!loaded.scenes[state.sceneId]) {
      state = { ...state, sceneId: loaded.startSceneId, path: [loaded.startSceneId] };
    }
  }
  // Landing re-renders (story / spice pick) replace the whole DOM, which resets
  // the .cover-overlay scroll container and drops focus. Preserve both.
  // Reader spice swaps re-render in place — keep window scroll + focus on the toggle.
  const stayOnLanding = state.view === 'landing' && _renderedView === 'landing';
  const stayOnReader = state.view === 'reader' && _renderedView === 'reader';
  const overlay = app.querySelector('.cover-overlay');
  const overlayTop = overlay ? overlay.scrollTop : 0;
  const winY = window.scrollY;
  const focusId = document.activeElement?.getAttribute?.('data-testid');
  app.innerHTML = state.view === 'landing' ? renderLanding() : renderReader();
  if (stayOnLanding) {
    const nextOverlay = app.querySelector('.cover-overlay');
    if (nextOverlay) nextOverlay.scrollTop = overlayTop;
    if (window.scrollY !== winY) window.scrollTo(0, winY);
    if (focusId) {
      /** @type {HTMLElement | null} */ (
        app.querySelector(`[data-testid="${focusId}"]`)
      )?.focus({ preventScroll: true });
    }
    // Async re-renders (readers-say, review stars, auth) resize content above
    // the meter after a story pick; keep it revealed until the reader scrolls.
    if (Date.now() < _revealUntil) revealSpiceMeter();
  } else if (stayOnReader) {
    if (window.scrollY !== winY) window.scrollTo(0, winY);
    if (focusId) {
      /** @type {HTMLElement | null} */ (
        app.querySelector(`[data-testid="${focusId}"]`)
      )?.focus({ preventScroll: true });
    }
  } else if (state.view === 'reader' && _renderedView === 'landing') {
    window.scrollTo(0, 0);
  }
  _renderedView = state.view;
  bindEvents();
  bindChoiceCue();
  syncReaderHistory();
  trackViewTransition();
  scheduleWhatIfHighlightFocus();
}

function revealSpiceMeter() {
  const meter = app.querySelector('[data-testid="spice-meter"]');
  const begin = app.querySelector('[data-testid="start-btn"]') || meter;
  if (!meter || !begin) return;
  // Reserve the fixed sticky Begin bar (mobile only; display:none on desktop).
  const bar = /** @type {HTMLElement | null} */ (app.querySelector('.sticky-begin'));
  let stickyH = 0;
  if (bar) {
    const wasHidden = bar.hidden;
    bar.hidden = false;
    stickyH = bar.getBoundingClientRect().height;
    bar.hidden = wasHidden;
  }
  const viewBottom = window.innerHeight - stickyH;
  // Shift so [meter top, Begin bottom] fits in [top, bottom]; meter top wins.
  const delta = (top, bottom) => {
    const m = meter.getBoundingClientRect();
    const b = begin.getBoundingClientRect();
    if (m.top < top) return m.top - top;
    if (b.bottom > bottom) return Math.min(b.bottom - bottom, m.top - top);
    return 0;
  };
  const overlay = meter.closest('.cover-overlay');
  if (overlay) {
    const o = overlay.getBoundingClientRect();
    overlay.scrollTop += delta(Math.max(o.top, 0), Math.min(o.bottom, viewBottom));
  }
  const dy = delta(0, viewBottom);
  if (dy) window.scrollBy(0, dy);
}

function bindEvents() {
  app.querySelectorAll('[data-action="pick-story"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.hasAttribute('disabled')) return;
      const id = btn.getAttribute('data-story-id');
      if (!id) return;
      track('story_click', { storyId: id, meta: { via: 'card' } });
      prefetchStory(id);
      setState({ storyId: id });
      _revealUntil = Date.now() + 4000;
      revealSpiceMeter();
      refreshReadersSay(id);
    });
  });

  app.querySelectorAll('input[name="spice"]').forEach((input) => {
    input.addEventListener('change', () => {
      const val = /** @type {HTMLInputElement} */ (input).value;
      if (val === 'warm' || val === 'hot') {
        setState({ spice: val });
      }
    });
  });

  app.querySelectorAll('[data-action="set-spice"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.hasAttribute('disabled') || state._transitioning) return;
      const val = btn.getAttribute('data-spice');
      if (val !== 'warm' && val !== 'hot') return;
      if (val === state.spice) return;
      // Same-night spice flip: update shared spice state only — no path/scene
      // advance, so ads cadence and scene analytics stay untouched.
      setState({ spice: val });
    });
  });

  const stickyBar = app.querySelector('[data-testid="sticky-begin"]');
  const stickyBegin = app.querySelector('[data-action="sticky-begin"]');
  if (stickyBegin && stickyBar) {
    stickyBegin.addEventListener('click', () => {
      const form = document.getElementById('start-form');
      const input = /** @type {HTMLInputElement | null} */ (
        document.getElementById('player-name')
      );
      const spiceRadio = /** @type {HTMLInputElement | null} */ (
        app.querySelector('input[name="spice"]:checked')
      );
      const spice = spiceRadio?.value || state.spice;
      const storyOk =
        state.storyId &&
        CATALOG.some((c) => c.id === state.storyId && c.available);
      const ready = storyOk && (spice === 'warm' || spice === 'hot');

      // Always run the form's submit handler: when something is missing it
      // shows the inline error (e.g. "Choose Warm or Hot") instead of a silent scroll.
      if (form) {
        if (typeof form.requestSubmit === 'function') form.requestSubmit();
        else form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
      }
      if (ready) return;

      const meter = app.querySelector('[data-testid="spice-meter"]');
      const needsSpice = storyOk && spice !== 'warm' && spice !== 'hot';
      ((needsSpice && meter) || form)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (!needsSpice && !storyOk) input?.focus({ preventScroll: true });
    });

    // Show sticky Begin only once the on-cover CTA scrolls away — avoid fighting it.
    const coverCta = app.querySelector('[data-testid="start-btn"]');
    if (coverCta && typeof IntersectionObserver === 'function') {
      const io = new IntersectionObserver(
        ([entry]) => {
          const show = !entry.isIntersecting;
          stickyBar.hidden = !show;
          stickyBar.toggleAttribute('hidden', !show);
        },
        { threshold: 0.15, rootMargin: '0px 0px -8% 0px' }
      );
      io.observe(coverCta);
    } else {
      stickyBar.hidden = true;
    }
  }

  // Landing re-renders (story / spice pick, async review + auth refreshes) replace
  // the whole form. Keep the typed name in state so it survives them.
  const nameField = /** @type {HTMLInputElement | null} */ (
    app.querySelector('[data-testid="name-input"]')
  );
  if (nameField) {
    nameField.addEventListener('input', () => {
      state = { ...state, playerName: nameField.value };
    });
  }

  const form = document.getElementById('start-form');
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const err = app.querySelector('[data-testid="start-error"]');
      const input = /** @type {HTMLInputElement} */ (
        document.getElementById('player-name')
      );
      const name = resolvePlayerName(input?.value);
      const spiceRadio = /** @type {HTMLInputElement | null} */ (
        app.querySelector('input[name="spice"]:checked')
      );
      const spice = spiceRadio?.value || state.spice;
      const storyOk =
        state.storyId &&
        CATALOG.some((c) => c.id === state.storyId && c.available);
      if (state.storyId) track('story_click', { storyId: state.storyId, meta: { via: 'start' } });

      if (!storyOk) {
        if (err) {
          err.hidden = false;
          err.textContent = 'Pick a story to continue.';
        }
        return;
      }
      if (spice !== 'warm' && spice !== 'hot') {
        if (err) {
          err.hidden = false;
          err.textContent = 'Choose Warm or Hot before you start.';
        }
        return;
      }
      if (err) {
        err.hidden = true;
        err.textContent = '';
      }
      const whatIfPending = state._pendingWhatIfReplay;
      const pending = state._pendingResume ? loadGuestSave(state.storyId || DEFAULT_STORY_ID) : null;
      const current = activeStory();
      const usingWhatIf =
        Boolean(whatIfPending?.sceneId && whatIfPending.path?.length);
      const startId = usingWhatIf
        ? whatIfPending.sceneId
        : pending?.sceneId && pending.path?.length
          ? pending.sceneId
          : current?.startSceneId || START_SCENE_ID;
      const startPath = usingWhatIf
        ? [...whatIfPending.path]
        : pending?.path?.length
          ? [...pending.path]
          : [current?.startSceneId || START_SCENE_ID];
      const highlightId = usingWhatIf ? whatIfPending.highlightId || '' : '';
      const storyIdForAds = state.storyId || DEFAULT_STORY_ID;
      // Fresh start (not resume / not what-if replay): reset mid/end ad budget.
      if (!usingWhatIf && !(pending?.sceneId && pending.path?.length)) {
        resetStoryAdsShown(storyIdForAds);
      }
      track('story_start', {
        storyId: storyIdForAds,
        spice,
        playerName: chosenNameForAnalytics(name),
        meta: {
          resume: Boolean(pending?.sceneId && pending.path?.length),
          whatIfReplay: usingWhatIf,
        },
      });
      if (usingWhatIf) requestWhatIfHighlightFocus();
      setState({
        view: 'reader',
        playerName: name,
        spice,
        sceneId: startId,
        previousSceneId: '',
        path: startPath,
        whatIfHighlightId: highlightId,
        _pendingResume: false,
        _pendingWhatIfReplay: null,
        savePromptVisible: false,
      });
    });
  }

  app.querySelectorAll('[data-action="choose"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const choiceId = btn.getAttribute('data-choice-id');
      if (!choiceId || state._transitioning) return;
      const storyNow = activeStory();
      const scene = getScene(storyNow, state.sceneId);
      const nextId = resolveChoice(scene, choiceId);
      const fromId = state.sceneId;
      const nextPath = appendPath(state.path.length ? state.path : [fromId], nextId);
      maybeOfferSavePrompt('choice');
      persistGuestProgress({ sceneId: nextId, path: nextPath });

      const nextScene = getScene(storyNow, nextId);
      track('choice', {
        storyId: state.storyId || DEFAULT_STORY_ID,
        spice: state.spice,
        layer: scene.layer,
        sceneId: fromId,
        meta: { choice: choiceId, to: nextId },
      });
      const adsCfg = getAdsConfig();
      const storyIdForAds = state.storyId || DEFAULT_STORY_ID;
      const adsShownThisStory = getStoryAdsShown(storyIdForAds);
      const gate = {
        adsEnabled: adsCfg.enabled,
        fromSceneId: fromId,
        toSceneId: nextId,
        pathLength: nextPath.length,
        isEnding: isEndingDestination(nextScene, nextId),
        isAuthFlow: Boolean(state.authModalOpen),
        isStartScene: nextId === storyNow.startSceneId,
        isReplay: false,
        reason: 'between-scene',
        adsShownThisStory,
      };

      const advance = () => {
        bumpAdsStat('sceneAdvance');
        advanceWithMomentum({
          sceneId: nextId,
          previousSceneId: fromId,
          path: nextPath,
          whatIfHighlightId: '',
        });
      };

      if (shouldShowInterstitial(gate)) {
        state = { ...state, _transitioning: true };
        bumpStoryAdsShown(storyIdForAds);
        track('ad_shown', { storyId: storyIdForAds, meta: { reason: 'between-scene' } });
        showInterstitial({ config: adsCfg, reason: 'between-scene' })
          .then(() => {
            state = { ...state, _transitioning: false };
            advance();
          })
          .catch(() => {
            state = { ...state, _transitioning: false };
            advance();
          });
        return;
      }

      advance();
    });
  });

  app.querySelectorAll('[data-action="replay-last"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!state.previousSceneId || state._transitioning) return;
      const replayId = state.previousSceneId;
      const trimmed = trimPathToScene(state.path, replayId);
      persistGuestProgress({ sceneId: replayId, path: trimmed });
      // Replay-last skips interstitial ads (no shouldShowInterstitial call).
      advanceWithMomentum({
        sceneId: replayId,
        previousSceneId: '',
        path: trimmed,
        whatIfHighlightId: '',
      });
    });
  });

  // What-if Replay from here: jump to fork, keep name/spice, highlight alternate.
  // Intentionally skips interstitial ads (same as replay-last) so cards are not covered.
  app.querySelectorAll('[data-action="what-if-replay"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state._transitioning) return;
      const forkId = btn.getAttribute('data-fork-scene-id');
      const highlightId = btn.getAttribute('data-highlight-choice-id') || '';
      if (!forkId) return;
      const trimmed = pathForReplayFrom(state.path, forkId);
      persistGuestProgress({ sceneId: forkId, path: trimmed });
      requestWhatIfHighlightFocus();
      advanceWithMomentum({
        sceneId: forkId,
        previousSceneId: '',
        path: trimmed,
        whatIfHighlightId: highlightId,
      });
    });
  });

  app.querySelectorAll('[data-action="dismiss-what-if-compact"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      clearLastFinished();
      render();
    });
  });

  // Landing compact Replay from here — reuse name/spice flow; skip interstitial ads.
  app.querySelectorAll('[data-action="what-if-replay-landing"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state._transitioning) return;
      const finished = loadLastFinished();
      if (!finished?.storyId || !finished.path?.length) return;
      const forkId = btn.getAttribute('data-fork-scene-id');
      const highlightId = btn.getAttribute('data-highlight-choice-id') || '';
      if (!forkId) return;
      const trimmed = pathForReplayFrom(finished.path, forkId);
      const spice =
        finished.spice === 'hot' || finished.spice === 'warm'
          ? finished.spice
          : state.spice === 'hot' ? 'hot' : 'warm';
      const nameInput = /** @type {HTMLInputElement | null} */ (
        app.querySelector('[data-testid="name-input"]')
      );
      const typedName = resolvePlayerName(nameInput?.value || state.playerName);
      const err = app.querySelector('[data-testid="start-error"]');

      // Persist fork under selected story for save integrity.
      state = { ...state, storyId: finished.storyId, spice };
      persistGuestProgress({ sceneId: forkId, path: trimmed });


      track('story_start', {
        storyId: finished.storyId,
        spice,
        playerName: chosenNameForAnalytics(typedName),
        meta: { whatIfReplay: true, from: 'landing-compact' },
      });
      requestWhatIfHighlightFocus();
      setState({
        view: 'reader',
        playerName: typedName,
        spice,
        storyId: finished.storyId,
        sceneId: forkId,
        previousSceneId: '',
        path: trimmed,
        whatIfHighlightId: highlightId,
        _pendingResume: false,
        _pendingWhatIfReplay: null,
        savePromptVisible: false,
      });
    });
  });

  app.querySelectorAll('[data-action="restart"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      // Two-tap confirm (no window.confirm: blocked in some in-app browsers).
      if (btn.getAttribute('data-armed') !== '1') {
        btn.setAttribute('data-armed', '1');
        btn.classList.add('is-armed');
        btn.textContent = 'Tap again to restart';
        btn.setAttribute('aria-live', 'polite');
        window.setTimeout(() => {
          if (!btn.isConnected) return;
          btn.removeAttribute('data-armed');
          btn.classList.remove('is-armed');
          btn.textContent = 'Restart';
        }, RESTART_CONFIRM_MS);
        return;
      }
      maybeOfferSavePrompt('exit');
      persistGuestProgress();
      const showPrompt = state.savePromptVisible;
      const goLanding = () => {
        rewindReaderHistory();
        setState({
          view: 'landing',
          playerName: '',
          sceneId: START_SCENE_ID,
          previousSceneId: '',
          path: [],
          whatIfHighlightId: '',
          savePromptVisible: showPrompt,
          // keep spice + storyId so restart is frictionless
        });
      };

      // End-slot interstitial: soft post-play before return to landing.
      const adsCfg = getAdsConfig();
      const storyIdForAds = state.storyId || DEFAULT_STORY_ID;
      const postGate = {
        adsEnabled: adsCfg.enabled,
        reason: 'post-play',
        adsShownThisStory: getStoryAdsShown(storyIdForAds),
        isAuthFlow: Boolean(state.authModalOpen),
        isReplay: false,
      };
      if (shouldShowInterstitial(postGate)) {
        state = { ...state, _transitioning: true };
        bumpStoryAdsShown(storyIdForAds);
        track('ad_shown', { storyId: storyIdForAds, meta: { reason: 'post-play' } });
        showInterstitial({ config: adsCfg, reason: 'post-play' })
          .then(() => {
            state = { ...state, _transitioning: false };
            goLanding();
          })
          .catch(() => {
            state = { ...state, _transitioning: false };
            goLanding();
          });
        return;
      }

      goLanding();
    });
  });

  app.querySelectorAll('[data-action="dismiss-save-prompt"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      markSavePromptDismissed();
      setState({ savePromptVisible: false });
    });
  });

  app.querySelectorAll('[data-action="review-star"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const n = Number(btn.getAttribute('data-stars'));
      if (!Number.isInteger(n) || n < 1 || n > 5) return;
      state = { ...state, reviewDraftStars: n };
      const hidden = /** @type {HTMLInputElement | null} */ (
        app.querySelector('[data-testid="review-stars-value"]')
      );
      if (hidden) hidden.value = String(n);
      app.querySelectorAll('[data-action="review-star"]').forEach((el) => {
        const sn = Number(el.getAttribute('data-stars'));
        el.classList.toggle('selected', sn <= n);
        el.setAttribute('aria-pressed', sn === n ? 'true' : 'false');
      });
      const err = app.querySelector('[data-testid="review-error"]');
      if (err) {
        err.hidden = true;
        err.textContent = '';
      }
    });
  });

  app.querySelectorAll('[data-action="review-skip"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const storyId = state.storyId || DEFAULT_STORY_ID;
      dismissGuestReview(storyId);
      setState({ reviewDraftStars: 0 });
    });
  });

  app.querySelectorAll('[data-action="review-submit"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      submitEndingReview();
    });
  });

  app.querySelectorAll('[data-action="start-fresh"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const storyId = state.storyId || DEFAULT_STORY_ID;
      clearGuestSave(storyId);
      resetStoryAdsShown(storyId);
      setState({ _pendingResume: false });
    });
  });

  app.querySelectorAll('[data-action="resume"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const saved = loadGuestSave(state.storyId || DEFAULT_STORY_ID);
      if (!saved?.sceneId) return;
      const form = document.getElementById('start-form');
      const input = /** @type {HTMLInputElement | null} */ (
        document.getElementById('player-name')
      );
      const spiceRadio = /** @type {HTMLInputElement | null} */ (
        app.querySelector('input[name="spice"]:checked')
      );
      const spice = spiceRadio?.value || state.spice;
      const name = resolvePlayerName(input?.value);
      const storyOk =
        state.storyId &&
        CATALOG.some((c) => c.id === state.storyId && c.available);

      if (storyOk && (spice === 'warm' || spice === 'hot')) {
        track('story_start', {
          storyId: state.storyId,
          spice,
          playerName: chosenNameForAnalytics(name),
          meta: { resume: true },
        });
        setState({
          view: 'reader',
          playerName: name,
          spice,
          sceneId: saved.sceneId,
          previousSceneId: '',
          path: [...saved.path],
          _pendingResume: false,
          savePromptVisible: false,
        });
        return;
      }

      // Soft handoff: mark resume, keep Begin the story as the primary CTA.
      state = { ...state, _pendingResume: true };
      form?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      input?.focus({ preventScroll: true });
      const err = app.querySelector('[data-testid="start-error"]');
      if (err) {
        err.hidden = false;
        err.textContent = 'Choose Warm or Hot, then Begin to continue.';
      }
    });
  });

  app.querySelectorAll('[data-action="open-auth"], [data-action="open-auth-save"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const fromSave = btn.getAttribute('data-action') === 'open-auth-save';
      openAuthModal(fromSave ? 'signup' : 'signin');
    });
  });

  app.querySelectorAll('[data-action="close-auth"]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      closeAuthModal();
    });
  });

  app.querySelectorAll('[data-action="auth-backdrop"]').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (e.target === el) closeAuthModal();
    });
  });

  app.querySelectorAll('[data-action="auth-tab"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.getAttribute('data-tab') === 'signup' ? 'signup' : 'signin';
      setState({ authModalTab: tab, authStatusMessage: '' });
    });
  });

  const authForm = app.querySelector('[data-testid="auth-form"]');
  if (authForm) {
    authForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (isAuthMockEnabled()) {
        runMockAccountHandoff();
        return;
      }
      if (!cloudConfigured) {
        setState({
          authModalOpen: true,
          authStatusMessage: CLOUD_AUTH_NOT_CONFIGURED,
        });
        return;
      }
      const fd = new FormData(authForm);
      const email = String(fd.get('email') || '').trim();
      const password = String(fd.get('password') || '');
      if (!email || !password) {
        setState({
          authModalOpen: true,
          authStatusMessage: 'Enter email and password.',
        });
        return;
      }
      const isSignup = state.authModalTab === 'signup';
      setState({ authStatusMessage: isSignup ? 'Creating account…' : 'Signing in…' });
      (async () => {
        const result = isSignup
          ? await signUpWithPassword(email, password)
          : await signInWithPassword(email, password);
        if (result.error) {
          setState({ authModalOpen: true, authStatusMessage: result.error });
          return;
        }
        if (isSignup) track('signup', { meta: { needsConfirm: Boolean(result.needsConfirm) } });
        if (result.needsConfirm) {
          setState({
            authModalOpen: true,
            authStatusMessage:
              'Check your email to confirm, then sign in. Guest progress stays on this browser.',
          });
          return;
        }
        if (isGuest(result.session)) {
          setState({
            authModalOpen: true,
            authStatusMessage: 'Signed up — please sign in.',
          });
          return;
        }
        await applyAuthenticatedSession(result.session);
      })().catch((err) => {
        setState({
          authModalOpen: true,
          authStatusMessage: err?.message || 'Sign-in didn’t work. Please try again.',
        });
      });
    });
  }

  app.querySelectorAll('[data-action="auth-mock-handoff"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!isMockAuthAllowed()) return; // dev-only; button is not rendered in production
      setAuthMockEnabled(true);
      runMockAccountHandoff();
    });
  });

  app.querySelectorAll('[data-action="sign-out"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      (async () => {
        if (cloudConfigured) {
          try {
            await signOutCloud();
          } catch {
            /* ignore */
          }
        }
        const guest = createGuestSession();
        persistAuthSession(guest);
        setState({ auth: guest, authStatusMessage: '', cloudResume: null });
      })();
    });
  });

  bindSceneArt();
}

// Boot
['wheel', 'pointerdown', 'keydown'].forEach((type) =>
  window.addEventListener(type, () => { _revealUntil = 0; }, { passive: true })
);
bindOutboundTracking();
render();
// Warm the selected story's chunk so Begin is usually instant.
loadStory(state.storyId || DEFAULT_STORY_ID).then(() => {
  // Resume label / what-if strip use the story's scenes once it has loaded.
  if (state.view === 'landing') render();
}, () => {});

if (cloudConfigured) {
  fetchAuthSession().then(async (session) => {
    if (!isGuest(session)) {
      persistAuthSession(session);
      setState({ auth: session });
      await refreshCloudResume(state.storyId || DEFAULT_STORY_ID);
    } else if (!isGuest(state.auth) && state.auth.userId === MOCK_USER_ID) {
      /* keep local mock session */
    } else if (!isGuest(state.auth)) {
      // Stale persisted non-mock session without live supabase session → guest
      const guest = createGuestSession();
      persistAuthSession(guest);
      setState({ auth: guest, cloudResume: null });
    }
  });
  onAuthSessionChange(async (session) => {
    if (isGuest(session)) {
      if (!isAuthMockEnabled()) {
        persistAuthSession(session);
        setState({ auth: session, cloudResume: null });
      }
      return;
    }
    if (state.auth?.userId === session.userId) {
      await refreshCloudResume(state.storyId || DEFAULT_STORY_ID);
      return;
    }
    await applyAuthenticatedSession(session);
  });
}

// Phase 4: load public review aggregates (fail soft if schema missing).
refreshReviewAggregates();
refreshReadersSay(state.storyId || DEFAULT_STORY_ID);

// Prefetch AdSense on boot when enabled (site verification + first interstitial).
const bootAds = getAdsConfig();
if (bootAds.enabled && bootAds.clientId) {
  ensureAdSenseScript(bootAds.clientId);
}

window.addEventListener('pagehide', handleGuestPageHide);
window.addEventListener('popstate', onPopState);
try {
  // Boot is always the catalog: tag this entry so Back from scene 1 lands here.
  if (historyOk()) history.replaceState({ rf: 'landing' }, '');
} catch {
  /* ignore */
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') handleGuestPageHide();
});

// Expose for tests
export {
  state,
  setState,
  render,
  requestWhatIfHighlightFocus,
  scheduleWhatIfHighlightFocus,
  DEFAULT_STORY_ID,
  getStory,
  STORIES,
  CATALOG,
  COMING_SOON,
  hasSceneArt,
  DEFAULT_ENDING_LINE,
  endingLineFor,
  activeStory,
  localSaveStore,
  cloudSaveStore,
  cloudReviewStore,
  cloudConfigured,
  refreshReviewAggregates,
  submitEndingReview,
  persistGuestProgress,
  loadGuestSave,
  clearGuestSave,
  handleGuestPageHide,
  openAuthModal,
  closeAuthModal,
  runMockAccountHandoff,
  refreshCloudResume,
  applyAuthenticatedSession,
};
export { resumeSceneLabel, humanizeSceneId } from './save/resumeLabel.js';
export { getAdsConfig, areAdsEnabled } from './ads/config.js';
export { shouldShowInterstitial, isEndingDestination } from './ads/shouldShow.js';
export { getAdsStats } from './ads/stats.js';
export {
  shouldShowReviewPrompt,
  csMailtoHref,
  formatCatalogStars,
  CS_EMAIL,
} from './reviews/ui.js';
export {
  getGuestReview,
  setGuestReview,
  dismissGuestReview,
  hasGuestReviewDecision,
  REVIEW_BODY_MAX,
} from './reviews/localStore.js';
export { aggregateFromStars, createReviewRecord } from './reviews/supabaseStore.js';
