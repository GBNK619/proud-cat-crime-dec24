# Strategy

## The joke at a glance
The whole gag is contrast: maximum mess, minimum guilt. The left half is the
crime scene — toppled terracotta pot, arcing soil spill, uprooted plant with
bare roots, a skidded shard — and the right half is the suspect sitting tall,
chest out, eyes half-closed in serene pride. It reads in one second at
thumbnail size because the two shapes (orange cat, brown spill) are big,
separated, and on a quiet warm background.

## Staging
- Cat center-right and large (~55% of frame height), pot lower-left; the
  diagonal between them is the story.
- Evidence trail: paw prints in the soil lead from the spill to the cat, plus
  a soil smudge on one cheek and one front paw — the punchline details that
  reward a second look without needing any text.
- Background kept quiet: warm wall with faint dots, wood floor, one muted
  teal rug that makes the orange tabby pop. No props competing with cat+mess.
- Expression carries it: lowered lids, raised brows, asymmetric smirk lifting
  higher on one side, tail curled neatly around the base like a model citizen.

## Craft
Deterministic pure-TypeScript rasterizer (own ellipse/polygon/bézier/ring/arc
helpers, hand-rolled PNG encoder with CRC32 + zlib), rendered at 2× and
box-downsampled so edges stay clean. Bold flat cartoon shapes, limited warm
palette, no randomness — same bytes every run, comfortably under 1 MiB.

Validated locally before submission.
