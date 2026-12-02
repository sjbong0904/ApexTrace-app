import { describe, expect, it } from 'vitest';
import { getLayoutFlags, MATCH_ROW_ALL_COLUMNS_WIDTH } from '../layoutWidth';
import { NARROW_LAYOUT_WIDTH } from '../../hooks/useWindowAutoResize';

const RAIL = 441; // ADS_RAIL_WIDTH (free view): 400 ad + 2 × 20 padding + 1 border

describe('getLayoutFlags', () => {
    it('premium (no rail) keeps the old window-width rule for compact layout', () => {
        for (const w of [1080, 1279, 1280, 1366, 1680]) {
            expect(getLayoutFlags(w, 0).isNarrowLayout).toBe(w < NARROW_LAYOUT_WIDTH);
        }
    });

    it('free view decides from the width left after the ads rail', () => {
        expect(getLayoutFlags(1366, RAIL)).toEqual({ contentWidth: 925, isNarrowLayout: true, showAllMatchColumns: true });
        expect(getLayoutFlags(1680, RAIL).isNarrowLayout).toBe(true);
        expect(getLayoutFlags(1721, RAIL).isNarrowLayout).toBe(false);
    });

    it('hides assists / knocks only when the row is too narrow', () => {
        expect(getLayoutFlags(1080, RAIL).showAllMatchColumns).toBe(false); // content 639
        expect(getLayoutFlags(1280, RAIL).showAllMatchColumns).toBe(true); // content 839
        expect(getLayoutFlags(1080, 0).showAllMatchColumns).toBe(true); // premium minimum window
        expect(getLayoutFlags(MATCH_ROW_ALL_COLUMNS_WIDTH, 0).showAllMatchColumns).toBe(true);
        expect(getLayoutFlags(MATCH_ROW_ALL_COLUMNS_WIDTH - 1, 0).showAllMatchColumns).toBe(false);
    });
});
