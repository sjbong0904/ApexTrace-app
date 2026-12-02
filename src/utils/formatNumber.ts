/**
 * Single place for on-screen number formatting (UI, share card, tooltips).
 * Product rule: no thousands separator anywhere (1315, not 1,315).
 * Decimal point is always '.', up to 3 fraction digits (same rounding as the old toLocaleString calls).
 */
const NUMBER_FORMAT = new Intl.NumberFormat('en-US', {
    useGrouping: false,
    maximumFractionDigits: 3,
});

export function formatNumber(value: number): string {
    if (Object.is(value, -0)) return '0';
    return NUMBER_FORMAT.format(value);
}
