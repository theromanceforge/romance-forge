/**
 * Null Corridor — scene loader
 * Female protagonist (she/her). Romance: Torren Kael (male LI). Deep-space survey thriller.
 */
import { buildStoryScenes, compareScenes } from "./build.js";

const sceneModules = import.meta.glob(
  "../../artifacts/stories/null-corridor/scenes/scene*.js",
  { eager: true }
);

/** Ordered scene modules discovered via glob (layer, then id). */
export const SCENE_MODULES = Object.values(sceneModules)
  .map((mod) => /** @type {import("../engine.js").Scene} */ (mod.default))
  .filter(Boolean)
  .sort(compareScenes);

/** @type {import("../engine.js").Story} */
export const story = {
  id: "null-corridor",
  title: "Null Corridor",
  author: "Romance Forge",
  startSceneId: "scene1",
  scenes: buildStoryScenes(SCENE_MODULES, "null-corridor"),
};

export const SCENE_IDS = SCENE_MODULES.map((s) => s.id);
