#!/usr/bin/env node
/**
 * Minor-proximity report: `node scripts/minor-proximity-report.mjs [repoRoot] [--verbose]`
 * Prints hit counts per story (Warm/Hot, explicit/heat rule) for every story dir
 * under <repoRoot>/artifacts/stories. Read-only.
 * Heat and evidence rules check ±1 paragraph in both Warm and Hot; markers include
 * 'sixteen' (both stories) and WSK 'bones' (not anatomy: 'bones of her hand', 'procedural bones'), remains-context 'bone' ('on bone', 'unidentified bone', 'name bone'…; not 'hip bone', 'the bone', 'Bone-honest'), 'flyer'/'flyers'.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadStoryScenes } from "./lib/story-quality.mjs";
import { minorProximityHits } from "./lib/minor-proximity.mjs";

const args = process.argv.slice(2);
const verbose = args.includes("--verbose");
const root = path.resolve(args.find((a) => !a.startsWith("--")) || path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
const dir = path.join(root, "artifacts/stories");
for (const id of fs.readdirSync(dir).filter((d) => fs.existsSync(path.join(dir, d, "scenes"))).sort()) {
  const scenes = await loadStoryScenes(root, id);
  const hits = scenes.flatMap((s) => ["text", "textHot"].flatMap((f) => minorProximityHits(id, s.id, f, s[f])));
  const c = (f, r) => hits.filter((h) => h.field === f && h.rule === r).length;
  console.log(`${id}: ${scenes.length} scenes, ${hits.length} hits (Warm explicit ${c("text", "explicit")}, Warm heat ${c("text", "heat")}, Hot explicit ${c("textHot", "explicit")}, Hot heat ${c("textHot", "heat")}, Warm family ${c("text", "family")}, Hot family ${c("textHot", "family")}, Hot evidence ${c("textHot", "evidence")}, Warm evidence ${c("text", "evidence")})`);
  if (verbose) for (const h of hits) console.log(`  ${h.sceneId}.${h.field} #${h.paragraphIndex} [${h.rule}] marker="${h.marker}" term="${h.term}" @#${h.at}: ${h.paragraph.slice(0, 140)}`);
}
