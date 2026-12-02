import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { defaultSizes, sizeCssVariables } from '../../theme/sizes';
import { controlH, fs, fsPx, radius, space } from '../../theme/tokens';
import { darkTheme, lightTheme } from '../../theme/themes';
import { c } from '../../theme/vars';

const indexCss = readFileSync(join(__dirname, '..', '..', 'index.css'), 'utf8');
const rootBlock = indexCss.slice(indexCss.indexOf(':root {'), indexCss.indexOf('}', indexCss.indexOf(':root {')));

describe('size tokens', () => {
    it('index.css first-paint defaults equal the default preset', () => {
        const vars = sizeCssVariables(defaultSizes.tokens);
        for (const [name, value] of Object.entries(vars)) {
            const m = rootBlock.match(new RegExp(`${name}:\\s*([^;]+);`));
            expect(m?.[1].trim(), name).toBe(value);
        }
    });

    it('keeps the phase-4 values (larger small text, control minimum heights)', () => {
        expect(defaultSizes.tokens.fontSize).toEqual({
            micro: 9, captionSm: 11, caption: 11, label: 12, bodySm: 12, body: 13,
            bodyLg: 14, titleSm: 15, title: 16, titleLg: 18, heading: 22, display: 24,
        });
        expect(defaultSizes.tokens.space).toEqual([2, 4, 6, 8, 10, 12, 16, 20, 24]);
        expect(defaultSizes.tokens.radius).toEqual({ xs: 4, sm: 6, md: 8, lg: 10, xl: 12, full: 999 });
        expect(defaultSizes.tokens.controlH).toEqual({ xs: 24, sm: 32, icon: 28, group: 36 });
    });

    it('no text below 9px, controls at least 24px', () => {
        expect(Math.min(...Object.values(defaultSizes.tokens.fontSize))).toBeGreaterThanOrEqual(9);
        expect(Math.min(...Object.values(defaultSizes.tokens.controlH))).toBeGreaterThanOrEqual(24);
    });

    it('phase-3 color variables: dark theme equals index.css fallbacks, light keeps white text', () => {
        const kebab = (k: string) => k.replace(/([A-Z])/g, '-$1').toLowerCase();
        const norm = (v: string) => v.replace(/\s+/g, '');
        for (const key of ['textOnColor', 'overlay', 'surfaceTint', 'surfaceTintRaised'] as const) {
            const m = rootBlock.match(new RegExp(`--color-${kebab(key)}:\\s*([^;]+);`));
            expect(norm(m?.[1] ?? ''), key).toBe(norm(darkTheme.colors[key]));
        }
        expect(lightTheme.colors.textOnColor).toBe('#ffffff');
        expect(c.surfaceTint).toBe('var(--color-surface-tint)');
    });

    it('references map to the matching CSS variables', () => {
        expect(fs.captionSm).toBe('var(--font-size-caption-sm)');
        expect(fs.titleLg).toBe('var(--font-size-title-lg)');
        expect(space[1]).toBe('var(--space-1)');
        expect(space[9]).toBe('var(--space-9)');
        expect(radius.full).toBe('var(--radius-full)');
        expect(controlH.sm).toBe('var(--control-h-sm)');
        expect(fsPx.captionSm).toBe(11);
    });
});
