/**
 * Range options for the sidebar RP chart (20 / 50 / whole selected split or season).
 * The placement blocks and summary under the chart stay on the last 20 games; only the chart
 * and its RP numbers follow this range. "all" = every ranked game in the history the chart
 * receives, which App already narrows to the selected split (or whole season).
 */
export type RpRange = 20 | 50 | 'all';

export const RP_RANGES: readonly RpRange[] = [20, 50, 'all'];

/** Minimum x slots, so a short history keeps the same point spacing as the 20 view. */
export const RP_CHART_MIN_SLOTS = 20;

/** Above this many slots the per-game dots are hidden (only the newest dot is drawn). */
export const RP_CHART_MAX_DOT_SLOTS = 50;

/** Newest-first list → the games inside the range (still newest-first). */
export function sliceRpRange<T>(newestFirst: readonly T[], range: RpRange): T[] {
    return range === 'all' ? [...newestFirst] : newestFirst.slice(0, range);
}

/**
 * Number of x slots on the chart. Fixed for 20 / 50 (missing games leave the oldest side empty,
 * so the newest point always sits at the right edge); "all" uses one slot per game, at least 20.
 */
export function rpChartSlots(gameCount: number, range: RpRange): number {
    if (range === 'all') return Math.max(RP_CHART_MIN_SLOTS, gameCount);
    return range;
}

export function showRpDots(slots: number): boolean {
    return slots <= RP_CHART_MAX_DOT_SLOTS;
}
