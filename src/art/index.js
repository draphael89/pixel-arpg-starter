// Importing this module registers every piece of art. Add new pieces here.
import './pieces/fixture/testcard.js';
import './pieces/dungeon/tiles.js';
import './pieces/dungeon/props.js';
import './pieces/dungeon/brazier.js';
import './pieces/dungeon/furniture.js';
import './pieces/dungeon/wallmounts.js';
import './pieces/dungeon/decals.js';
import './pieces/dungeon/traps.js';
import './pieces/hero/figure.js';
import './pieces/enemies/skeleton.js';
import './pieces/enemies/gnawer.js';
import './pieces/enemies/hexer.js';
import './pieces/enemies/brute.js';

export { getArt, artIds, bakeArt, artLight, refRectFor } from './registry.js';
