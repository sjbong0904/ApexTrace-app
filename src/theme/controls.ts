/**
 * Shared control styles, so controls that sit on one row line up (same height, same surface).
 * Segmented group = 1px border + 1px padding around controlH.sm (32px) buttons → controlH.group (36px).
 * The season <AppSelect sizeVariant="group"> uses the same height and surface.
 */
import type { CSSProperties } from 'react';
import { controlH, radius, space } from './tokens';

export const segmentedGroup: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: space[1],
    height: controlH.group,
    padding: 1,
    boxSizing: 'border-box',
    background: 'var(--color-bg-deep)',
    border: '1px solid var(--color-border)',
    borderRadius: radius.sm,
    flexShrink: 0,
};
