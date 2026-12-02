/**
 * Type-safe references to the size tokens (see sizes.ts, docs/DESIGN-TOKENS.md).
 *
 *   import { fs, space, radius } from '../theme';
 *   <div style={{ fontSize: fs.caption, gap: space[4], borderRadius: radius.md }} />
 *
 * CSS variables do NOT work where the value is not CSS: SVG presentation attributes
 * (Recharts `tick={{ fontSize }}`), canvas `ctx.font`, or arithmetic. Use `fsPx` there — the
 * active preset's number — and note that it does not follow a preset switch until re-render.
 */
import { defaultSizes, type SizeTokens } from './sizes';

type FontKey = keyof SizeTokens['fontSize'];
type RadiusKey = keyof SizeTokens['radius'];

const kebab = (key: string): string => key.replace(/([A-Z])/g, '-$1').toLowerCase();

export const fs = Object.fromEntries(
    Object.keys(defaultSizes.tokens.fontSize).map((k) => [k, `var(--font-size-${kebab(k)})`]),
) as Record<FontKey, string>;

/** space[1] … space[9]; index 0 is unused so the step number matches --space-N. */
export const space = [
    '0px',
    ...defaultSizes.tokens.space.map((_, i) => `var(--space-${i + 1})`),
] as readonly string[];

export const radius = Object.fromEntries(
    Object.keys(defaultSizes.tokens.radius).map((k) => [k, `var(--radius-${kebab(k)})`]),
) as Record<RadiusKey, string>;

type ControlKey = keyof SizeTokens['controlH'];

/** Minimum control heights: use as `minHeight: controlH.sm`. */
export const controlH = Object.fromEntries(
    Object.keys(defaultSizes.tokens.controlH).map((k) => [k, `var(--control-h-${kebab(k)})`]),
) as Record<ControlKey, string>;

/** Numeric font sizes for non-CSS places (SVG attributes, canvas). Default preset. */
export const fsPx: Readonly<Record<FontKey, number>> = defaultSizes.tokens.fontSize;
