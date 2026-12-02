// Importing this module registers every piece of art. Add new pieces here.
import './pieces/fixture/testcard.js';
import './pieces/dungeon/tiles.js';
import './pieces/dungeon/props.js';
import './pieces/dungeon/brazier.js';
import './pieces/dungeon/decor.js';
import './pieces/hero/figure.js';
import './pieces/enemies/goblin.js';
import './pieces/enemies/skeleton.js';
import './pieces/enemies/acolyte.js';
import './pieces/enemies/brute.js';
import './pieces/enemies/wraith.js';
import './pieces/fx/combat.js';

export { getArt, artIds, bakeArt, artLight, refRectFor } from './registry.js';
