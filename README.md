# Case compare

A small static page for comparing small PC cases in 3D at true relative size. Pick cases, rotate the view, and see a table of dimensions, volume and clearances. Works with mouse and touch.

- **Side by side** places the cases in a row. **Overlay** stacks them at one spot so you can see how much bigger each one is than the reference (a Lian Li A4-H2O).
- Cases that can stand or lie flat (Fractal Ridge, SilverStone RVZ03, Jonsbo V11, Lian Li B4-mATX) have a placement picker.
- The slider hides cases above a size limit. The selection is kept in the URL hash, so a link shares a comparison.

Cases left out because I found no reliable dimensions or they are smaller than the A4-H2O: SSUPD Meshroom S, FormD T1 (~10 L), Louqe Ghost S1 (8.3 L).

The models are plain boxes built from outer dimensions, not CAD files. Every case links to the pages its numbers came from, and a warning marks values where sources disagreed.

## Run it

It needs to be served over http (it fetches `data/cases.json`):

    python3 -m http.server 8000

then open http://localhost:8000. three.js loads from the jsDelivr CDN, so the first load needs internet.

## Add or fix a case

Edit `data/cases.json`. Dimensions are in mm: `w` left-right, `h` up, `d` front-back, per orientation. Give `specL` only when the maker states a volume; otherwise it is computed from the box.
