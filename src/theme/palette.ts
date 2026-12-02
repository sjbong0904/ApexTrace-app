/**
 * Fixed colors that must NOT follow the light/dark theme (docs/DESIGN-TOKENS.md §5.2).
 * Game-specific palettes (legends, ammo, tiers, playstyles) stay in their own utils modules;
 * this file holds the UI ones that used to be inline literals.
 */

/** Statistics chart series (bars, lines, hover tooltip). */
export const CHART_COLORS = {
    assists: '#f1c40f',
    damage: '#ffa502',
} as const;

/** Favorite star when active (sidebar profile card). */
export const FAVORITE_STAR = '#f1c40f';
