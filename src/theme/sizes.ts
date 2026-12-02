/**
 * Size presets: font sizes, spacing steps, corner radii and control paddings as one value set.
 * ThemeProvider writes the active preset to :root as CSS variables (same path as color themes),
 * and index.css carries the default values for the first paint.
 *
 * Phase 3 of the UI overhaul (docs/DESIGN-TOKENS.md): every value equals what the code used before,
 * so moving a literal to a token changes nothing on screen. Phase 4 changes values here only.
 * Adding a preset (e.g. 'large', 'compact') later = one more SizePreset in ALL_SIZE_PRESETS.
 */

export interface SizeTokens {
    fontSize: {
        /** 8 · chart ticks, tier-floor labels */
        micro: number;
        /** 9 · PRO badges, comparison bar ticks, dense summary labels */
        captionSm: number;
        /** 10 · small labels, uppercase sub-titles, match row labels */
        caption: number;
        /** 11 · controls (pills, segmented), short labels, badges */
        label: number;
        /** 12 · small body text */
        bodySm: number;
        /** 13 · body text, tabs */
        body: number;
        /** 14 · emphasized body, card values */
        bodyLg: number;
        /** 15 · small titles, summary numbers */
        titleSm: number;
        /** 16 · titles, match row values */
        title: number;
        /** 18 · dialog titles */
        titleLg: number;
        /** 22 · section titles, big numbers */
        heading: number;
        /** 24 · largest text (tier grade) */
        display: number;
    };
    /** Spacing steps 1–9 (gap and control padding). */
    space: [number, number, number, number, number, number, number, number, number];
    radius: { xs: number; sm: number; md: number; lg: number; xl: number; full: number };
}

export interface SizePreset {
    id: 'default';
    tokens: SizeTokens;
}

export const defaultSizes: SizePreset = {
    id: 'default',
    tokens: {
        fontSize: {
            micro: 8,
            captionSm: 9,
            caption: 10,
            label: 11,
            bodySm: 12,
            body: 13,
            bodyLg: 14,
            titleSm: 15,
            title: 16,
            titleLg: 18,
            heading: 22,
            display: 24,
        },
        space: [2, 4, 6, 8, 10, 12, 16, 20, 24],
        radius: { xs: 4, sm: 6, md: 8, lg: 10, xl: 12, full: 999 },
    },
};

export const ALL_SIZE_PRESETS: SizePreset[] = [defaultSizes];

const kebab = (key: string): string => key.replace(/([A-Z])/g, '-$1').toLowerCase();

/** CSS variable name → value for one preset (what ThemeProvider and index.css must agree on). */
export function sizeCssVariables(tokens: SizeTokens): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(tokens.fontSize)) out[`--font-size-${kebab(k)}`] = `${v}px`;
    tokens.space.forEach((v, i) => { out[`--space-${i + 1}`] = `${v}px`; });
    for (const [k, v] of Object.entries(tokens.radius)) out[`--radius-${kebab(k)}`] = `${v}px`;
    return out;
}
