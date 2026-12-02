/**
 * Size presets: font sizes, spacing steps, corner radii and control paddings as one value set.
 * ThemeProvider writes the active preset to :root as CSS variables (same path as color themes),
 * and index.css carries the default values for the first paint.
 *
 * Phase 3 of the UI overhaul (docs/DESIGN-TOKENS.md) moved the literals here unchanged; phase 4
 * raised the small text (micro 9, caption 11, label 12) and added control minimum heights.
 * Adding a preset (e.g. 'large', 'compact') later = one more SizePreset in ALL_SIZE_PRESETS.
 */

export interface SizeTokens {
    fontSize: {
        /** 9 · chart ticks, tier-floor labels */
        micro: number;
        /** 11 · PRO badges, comparison bar ticks, dense summary labels (same as caption since phase 4) */
        captionSm: number;
        /** 11 · small labels, uppercase sub-titles, match row labels */
        caption: number;
        /** 12 · controls (pills, segmented), short labels, badges */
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
    /**
     * Minimum control heights (click area). xs: mini toggles next to text (RP range);
     * sm: pills / segmented buttons / tabs; icon: icon-only buttons (refresh);
     * group: a segmented group or select sitting in a control row (sm button + 1px border + 1px padding).
     */
    controlH: { xs: number; sm: number; icon: number; group: number };
}

export interface SizePreset {
    id: 'default';
    tokens: SizeTokens;
}

export const defaultSizes: SizePreset = {
    id: 'default',
    tokens: {
        fontSize: {
            micro: 9,
            captionSm: 11,
            caption: 11,
            label: 12,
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
        controlH: { xs: 24, sm: 32, icon: 28, group: 36 },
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
    for (const [k, v] of Object.entries(tokens.controlH)) out[`--control-h-${kebab(k)}`] = `${v}px`;
    return out;
}
