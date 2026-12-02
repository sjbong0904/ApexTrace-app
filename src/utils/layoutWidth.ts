import { NARROW_LAYOUT_WIDTH } from '../hooks/useWindowAutoResize';

/**
 * Match row shows Assists / Knocks only above this content width.
 * Measured 2026-12-03: all 7 columns fit without clipping at a ~704px row (content 766).
 */
export const MATCH_ROW_ALL_COLUMNS_WIDTH = 720;

export interface LayoutFlags {
    /** Width left for page content: window minus the free view's ads rail. */
    contentWidth: number;
    /** Compact paddings / font steps (match rows, header, profile cards). */
    isNarrowLayout: boolean;
    /** Assists / knocks columns in the match row. */
    showAllMatchColumns: boolean;
}

/**
 * Layout decisions from the space actually available to content. With no rail (premium) the
 * result equals the old window-width rule for isNarrowLayout.
 */
export function getLayoutFlags(windowWidth: number, adsRailWidth: number): LayoutFlags {
    const contentWidth = windowWidth - adsRailWidth;
    return {
        contentWidth,
        isNarrowLayout: contentWidth < NARROW_LAYOUT_WIDTH,
        showAllMatchColumns: contentWidth >= MATCH_ROW_ALL_COLUMNS_WIDTH,
    };
}
