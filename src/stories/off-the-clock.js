/**
 * Off the Clock — scene loader
 * Female protagonist (she/her). Romance: Hollis Tillett (male LI). Outer Banks hurricane slow burn.
 *
 * STAGED: scenes land in per-layer batches and are not registered in
 * ./index.js (the reader catalog) until the full 97-scene tree is in and the
 * editor has signed off. Until then, buildStoryScenes() exposes the last
 * loaded layer as temporary endings, and the story-quality guardrail checks
 * every scene that exists (see STAGED_MIN_SCENES in tests/story-quality.test.js).
 */
import { buildStoryScenes, compareScenes } from "./build.js";

const sceneModules = import.meta.glob(
  "../../artifacts/stories/off-the-clock/scenes/scene*.js",
  { eager: true }
);

/** Ordered scene modules discovered via glob (layer, then id). */
export const SCENE_MODULES = Object.values(sceneModules)
  .map((mod) => /** @type {import("../engine.js").Scene} */ (mod.default))
  .filter(Boolean)
  .sort(compareScenes);

/** @type {import("../engine.js").Story} */
export const story = {
  id: "off-the-clock",
  title: "Off the Clock",
  author: "Romance Forge",
  startSceneId: "scene1",
  scenes: buildStoryScenes(SCENE_MODULES, "off-the-clock"),
};

export const SCENE_IDS = SCENE_MODULES.map((s) => s.id);
