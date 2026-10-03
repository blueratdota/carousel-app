import assert from 'node:assert/strict';
import { slideFileName } from './exportZip.js';

// A slide keeps its carousel number when exported alone or in a subset — the
// whole point of a partial export is that it drops into the full set.
assert.equal(slideFileName('carousel', 4, 10, 'png'), 'carousel-slide-05.png');
assert.equal(slideFileName('my-trip', 0, 3, 'jpg'), 'my-trip-slide-1.jpg');
// Padding follows the carousel's length, not the number of files saved.
assert.equal(slideFileName('carousel', 0, 12, 'png'), 'carousel-slide-01.png');
assert.equal(slideFileName('carousel', 99, 100, 'png'), 'carousel-slide-100.png');

console.log('exportZip: ok');
