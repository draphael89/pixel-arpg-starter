// Importing this module registers every piece of art. Add new pieces here.
import './pieces/fixture/testcard.js';
import './pieces/dungeon/tiles.js';
import './pieces/dungeon/props.js';
import './pieces/dungeon/brazier.js';
import './pieces/hero/figure.js';

export { getArt, artIds, bakeArt, artLight, refRectFor } from './registry.js';
