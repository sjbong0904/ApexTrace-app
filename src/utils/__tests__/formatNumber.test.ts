import { describe, expect, it } from 'vitest';
import { formatNumber } from '../formatNumber';

describe('formatNumber', () => {
    it.each([
        [0, '0'],
        [-0, '0'],
        [7, '7'],
        [999, '999'],
        [1315, '1315'],
        [15000, '15000'],
        [1234567, '1234567'],
        [-1315, '-1315'],
        [-42, '-42'],
        [12.5, '12.5'],
        [1234.5678, '1234.568'],
        [0.1 + 0.2, '0.3'],
    ])('formats %s as %s', (input, expected) => {
        expect(formatNumber(input)).toBe(expected);
    });

    it('never inserts a thousands separator', () => {
        for (const n of [1000, 10000, 100000, 1000000, 99999999]) {
            expect(formatNumber(n)).toBe(String(n));
        }
    });
});
