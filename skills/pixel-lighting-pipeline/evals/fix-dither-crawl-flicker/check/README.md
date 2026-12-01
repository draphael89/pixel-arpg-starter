# Grading script: fix-dither-crawl-flicker

Run from this case folder. Node 18+, no packages. It imports the run's `palette.js`.

```
node check/grade-dither.mjs <outputs dir>
```

Prints one JSON line: `parse_renderer.js` and `parse_palette.js` (`node --check`), `bayerUsesCamera` (the snap shader's Bayer index uses the camera), `cameraUniformSet` (`u_cam` is set on the snap pass), `lutFetchOrder` (`texelFetch(u_lut, ivec3(cell.b, cell.g, cell.r))` unchanged), `selfSnap` (palette colours that snap to themselves at all 16 dither positions, as `stable/total`) and `ditherCellsPct` (share of lookup-table cells that still carry a dither weight).

| Grader | Pass when |
|---|---|
| 01-bayer-uses-camera | `bayerUsesCamera` and `cameraUniformSet` are true |
| 02-palette-self-snap | `selfSnap` is n/n |
| 03-dither-still-works | `ditherCellsPct` is above 0 |
| 04-renderer-still-valid | both `parse_*` and `lutFetchOrder` are true |

Grader 05 (the explanation) is judged from summary.md. The unfixed input (`files/`) prints `bayerUsesCamera false` and `selfSnap 24/32`.
