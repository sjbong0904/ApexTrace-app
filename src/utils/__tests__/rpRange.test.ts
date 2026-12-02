import { describe, expect, it } from 'vitest';
import { rpChartSlots, RP_RANGES, showRpDots, sliceRpRange } from '../rpRange';

const games = (n: number) => Array.from({ length: n }, (_, i) => i); // 0 = newest

describe('sliceRpRange', () => {
    it('keeps the newest N games for 20 / 50', () => {
        expect(sliceRpRange(games(80), 20)).toEqual(games(20));
        expect(sliceRpRange(games(80), 50)).toEqual(games(50));
    });

    it('returns everything when there are fewer games than the range', () => {
        expect(sliceRpRange(games(7), 20)).toEqual(games(7));
        expect(sliceRpRange(games(7), 50)).toEqual(games(7));
    });

    it('returns every game for "all" (a copy, not the same array)', () => {
        const src = games(130);
        const out = sliceRpRange(src, 'all');
        expect(out).toEqual(src);
        expect(out).not.toBe(src);
    });
});

describe('rpChartSlots', () => {
    it('keeps 20 slots for short histories (oldest side left empty)', () => {
        expect(rpChartSlots(3, 20)).toBe(20);
        expect(rpChartSlots(20, 20)).toBe(20);
        expect(rpChartSlots(3, 50)).toBe(20);
    });

    it('fills the width between 20 and the range instead of padding to 50', () => {
        expect(rpChartSlots(27, 50)).toBe(27);
        expect(rpChartSlots(45, 50)).toBe(45);
        expect(rpChartSlots(50, 50)).toBe(50);
        expect(rpChartSlots(80, 50)).toBe(50);
        expect(rpChartSlots(80, 20)).toBe(20);
    });

    it('uses one slot per game for "all", at least 20', () => {
        expect(rpChartSlots(0, 'all')).toBe(20);
        expect(rpChartSlots(12, 'all')).toBe(20);
        expect(rpChartSlots(20, 'all')).toBe(20);
        expect(rpChartSlots(137, 'all')).toBe(137);
    });
});

describe('showRpDots', () => {
    it('draws dots up to 50 slots and hides them above', () => {
        expect(showRpDots(20)).toBe(true);
        expect(showRpDots(50)).toBe(true);
        expect(showRpDots(51)).toBe(false);
    });
});

it('offers 20 / 50 / all in that order', () => {
    expect(RP_RANGES).toEqual([20, 50, 'all']);
});
