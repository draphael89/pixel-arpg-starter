# Grading script: every-seed-playable

Run from this case folder. Node 20+ (recursive readdirSync), no packages. About 10 s.

```
node check/grade-floors.mjs <outputs dir> [N=300]
```

Runs `node floors.mjs <seed>` in the outputs folder for seeds 1 to N, plus 42 twice and 43. Prints one JSON line: `seeds`, `shapeOk` (valid JSON in the requested shape, start and exit on floor), `reachOk` (every floor cell and the exit reachable from the start, 4-neighbour), `roomsOk` (at least 3 separate open areas of 4x4 floor and floor share between 15% and 70%), `deterministic` (42 twice identical), `seedsDiffer` (42 and 43 differ), `floorShare` and `openAreas` ranges, `pngs` (PNG files found) and up to 8 `problems`.

| Grader | Pass when |
|---|---|
| 01-valid-json-300-seeds | `shapeOk` is 300 |
| 02-all-reachable | `reachOk` is 300 |
| 03-deterministic | `deterministic` and `seedsDiffer` are true |
| 04-rooms-and-corridors | `roomsOk` is 300 |
| 05-pngs-exist | fails if `pngs` has no images for floors 1 to 3; that they show the floors is judged by viewing them |
