// Tests for the pure helpers in src/client/calendarDates.js (run: npm run test:dates).
import test from 'node:test';
import assert from 'node:assert/strict';
import { isPastMonth, isPreviewYear } from '../src/client/calendarDates.js';

const DEC_2026 = new Date(2026, 11, 8);

test('an earlier season month is past even when the clock is still in it', () => {
    assert.equal(isPastMonth(2026, 11, DEC_2026, 2027), true);
});

test('without a season only the clock decides (December 2026 is not past on 8 Dec 2026)', () => {
    assert.equal(isPastMonth(2026, 11, DEC_2026), false);
});

test('a month of the current season is not past before it starts', () => {
    assert.equal(isPastMonth(2027, 0, DEC_2026, 2027), false);
});

test('the clock still files a season month as past once its year is over', () => {
    assert.equal(isPastMonth(2027, 5, new Date(2028, 0, 3), 2027), true);
});

test('only years after the season are previews', () => {
    assert.equal(isPreviewYear(2027, 2027), false);
    assert.equal(isPreviewYear(2028, 2027), true);
    assert.equal(isPreviewYear(2026, 2027), false);
});
