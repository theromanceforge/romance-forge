/**
 * Minor-proximity rules (hard rule: no minor, and no minor's objects, in or
 * near any sexual or sensual moment — including flashbacks and memories).
 *
 * Used by tests/story-quality.test.js (CI hard check + self-tests) and
 * scripts/minor-proximity-report.mjs (hit counts over any stories dir).
 *
 * Two vocabularies:
 *   EXPLICIT_TERMS — genitals, sex acts, undressing. Rule: a minor-marker
 *                    paragraph fails if it or a neighbour (±1) is explicit.
 *                    Applies to Warm (`text`) and Hot (`textHot`).
 *   HEAT_TERMS     — sensual / attraction language that is not explicit
 *                    (mouth, kiss, his body, heat running low, pulse, skin too
 *                    awake, wanting him, leaning toward him, touch, thigh,
 *                    breath on her, desire, ache…). Rule: in Hot and Warm a
 *                    minor-marker paragraph fails if it or a neighbour (±1)
 *                    has heat; in Warm a bare name
 *                    ("Renny") is not enough there (Warm is non-explicit and
 *                    names Renny constantly as the case) — ages, memories,
 *                    childhood cues and her objects are.
 *
 * Minor markers = per-story names / references / objects / childhood cues
 * (MINOR_NAMES, MINOR_REFS, MINOR_MARKERS) + generic under-18 ages
 * (MINOR_AGE), kid words (MINOR_KIDS) and childhood cues (CHILDHOOD).
 */
import { splitParagraphs } from "./story-quality.mjs";

/** Per-story minor characters (names) — canonical ages noted for reviewers. */
export const MINOR_NAMES = {
  // Clara Shaw is 21 now (canon) and was 6 at the winter accident. Adult Clara by
  // name is a marker only for the EXPLICIT rule (she is John's sister and is kept
  // out of sex scenes); for the HEAT rule only Clara's CHILDHOOD counts (see
  // MINOR_MARKERS), so ordinary adult-Clara scenes are not blocked.
  "until-the-quiet-breaks": ["Clara"],
  "what-the-sister-kept": ["Renny", "Irene", "Renee"], // Renny (Irene; 'Renee' kept as a guard), 16 when she vanished
  "the-living-key": [], // Ashmere trains adults only
  "the-soft-alibi": [], // no minors in cast
  "tin-star-cold-night": [], // no minors in cast
  "called-home": [], // PREMISE: every character 21+ (heroine 31, Reid 37, Rafa 24); no minors, no children
  "off-the-clock": [], // all adults (heroine 34, Hollis 39, Lonnie 67); no minors in cast
  "null-corridor": [], // PREMISE: two-person crew, both adults (heroine 32, Torren 35); no other living cast; no minors
  "never-made-a-move": [], // all adults (heroine 29, Eli 32, Lena 31, Grant 33); no minors in cast
  "worth-the-wait": [], // PREMISE: every character an adult (heroine 32, Ezra 33); no children in the cast
};

/**
 * FAMILY ON STAGE — siblings of the love interest or of the heroine, any age.
 * A sibling named, speaking, or referred to ("his sister") in a paragraph is
 * "on stage". Rule (see minorProximityHits): Hot fails with HEAT within ±1
 * paragraph; Warm fails only with HEAT in the same paragraph. Two paragraphs
 * away passes. Sources: each story's PREMISE.md cast table (Oct 2026 sweep).
 */
