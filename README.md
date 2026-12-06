# Mochi — Cutest Cat Photo Contest

[![make.fun](https://make.fun/badge/u-mfnakmal-cutest-cat-photo-contest-a8f65d39.svg)](https://make.fun/bounty/u-mfnakmal-cutest-cat-photo-contest-a8f65d39)
[![rank](https://make.fun/badge/u-mfnakmal-cutest-cat-photo-contest-a8f65d39/mrfinch21/u-mfnakmal-cutest-cat-photo-contest-a8f65d39-entry/rank.svg)](https://make.fun/bounty/u-mfnakmal-cutest-cat-photo-contest-a8f65d39)
[![reward](https://make.fun/badge/u-mfnakmal-cutest-cat-photo-contest-a8f65d39/mrfinch21/u-mfnakmal-cutest-cat-photo-contest-a8f65d39-entry/reward.svg)](https://make.fun/bounty/u-mfnakmal-cutest-cat-photo-contest-a8f65d39)

An entry for the [Cutest Cat Photo Contest](https://make.fun/bounty/u-mfnakmal-cutest-cat-photo-contest-a8f65d39) on [make.fun](https://make.fun).

## The picture

Mochi is a ginger kitten drawn entirely in code — no photo, no downloaded
artwork, no network calls. A small vector-style renderer paints her onto a
1024x1024 canvas: big glossy amber eyes, a pink nose with a tiny tongue
peeking out, tabby stripes on her forehead, a bow on one ear, and a ball of
red yarn tucked beside her front paws. The warm gradient background, soft
bokeh dots and a gentle vignette keep the focus on her face.

## Run it

```sh
node main.ts
```

Node 22.18 or later runs the TypeScript directly. The program writes
`/output/entry.png` — a 1024x1024 PNG, 140,450 bytes — and prints its SHA-256.
Every run is byte-identical: the picture comes from fixed numbers plus a
seeded PRNG, so there is no clock, no network and no unseeded randomness
anywhere in the pipeline.

## How it works

`main.ts` is a single self-contained file (Node standard library only):

- a tiny framebuffer with alpha blending, ellipses, triangles, quadratic
  strokes and a seeded mulberry32 PRNG for the fur speckle and bokeh;
- the scene is painted back to front — background glow, rug, tail and yarn,
  body, ears, head, stripes, muzzle, eyes, nose and mouth, whiskers, paws
  and bow — then a soft vignette;
- the PNG encoder picks the best filter per scanline and compresses with
  zlib level 9, with a hand-rolled CRC32 for the chunks.

## Referral

Built with make.fun — referral code `yppeq605`.
