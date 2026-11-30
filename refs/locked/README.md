# Locked references

Approved reference images go here as non-interlaced PNGs. Never edit one after it lands; a new
version gets a new file name, and the pieces that use it are updated to point at it.

Every piece currently points at a sheet that doesn't exist yet. The prompts that make these
sheets are in [docs/REFERENCE_PROMPTS.md](../../docs/REFERENCE_PROMPTS.md). The crops below are
placeholders: replace each `refRect` with the real crop once the sheet arrives.

| Sheet | Pieces and current placeholder crops |
|---|---|
| `dungeon_tiles.png` | `dungeon.floor` [0, 0, 64, 64], `dungeon.wall` [64, 0, 64, 64], `dungeon.stairs` [0, 64, 64, 64] |
| `dungeon_props.png` | `dungeon.brazier` [0, 0, 128, 192], `dungeon.pillar` [128, 0, 128, 272], `dungeon.urn` [256, 0, 96, 112] |
| `hero_turnaround.png` | `hero.figure` [0, 0, 512, 128] (front, three-quarter, side and back in a row) |

`dungeon.rubble` declares no reference.
