/**
 * Tin Star, Cold Night — scene loader
 * Female protagonist (she/her). Romance: Gideon Pruett (male LI). Montana Territory Western, 1887.
 */
import { buildStoryScenes, compareScenes } from "./build.js";

const sceneModules = import.meta.glob(
  "../../artifacts/stories/tin-star-cold-night/scenes/scene*.js",
  { eager: true }
);

/** Ordered scene modules discovered via glob (layer, then id). */
export const SCENE_MODULES = Object.values(sceneModules)
  .map((mod) => /** @type {import("../engine.js").Scene} */ (mod.default))
  .filter(Boolean)
  .sort(compareScenes);

/** @type {import("../engine.js").Story} */
export const story = {
  id: "tin-star-cold-night",
  title: "Tin Star, Cold Night",
  author: "Romance Forge",
  startSceneId: "scene1",
  scenes: buildStoryScenes(SCENE_MODULES, "tin-star-cold-night"),
};

export const SCENE_IDS = SCENE_MODULES.map((s) => s.id);