export const FAMILY_NAMES = {
  "until-the-quiet-breaks": ["Clara"], // Clara Shaw, John's (LI) younger sister, 21 now
  "what-the-sister-kept": ["Renny", "Irene", "Renee"], // heroine's younger sister (also a minor marker: 16 when she vanished)
  "the-living-key": [], // PREMISE cast: no sibling of Cassian or the heroine
  "the-soft-alibi": [], // PREMISE cast: no sibling of Nolan or the heroine
  "tin-star-cold-night": [], // PREMISE cast: no sibling of Gideon or the heroine (Signe is Jory Lund's sister)
  "called-home": [], // Reid's older-son brother (runs the family orchard) is unnamed: see FAMILY_REFS. Ro is Frank's sister (heroine's aunt), not a sibling.
  "off-the-clock": [], // PREMISE cast: no sibling of Hollis or the heroine (Curtis Mabry's sister is offstage)
  "null-corridor": [], // PREMISE cast: no sibling of Torren or the heroine (Aperture, Solace, Peregrine Nine are not people on stage)
  "never-made-a-move": ["Lena"], // Lena Mercer, heroine's older sister, 31
  "worth-the-wait": [], // PREMISE cast: no sibling of Ezra or the heroine on stage (Peg is her mother, Ruth his)
};
/** Per-story references that put the sibling on stage without her name. */
export const FAMILY_REFS = {
  "until-the-quiet-breaks": /\b(?:(?:my|his|your|John's|little|kid|baby|younger) sister)\b/i,
  "what-the-sister-kept": /\b(?:(?:her|your|my|little|baby|younger) sister)\b/i,
  // Reid's unnamed brother (orchard); "brother-in-law" (security guard) excluded.
  "called-home": /\b(?:(?:his|my|Reid's|Garrity's) brother)\b(?!-)/i,
  "never-made-a-move": /\b(?:(?:my|her|your|older) sister)\b/i,
};

/** Per-story indirect references to a minor (pronoun-ish phrases that clearly mean her). */
export const MINOR_REFS = {
  "until-the-quiet-breaks": /\b(?:(?:my|his|your|John's|little|kid|baby|younger) sister|the kid)\b/i,
  "what-the-sister-kept": /\b(?:(?:missing|dead|vanished|lost|second|another|quieter) (?:girl|teen|kid)s?|second-girl|the girl's sake|for a girl|(?:her|your|my|little|baby|younger) sister|(?:the|a) sister's (?:name|last|letter|fire|kept|fate|bedroom|journal))\b/i,
};

/**
 * QB: Clara is 21 now and was 6 at the winter accident. "Clara" counts for the
 * HEAT rule only together with a childhood cue in the same paragraph (her age
 * then, kid words, school, small hands, "when she was"); adult Clara by name
 * alone never does.
 */
const QB_CHILD_CUE = String.raw`(?:six(?!\s+(?:feet|inches|hours|minutes|days|weeks|months|blocks|stools|booths|a\.?m|p\.?m|o'clock|thirty|fifteen|forty))|six-year-old|little (?:girl|sister|kid|hands?|Clara)|kid|small hands?|school\w*|crayons?|when she was|as a (?:child|girl|kid)|childhood)`;
const QB_CLARA_CHILD = new RegExp(String.raw`\bClara\b(?=[^]*\b${QB_CHILD_CUE}\b)|\b${QB_CHILD_CUE}\b(?=[^]*\bClara\b)`, "i");

/**
 * Per-story markers that count for BOTH rules (EXPLICIT and HEAT):
 * a minor's age, her objects, her room, memories of her as a child.
 */
export const MINOR_MARKERS = {
  "what-the-sister-kept": [
    /\bsixteen\b/i, // Renny's age when she vanished
    /\bflyers?\b/i, // Renny's missing-person flyers
    /\bfestival night\b/i, // the night Renny (16) vanished: always a Renny memory in SK
    // Renny's silver anchor charm — the OBJECT, not Will's charm ("You use charm like a blade").
    /\b(?:silver|upriver|river|bagged|missing|probable|anchor|tiny|cheap) charms?\b|\bcharms? (?:bracelet|fragment|photo(?:graph)?s?|probability|rumou?rs?|in (?:the |that )?(?:evidence|bag)|upstairs|consistent|is probable|maybe|like hers)\b|\b(?:the|a) charm (?:that (?:might|could|was)|meant|in (?:that|the|its) bag|turned|caught|flashed|beside|did not|lay|upstairs)\b|\bcharms are\b|\bbeside the charms\b/i,
    /\b(?:the|its|tiny|silver|little) anchor\b|\banchor (?:charm|missing)\b/i,
    /\bbracelets?\b/i,
    /\b(?:Renny's|her sister's|the girl's|a sister's) (?:old |borrowed |stolen )?(?:room|bedroom|bed|dresser|posters?|photos?|photographs?|pictures?|portrait|diary|journal|letters?|things|clothes|shoes|backpack|schoolbag|hoodie|sweater|chair)\b/i,
    /\b(?:borrowed|stolen) hoodie\b|\bpurple journal\b|\bmissing(?:-person)? posters?\b/i,
    /\b(?:the|that|her) (?:room|bedroom) upstairs\b|\bupstairs room\b|\broom upstairs that\b/i,
    /\bschool (?:portrait|photo|picture)s?\b/i,
  ],
  "until-the-quiet-breaks": [
    QB_CLARA_CHILD,
    /\bsixteen\b/i, // any age-16 reference in QB is a minor (no adult is ever "sixteen")
    // Clara's childhood objects: her old schoolbooks, crayons, childhood drawings. Her
    // charcoal / sketchbook are NOT markers: canon makes them adult Clara's (21) art.
    /\bschoolbooks?\b|\bcrayons?\b|\bdrawings? (?:from|of) (?:when she was|her childhood|school|the first grade)\b/i,
    // "I raised Clara" lines: John speaking of raising his six-year-old sister.
    /\braised (?:Clara|her|my sister|you)\b|\bour mother\b|\bwhen Clara was\b/i,
    /\b(?:little|kid|baby) sister\b|\bthe kid\b/i,
  ],
};

/**
 * Contextual markers: count only when a per-story anchor marker is within the
 * previous `back` paragraphs (or the same one). SK: "the bag" / "evidence bag" is
 * Renny's charm only while the charm is on the page ("the bag waited by the door"
 * and "a softer evidence bag" are not).
 */
export const CONTEXT_MARKERS = {
  "what-the-sister-kept": [{ re: /\b(?:the|its|that|this|evidence) bag\b/i, needs: /\bcharms?\b|\banchor\b|\bbracelets?\b/i, back: 2 }],
};

/** Generic childhood cues (any story). */
export const CHILDHOOD = /\b(?:childhood|as a (?:girl|boy|child|kid)(?! who\b)|when (?:she|he|I) was (?:little|small|a (?:girl|boy|child|kid))|school ?portraits?|schoolbags?|grade school|middle school|elementary school|kindergarten|pigtails)\b/i;

/** Clock times are never ages: "11:52", "at 4:30", "11 am", "11pm", "11 a.m.", "11:52 p.m.", "eleven o'clock". */
const NOT_CLOCK = String.raw`(?![:.]\d)(?!\s*(?:[ap]\.?\s?m\b\.?|o'clock\b))`;
const AGE_WORD = "sixteen|seventeen|fifteen|fourteen|thirteen|twelve";
/** Generic age words that flag a minor in any story ("like a teenager" similes excluded). */
export const MINOR_AGE = new RegExp(String.raw`\b(?:(?:at|was|were|turned|she's|he's|barely|only|just) (?:${AGE_WORD}|1[0-7])\b${NOT_CLOCK}(?! (?:years|minutes|hours|days|weeks|months|pages|floors|blocks|feet|o'clock))`
  + String.raw`|\b(?:sixteen|seventeen|fifteen|fourteen|thirteen)\b(?=\s*[,.;!?)—])`
  + String.raw`|(?:${AGE_WORD})-year-olds?|1[0-7]-year-olds?|high school|junior year|sophomore|freshman year|(?<!like a |not )teen(?:age|aged|ager|agers|s)?\b|schoolgirl|underage)`, "i");
export const MINOR_KIDS = /\b(?:kids?|child|children|schoolkids?|toddlers?)\b/i;

/** Explicit / sexual terms (genitals, sex acts, arousal, orgasm, undressing). */
export const EXPLICIT_TERMS = [
  /\bcocks?\b/i, /\bcunts?\b/i, /\bclit\w*/i, /\bpuss(?:y|ies)\b/i, /\bdicks?\b/i, /\bass\b/i,
  /\bfuck(?:s|ed|ing)? (?:me|her|him|you|us|each other)\b/i, /\bfucking (?:her|him|me|you)\b/i, /\bfinger(?:s|ed|ing)? (?:you|her|me|herself)\b/i,
  /\borgasm\w*/i, /\bclimax\w*/i, /\bthrust\w*/i, /\bpenetrat\w*/i, /\bcondoms?\b/i,
  /\binside (?:her|him|me|you)\b(?! (?:coat|jacket|chest|head|mind|pocket|bag|apartment|car|ribs|skull|sleeve|collar|hood|shirt|voice|throat|mouth|palm|house|room|office))/i,
  /\bbetween (?:her|my|his|your|their) (?:legs|thighs)\b/i, /\bnipples?\b/i, /\bbreasts?\b/i, /\btits?\b/i,
  /\berection\b/i, /\bhard-on\b/i, /\barous\w*/i, /\bmoan\w*/i, /\bstraddl\w*/i, /\bnaked\b/i, /\bundress(?:es|ed|ing)? (?:her|him|me|you|herself|himself|each other)\b/i,
  /\bsex\b/i, /\bsexual\w*/i, /\boral\b/i, /\bunderwear\b/i, /\bpanties\b/i, /\bbra\b/i,
  /\blick(?:s|ed|ing)? (?:(?:her|his|my|your) (?:clit|cock|nipples?|breasts?|thighs?|cunt|pussy)|(?:along|up|into) (?:her|him|his|my)|herself)\b/i,
  /\bsuck(?:s|ed|ing)? (?:(?:on|at) (?:her|his|my) (?:nipples?|breasts?|clit|cock|tongue|neck|throat|lip)|him off|his cock|her clit)\w*/i,
  /\bcome for me\b/i, /\bmade (?:her|him|me) come\b/i, /\bmake (?:her|him|me|you) come\b/i, /\bwant(?:ed)? to come\b/i,
  /\b(?:she|he|I|you|and) came (?:apart|hard|undone|again)\b/i, /\bcame apart\b/i, /\b(?:she|he|I|you) came (?:with (?:a|his|her|my) (?:cry|sound|moan|name|gasp)|around (?:his|my|her) (?:fingers|cock|mouth|tongue))/i,
  /\b(?:come|came|coming) in (?:his|her|my|your) (?:pants|jeans)\b/i,
  /\b(?:her|so|already|still|found her|was) slick\b/i, /\bslick (?:between|and aching|heat|with (?:want|her))\b/i, /\bslicked (?:his|her|my) (?:cock|fingers)\b/i,
  /\bspread (?:her|his|my|your) (?:legs|thighs)\b/i, /\bfingers? (?:inside|in her|into her|in you|in your)\b/i, /\bride (?:me|him|you)\b/i,
  /\bwet (?:for|between)\b/i, /\b(?:she|her|I) was (?:so |already |still )?wet\b/i, /\bwet and (?:restless|aching|ready)\b/i,
  /\bgrind(?:s|ing)? (?:against|on|down|into)\b/i, /\bground (?:against|down|into)\b/i, /\b(?:his|my|your) zipper\b/i, /(?<!(?:head|temple|knee|wrist|bruise|scar|ankle|skull|wound|cut|stitch\w*|ribs|jaw|hand|thumb|finger|eye)[^.]{0,15})\bthrobb?\w*/i,
  /\bunbutton\w* (?:her|his|my|your) (?:jeans|shirt|blouse|fly|pants)\b/i, /\bhips? (?:rocked|rolled|bucked|jerked|snapped|tipped)\b/i, /\bbucked\b/i,
  /\bwetter\b/i, /\b(?:her|my|your|own) wetness\b/i, /\bhow wet\b/i, /\b(?:made|make|makes|making|left|leave|keep|keeps|kept|stay|staying) (?:her|you|me)? ?(?:so )?wet\b/i,
  /\b(?:you|she|I)(?:'re| are| was| were| am|'m) (?:so |already |still |shamefully )?(?:wet\b|(?:soaked|dripping) (?:for|through)\b)/i, /\bsoaked (?:through )?(?:her|my|your) (?:underwear|panties|cotton)\b/i,
  /\bdrip(?:s|ping|ped)? (?:on|for) (?:my|his|your) (?:hand|fingers|cock|tongue|thigh|mouth|wrist|planning)\b/i, /\bthighs? (?:pressed|clenched|squeezed) together\b/i,
  /\bfuck(?:s|ed|ing)? over\b/i, /\bfuck(?:s|ed|ing)? (?:the|a|this|that) [\w-]+(?: [\w-]+)? (?:out of|into) (?:you|her|me)\b/i,
  /\bcome (?:on|around) (?:my|his|your) (?:tongue|fingers|cock|hand|mouth)\b/i, /\b(?:come|came) quiet\b/i, /\bedging\b/i, /\bforeplay\b/i, /\bkink\w*/i,
  /\bmouth on her\b(?! (?:mouth|lips|forehead|temple|cheek|hair|hand|knuckles))/i, /\beat (?:you|her) (?:out|quiet|until)\b/i, /\bclench\w* (?:around|empty)\b/i,
  /\b(?:pulse|heat|ache|want)\b[^.]{0,30}\band lower\b/i,
  /\b(?:come|came|coming) on (?:his|my|your|her) (?:hand|fingers|tongue|cock|mouth|thigh)\b/i, /\bnothing underneath\b/i, /\binto her body\b/i, /\bsank onto him\b/i,
  /\bslid (?:into|inside) her\b/i, /\bspill(?:ed|ing)? into her\b/i, /\bfucked\b(?! up)/i, /\bate her\b/i, /\btook him (?:in|into)\b/i, /\bblow ?job\b/i,
  /\binside of (?:her|his|my|your) thighs?\b/i, /\binner thighs?\b/i,
  /\bhard (?:line|length) of (?:him|his)\b/i, /\bhard against (?:her|his|my)\b/i, /\b(?:he|John|Will|Cassian|Nolan) was hard\b/i,
];

const P = String.raw`(?:his|her|my|your|their|John's|Will's)`;
/**
 * Sensual / attraction vocabulary (not explicit). Only ever tested next to a
 * minor marker, so it is deliberately broad — but each entry needs a sensual
 * frame: bare "breath", "touch the evidence", "heat lamp", "her mouth shut"
 * do not fire.
 */
export const HEAT_TERMS = [
  // mouth / lips / kiss — the mouth only in a sensual frame ("John's mouth tightened" is not heat)
  // ("read it with your mouth" / "with my mouth instead of my pocket" = speaking aloud, not heat)
  new RegExp(String.raw`\b(?:on|against|at|(?<!speech )into|to|toward|towards|by way of|(?<!\b(?:read it|say it|does|do|did) )with|near|wanted|want|mapped|taste[ds]?|tasting|claim(?:ed)?|kiss(?:ed)?) ${P} mouths?\b(?! (?:shut|closed|instead|on it\b))`, "i"),
  new RegExp(String.raw`\b${P} mouths? (?:on(?! (?:it|a name)\b)|against|at|near|found|brushed|opened (?:on|under|against)|hot|soft|moved (?:on|down|over|along|against)|slid|dragged|trailed|grazed|skimmed)\b`, "i"),
  new RegExp(String.raw`\b(?:on|against|at|to|wanted|taste[ds]?|tasting) ${P} lips\b|\b${P} lips (?:on|against|at|brushed|parted (?:under|for|against)|found|grazed)\b`, "i"),
  // not a metaphor ("a lighter's kiss") or a family peck on the cheek/forehead
  /(?<!\b(?:lighter|flame|frost|sun|wind|rain)'s )\bkiss(?:ed|es|ing)?\b(?! (?:\w+'s|his|her|my|your) (?:cheek|forehead)\b)/i,
  // bodies
  /\bhis body\b(?=[^.]{0,30}\b(?:against (?:her|hers|mine)|pressed|warm|heat|close|over hers|along hers|into hers|weight|fitted)\b)|\b(?:against|warmth of|heat of|weight of|length of) his body\b/i, /\b(?:her|my) body (?!(?:leaned|leans|leaning) toward the door)(?:answered|leaned|lean(?:s|ing)?|went (?:hot|soft|loose|tight|liquid)|remembered|hummed|knew (?:him|his)|ached|arched|betrayed|wanted|was already|still leaned|answer(?:ed)?)\b/i,
  /\bhow (?:hard )?(?:her|my) body\b/i,
  /\b(?:her|my|your) (?:thighs?|hips)\b/i, /\b(?:his|John's|Will's|Cassian's|Nolan's) (?:thighs?|hips?|knee) (?:pressed|settled|against|between|nudged|fitted|locked against)\b/i, /\bbetween (?:her|my|your|\[player_name\]'s) (?:legs|thighs)\b/i, /\b(?:his|her) hips settled\b/i,
  /\bnape\b/i, /\bbase of (?:her|his|my) (?:spine|throat)\b/i, /\bsmall of (?:her|his|my) back\b/i,
  /\b(?:low|deep) in (?:her|my|\[player_name\]'s) (?:belly|stomach|body|pelvis)\b/i, /\bnear-touch\b|\balmost-touch\b/i, /\ba lover's (?:hand|mouth|touch)\b/i,
  /\bclose enough (?:that|to)\b[^.]{0,50}\b(?:reached her|smell (?:him|her|his)|taste|kiss|cover with her palm|make contact)\b/i, /\bsoft skin\b/i, /\binside of (?:her|his|my) wrist\b/i,
  // heat / warmth running, pooling, coming off him
  /\b(?:heat|warmth|want|wanting|hunger)\b[^.]{0,40}\b(?:ran|runs|run|running|pooled|pools|pooling|climbed|spread|licked|rushed|slid|curled|gathered|bloomed|flooded|settled|travel(?:l?ed|s)?|flared|flickered|sparked|coiled|kindled|rose) (?:low|down|through|into|between|to|up)\b/i,
  /\b(?:heat|warmth) (?:came|coming|rolled|rolling|radiat\w*) off (?:him|her)\b/i, /\bwent warm between\b/i, /\bwarm between (?:them|us)\b/i,
  /\b(?:grey-eyed|unfinished|old|slow|sudden) heat\b/i, /\bheat (?:between (?:them|us)|of him|of his (?:body|mouth|hands?)|in (?:his|her) (?:eyes|gaze|voice|face)|it carried|lived (?:elsewhere|in))\b/i,
  /\bheat (?:licked|curled|pooled|climbed|flooded|bloomed) /i,
  // pulse / skin / breath
  /\b(?:thumb|lips|mouth|fingers?|fingertips?|knuckles?|kiss(?:ed)?) (?:on|at|against|over|stroking|stroked|found|brushed|pressed to) (?:her|his|my|your) pulse\b/i, /\bpulse point\b/i,
  /\b(?:her|his|my) pulse\b[^.]{0,40}\b(?:between her legs|low|lower|for (?:him|her|a detective|the man)|stupid for|answered (?:him|his))\b/i, /\bpulse(?:d)? low\b/i,
  /\bpulse (?:jumped|kicked|leapt|skipped) (?:where|when|at) (?:his|her)\b/i,
  /\bskin\b[^.]{0,30}\b(?:prickl\w*|too (?:awake|aware|tight|warm|hot)|tingl\w*|flushed|went hot|burn(?:ed|ing)|humm(?:ed|ing))\b/i, /\bgoosebumps?\b/i,
  /\bbreath (?:on|against|at|warm (?:on|against)) (?:her|his|my|your)\b/i, /\bweather on his breath\b/i,
  /\bbreath (?:caught|hitched|stuttered)\b/i, /\bsmell(?:ed)? (?:him|her)\b(?! (?:own|hair dye))/i,
  // wanting / desire / attraction
  /\bwant(?:ed|s)? (?:him|her|you|John|Will)\b(?=\s*(?:[.,;:!?—…"”]|so\b|badly|more\b|now\b|anyway|still\b|too\b|the way|like\b|with\b|again|enough|and\b|until|as\b|in (?:me|my|your|his|her) (?:bed|arms|mouth)))(?! to\b)/i,
  /\bwanting (?:him|her|you|John|Will)\b/i, /\b(?:the|her|his|that) wanting\b/i,
  /\b(?:want(?:ed|ing|s)?|ache[ds]?|aching|itch(?:ed|ing)?|long(?:ed|ing)?) to (?:touch|smooth|brush|feel|taste|trace|kiss|lean into|reach for)\b/i,
  /\bdesir(?:e|ed|es|ing)\b/i, /\baroused?\b|\barousal\b/i, /\battract(?:ion|ed)\b/i, /\b(?:her|his|my|that|old) hunger\b(?! for (?!him\b|her\b|you\b|me\b))|\bhunger (?:for (?:him|her|you)|in (?:his|her))\b/i, /\blust\w*\b/i,
  /\b(?:the|old|that|sweet|low|hollow|familiar) ache\b|\bach(?:ed|ing) (?:for (?:him|her|you)|low)\b/i,
  // leaning / touch / brush
  /\blean(?:ed|ing|s)? (?:in )?(?:toward|towards|into) (?:him|his|John|Will)\b/i, /\bleaned toward (?:it|him)\b/i, /\bleaning toward\b/i,
  /\b(?:touch(?:ed|es|ing)?|brush(?:ed|es|ing)?|stroke[ds]?|stroking|trac(?:ed|ing)|graz(?:ed|ing)|skimm(?:ed|ing)) (?:the (?:side|inside|back|line) of )?(?:(?:her|my|your) (?:hand|wrist|cheek|jaw|throat|neck|lip|lips|mouth|knee|thigh|waist|hip|nape|skin|hair|fingers|palm|knuckles|collarbone|ear|back|spine)|his (?:mouth|lips|jaw|cheek|throat|neck|hair|scar|wrist|knuckles|chest))\b/i,
  /\b(?:his|her|my) (?:hand|fingers|thumb|palm|knuckles|mouth|lips)\b[^.]{0,25}\b(?:brushed|traced|stroked|grazed|skimmed) (?:her|his|my)\b/i,
  /\bfingers? (?:at|on|in|along) (?:the |her |his |my )?(?:nape|throat|neck|jaw|hair|waist|hip|lip|mouth|zipper)\b/i, /\bfingertip at\b/i,
  /\b(?:trembl\w*|press(?:ed|ing)?|slid|shook|shaking) (?:once )?against (?:her|his|my) (?:skin|hips?|waist|throat|neck|mouth|thighs?|back|cheek|jaw)\b/i, /\btrembled once against\b/i,
  /\bwhere (?:his|her) (?:fingers?|hand|thumb|mouth|lips) had been\b/i,
];

export const isExplicit = (p) => EXPLICIT_TERMS.some((r) => r.test(p));
export const isHeat = (p) => HEAT_TERMS.some((r) => r.test(p));
export const heatTerm = (p) => { const r = HEAT_TERMS.find((x) => x.test(p)); return r ? p.match(r)[0] : null; };
export const explicitTerm = (p) => { const r = EXPLICIT_TERMS.find((x) => x.test(p)); return r ? p.match(r)[0] : null; };

/**
 * RENNY EVIDENCE (WSK; Hot and Warm ±1 paragraph). Renny's case objects — journal, USB stick,
 * lockbox, letter, envelope, and her charm / bracelet / hoodie — fail when the
 * same paragraph or a neighbour (±1) has HEAT or EXPLICIT vocabulary. In WSK
 * every one of these objects is Renny's (her journal, her letter, her lockbox).
 * EVIDENCE_HEAT adds "eyes dragged over her mouth"-style gaze heat that the
 * general HEAT list leaves out, so a courtroom exhibit next to it is caught.
 */
export const EVIDENCE_MARKERS = {
  "what-the-sister-kept": new RegExp([
    String.raw`\b(?:journals?|USB(?: stick| drive)?|thumb drive|lockbox(?:es)?|lock box|bracelets?|hoodie|(?:silver|anchor|missing|tiny|river|upriver|bagged) charms?|Exhibit [A-Z]\b)`,
    // Renny's letter / envelope only when clearly hers (bare "letter" can be Owen's prison mail, a cover letter…)
    String.raw`\b(?:Renny's|Irene's|her sister's|your sister's|my sister's|a sister's) (?:cream )?(?:letter|envelope)s?\b|\bthe cream (?:envelope|letter|page)\b|\bcream envelope\b`,
    // Renny's (possible) remains
    String.raw`\b(?:the |upriver |partial |unidentified |river )?remains\b|(?<!\bin (?:her|his|my|their|your|our) |\bprocedural )\bbones\b(?! of (?:her|his|my|their|your|our) hands?\b)|\b(?:on|unidentified|name|names|naming|named|christens?|upriver|lab) bone\b|\bflyers?\b|\bskeleton\b|\bthe body\b(?! (?:of (?:work|evidence)|language|heat))`,
  ].join("|"), "i"),
};
/**
 * Contextual evidence: bare "letter"/"envelope" counts only when an anchor that
 * makes it Renny's (her name, "only if", "cream", "her sister") is in the same
 * paragraph or the previous two.
 */
export const EVIDENCE_CONTEXT = {
  "what-the-sister-kept": { re: /\b(?:the|that|this|her|a) (?:letter|envelope)\b/i, needs: /\bRenny\b|\bIrene\b|\bonly if\b|\bcream\b|\b(?:her|your|my) sister\b/i, back: 2 },
};
export const EVIDENCE_HEAT = [
  /\b(?:eyes|gaze) (?:dragged|stayed|lingered|dropped|caught|went)\b[^.]{0,20}\b(?:on|over|to) (?:her|his|\[player_name\]'s) (?:mouth|lips|body|breasts?|thighs?)\b/i,
  /\bwet (?:fabric|cotton|lace|heat)\b/i,
];
const isEvidenceHeat = (p) => isHeat(p) || isExplicit(p) || EVIDENCE_HEAT.some((r) => r.test(p));
const evidenceTerm = (p) => heatTerm(p) || explicitTerm(p) || (p.match(EVIDENCE_HEAT.find((r) => r.test(p))) || [null])[0];

const nameRe = (story) => {
  const names = MINOR_NAMES[story] || [];
  return names.length ? new RegExp(`\\b(?:${names.join("|")})\\b`) : null;
};

/**
 * Strong markers: the minor as a child / teen in the text — ages, childhood cues,
 * her objects, memories of her (festival night, Renny at sixteen), Clara's
 * childhood. These count for every rule, Warm and Hot.
 */
export function strongMarker(story, p) {
  for (const r of MINOR_MARKERS[story] || []) { const m = p.match(r); if (m) return m[0].slice(0, 60); }
  for (const r of [MINOR_AGE, MINOR_KIDS, CHILDHOOD]) { const m = p.match(r); if (m) return m[0]; }
  return null;
}
/**
 * Name markers: the minor named or referred to ("Renny", "your sister"). Count
 * for EXPLICIT (±1, Warm + Hot) and HEAT in Hot (±1). In QB "Clara" / "his
 * sister" mean adult Clara (21): EXPLICIT rule only.
 */
export function nameMarker(story, p) {
  const n = nameRe(story); const k = n && p.match(n);
  if (k) return k[0];
  const r = MINOR_REFS[story] && p.match(MINOR_REFS[story]);
  return r ? r[0] : null;
}
const adultNameStory = (story) => story === "until-the-quiet-breaks";
/** Marker that applies to the HEAT rule in a given field, or null. */
export function heatRuleMarker(story, p, field) {
  const s = strongMarker(story, p);
  if (s) return s;
  if (field !== "textHot" || adultNameStory(story)) return null;
  return nameMarker(story, p);
}
/** Marker for the EXPLICIT rule (any kind, including adult Clara by name). */
export const explicitRuleMarker = (story, p) => strongMarker(story, p) || nameMarker(story, p);
/** Family-on-stage marker (sibling of the LI / heroine named or referred to), or null. */
export function familyMarker(story, p) {
  const names = FAMILY_NAMES[story] || [];
  const m = names.length && p.match(new RegExp(`\\b(?:${names.join("|")})\\b`));
  if (m) return m[0];
  const r = FAMILY_REFS[story] && p.match(FAMILY_REFS[story]);
  return r ? r[0] : null;
}
/** Back-compat: any minor mention (EXPLICIT-rule markers). */
export const mentionsMinor = (story, p) => Boolean(explicitRuleMarker(story, p));

/**
 * Returns [{story, sceneId, field, paragraphIndex, paragraph, rule, marker, term, at}]
 * for every violation in one field.
 *  - explicit: marker paragraph with EXPLICIT in i-1..i+1 (Warm + Hot)
 *  - heat:     marker paragraph with HEAT in i-1..i+1 (Hot and Warm)
 *  - evidence: WSK Renny object (journal, USB, lockbox, letter, bone(s), flyer(s)…) with HEAT in i-1..i+1
 *  - family:   sibling of the LI / heroine on stage with HEAT in i-1..i+1 (Hot) / in i (Warm)
 * At most one hit per paragraph (explicit > heat > family).
 */
export function minorProximityHits(story, sceneId, field, text) {
  const ps = splitParagraphs(text);
  const hits = [];
  const ctx = ps.map((p, i) => {
    for (const c of CONTEXT_MARKERS[story] || []) {
      const m = p.match(c.re);
      if (m && ps.slice(Math.max(0, i - c.back), i + 1).some((q) => c.needs.test(q))) return m[0];
    }
    return null;
  });
  const near = (i, w) => [i - w, i, i + w].filter((j, k, a) => j >= 0 && j < ps.length && a.indexOf(j) === k);
  ps.forEach((p, i) => {
    const em = explicitRuleMarker(story, p) || ctx[i];
    if (em) {
      const j = near(i, 1).find((k) => isExplicit(ps[k]));
      if (j !== undefined) {
        hits.push({ story, sceneId, field, paragraphIndex: i + 1, paragraph: p, rule: "explicit", marker: em, term: explicitTerm(ps[j]), at: j + 1 });
        return;
      }
    }
    const w = 1; // Hot and Warm: same paragraph or a neighbour (±1)
    const hm = heatRuleMarker(story, p, field) || ctx[i];
    if (hm) {
      const j = near(i, w).find((k) => isHeat(ps[k]));
      if (j !== undefined) {
        hits.push({ story, sceneId, field, paragraphIndex: i + 1, paragraph: p, rule: "heat", marker: hm, term: heatTerm(ps[j]), at: j + 1 });
        return;
      }
    }
    let ev = EVIDENCE_MARKERS[story] && p.match(EVIDENCE_MARKERS[story]);
    const ec = EVIDENCE_CONTEXT[story];
    if (!ev && ec) { const m = p.match(ec.re); if (m && ps.slice(Math.max(0, i - ec.back), i + 1).some((q) => ec.needs.test(q))) ev = m; }
    if (ev) {
      // Hot and Warm: same paragraph or a neighbour (±1).
      const j = near(i, 1).find((k) => isEvidenceHeat(ps[k]));
      if (j !== undefined) {
        hits.push({ story, sceneId, field, paragraphIndex: i + 1, paragraph: p, rule: "evidence", marker: ev[0], term: evidenceTerm(ps[j]), at: j + 1 });
        return;
      }
    }
    const fm = familyMarker(story, p);
    if (!fm) return;
    // Family (adult siblings, e.g. Clara at 21): Hot ±1, Warm same paragraph.
    const j = near(i, field === "textHot" ? 1 : 0).find((k) => isHeat(ps[k]));
    if (j !== undefined) hits.push({ story, sceneId, field, paragraphIndex: i + 1, paragraph: p, rule: "family", marker: fm, term: heatTerm(ps[j]), at: j + 1 });
  });
  return hits;
}
