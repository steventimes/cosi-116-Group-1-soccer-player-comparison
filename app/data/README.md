# Data sources

`source-index.json` lists players, competitions, match URLs, event summaries, and SHA-256 hashes. Each requested match response is checked against its hash before parsing. Raw match files are fetched when needed.

- [StatsBomb Open Data](https://github.com/hudl/open-data) uses a pinned source commit. Coordinates are converted from a 120 by 80 field to percentages.
- [HuffPost / Opta](https://data.huffingtonpost.com/2014/world-cup) supplies the 2014 samples. Files are pinned by individual hashes. Coordinates use `x` and `100 - y` on a percentage field.

Pass completion uses passes with known outcomes. Goals per shot uses all retained shots. Shots on target uses shots with a known target classification. Unknown classifications stay visible in the action table.

Coverage describes the indexed matches and retained locations. Available means all expected appearances in this index are included, not that every action or movement was recorded. Different providers annotate different actions, so raw counts do not measure relative ability.

Missing identifiers, invalid or absent locations, duplicates, and source-specific exclusions are reported in each profile's coverage details. Coordinates are never clamped or invented. StatsBomb shots without a recognized outcome are excluded and counted. Opta shots with an unknown target classification remain in the data.
