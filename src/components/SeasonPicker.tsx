import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import AppSelect from './AppSelect';
import type { SeasonBoundary } from '../utils/seasons';
import { findSeasonGroup, groupSeasons, splitNumberOf } from '../utils/seasonGroups';
import { fs, space, radius, controlH, segmentedGroup } from '../theme';

interface SeasonPickerProps {
    seasons: SeasonBoundary[];
    /** Selected split row id (the anchor; stays a split even in whole-season mode). */
    selectedSeasonId: number;
    wholeSeason: boolean;
    onChange: (next: { seasonId: number; wholeSeason: boolean }) => void;
    compact?: boolean;
    /** Fill the parent's width: the season select takes the free space, split buttons stay on the right. */
    fill?: boolean;
}

/** Seasons normally have two splits; slots always show at least Split 1 / Split 2. */
const MIN_SPLIT_SLOTS = 2;

/**
 * Season dropdown (one entry per season, splits grouped), then Split 1 / Split 2 / Season buttons.
 * The buttons are always shown; a split that hasn't started (or isn't listed) is disabled.
 * Season is always available (on a one-split season it covers the same games as that split,
 * but also turns on the account-level season card in Statistics).
 */
const SeasonPicker = ({ seasons, selectedSeasonId, wholeSeason, onChange, compact = false, fill = false }: SeasonPickerProps) => {
    const { t } = useTranslation();
    const groups = useMemo(() => groupSeasons(seasons), [seasons]);
    const group = findSeasonGroup(groups, selectedSeasonId);
    const wholeActive = wholeSeason;

    /** Split slots by number: listed splits plus empty (disabled) slots up to Split 2. */
    const slots = useMemo(() => {
        const byNumber = new Map<number, SeasonBoundary>();
        group?.splits.forEach((s) => byNumber.set(splitNumberOf(group, s.id), s));
        const maxNumber = Math.max(MIN_SPLIT_SLOTS, ...byNumber.keys());
        return Array.from({ length: maxNumber }, (_, i) => ({ number: i + 1, split: byNumber.get(i + 1) ?? null }));
    }, [group]);

    const seasonLabel = (g: (typeof groups)[number]) => (
        g.seasonNumber != null
            ? t('seasonPicker.season', { season: g.seasonNumber, defaultValue: 'Season {{season}}' })
            : g.splits[0]?.name ?? ''
    );

    const pill = (active: boolean, disabled: boolean): React.CSSProperties => ({
        padding: compact ? '6px 10px' : '6px 12px', minHeight: controlH.sm, display: 'inline-flex', alignItems: 'center', fontSize: fs.label, fontWeight: 'bold',
        border: 'none', borderRadius: radius.xs, cursor: disabled ? 'not-allowed' : 'pointer',
        background: active ? 'var(--color-bg-card-hover)' : 'transparent',
        color: active ? 'var(--color-text-primary)' : 'var(--color-text-faint)',
        opacity: disabled ? 0.35 : 1,
        outline: 'none', boxShadow: 'none', whiteSpace: 'nowrap', flexShrink: 0,
    });

    return (
        <div style={fill
            ? { display: 'flex', alignItems: 'center', gap: compact ? space[4] : space[5], width: '100%', minWidth: 0 }
            : { display: 'flex', alignItems: 'center', gap: compact ? space[4] : space[5], flexShrink: 0, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            <AppSelect
                sizeVariant="group"
                wrapStyle={fill ? { flex: 1, minWidth: 0 } : undefined}
                value={group?.key ?? ''}
                onChange={(e) => {
                    const next = groups.find((g) => g.key === e.target.value);
                    const latest = next?.splits[next.splits.length - 1];
                    if (latest) onChange({ seasonId: latest.id, wholeSeason });
                }}
            >
                {groups.map((g) => (
                    <option key={g.key} value={g.key}>{seasonLabel(g)}</option>
                ))}
            </AppSelect>
            <div role="group" aria-label={t('seasonPicker.splitGroup', { defaultValue: 'Split' })} style={segmentedGroup}>
                {slots.map(({ number, split }) => {
                    const disabled = !split;
                    const active = !disabled && !wholeActive && split.id === selectedSeasonId;
                    return (
                        <button
                            key={number}
                            type="button"
                            className="btn-tab"
                            aria-pressed={active}
                            disabled={disabled}
                            title={disabled ? t('seasonPicker.splitUnavailable', { defaultValue: 'Not started yet' }) : undefined}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => { if (split) onChange({ seasonId: split.id, wholeSeason: false }); }}
                            style={pill(active, disabled)}
                        >
                            {t('seasonPicker.split', { split: number, defaultValue: 'Split {{split}}' })}
                        </button>
                    );
                })}
                <button
                    type="button"
                    className="btn-tab"
                    aria-pressed={wholeActive}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onChange({ seasonId: selectedSeasonId, wholeSeason: true })}
                    style={pill(wholeActive, false)}
                >
                    {t('seasonPicker.wholeSeason', { defaultValue: 'Season' })}
                </button>
            </div>
        </div>
    );
};

export default SeasonPicker;
