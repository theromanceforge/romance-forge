/**
 * Called Home — scene loader
 * Female protagonist (she/her). Romance: Reid Garrity (male lead). Baseball road trip, first person past.
 *
 * STAGED: scenes land in per-layer batches and are not registered in
 * ./index.js (the reader catalog) until the full 97-scene tree is in and the
 * editor has signed off. Until then, buildStoryScenes() exposes the last
 * loaded layer as temporary endings, and the story-quality guardrail checks
 * every scene that exists (see STAGED_MIN_SCENES in tests/story-quality.test.js).
 */
import { buildStoryScenes, compareScenes } from "./build.js";

const sceneModules = import.meta.glob(
  "../../artifacts/stories/called-home/scenes/scene*.js",
  { eager: true }
);

/** Ordered scene modules discovered via glob (layer, then id). */
export const SCENE_MODULES = Object.values(sceneModules)
  .map((mod) => /** @type {import("../engine.js").Scene} */ (mod.default))
  .filter(Boolean)
  .sort(compareScenes);

/** @type {import("../engine.js").Story} */
export const story = {
  id: "called-home",
  title: "Called Home",
  author: "Romance Forge",
  startSceneId: "scene1",
  scenes: buildStoryScenes(SCENE_MODULES, "called-home"),
};

export const SCENE_IDS = SCENE_MODULES.map((s) => s.id);
