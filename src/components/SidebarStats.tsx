import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { MatchHistory } from '../utils/match';
import { hasUsableMatchStats } from '../utils/match';
import {
    getAvgDamageColor,
    getAvgPlacementColor,
    getKdColor,
    getMatchDeaths,
    getRankColor,
    getRankTierColorFromRp,
    getRankTierNameFromRp,
    isKnownLegend,
    RANK_TIER_RP_FLOORS,
} from '../utils/helpers';
import { formatNumber } from '../utils/formatNumber';
import { RP_RANGES, rpChartSlots, showRpDots, sliceRpRange, type RpRange } from '../utils/rpRange';
import { fs, space, radius, c, controlH, segmentedGroup } from '../theme';

interface SidebarStatsProps {
    history: MatchHistory[];
    layout?: 'panel' | 'inline';
    /** Tighter cards for narrow side-by-side layouts */
    dense?: boolean;
    /** Season picker is on "Season": the RP chart's widest range is labeled Season instead of Split. */
    wholeSeason?: boolean;
    /**
     * all: RP chart + placement blocks + summary in one card (web shell).
     * chart: RP chart only (desktop profile row; history = season-filtered, all modes).
     * recent: placement blocks + summary as one horizontal card (desktop, above the match list; mode-filtered).
     */
    part?: 'all' | 'chart' | 'recent';
}

const RECENT_COUNT = 20;
const BLOCKS_PER_ROW = 10;
/** Below this own width the summary moves under full-width placement blocks (free view with ads rail). */
const STACKED_MAX_WIDTH = 560;
/** Recent strip: below this inner width the summary goes under the blocks (free view at 1080). */
const STRIP_SIDE_MIN_WIDTH = 680;

type SummaryView = {
    avgPlacement: string;
    kd: string;
    avgDamage: number;
};

const formatKd = (kills: number, deaths: number): string =>
    (deaths > 0 ? kills / deaths : kills).toFixed(2);

const isRankedMatch = (m: MatchHistory): boolean =>
    String((m as { mode?: string }).mode ?? '').toLowerCase().includes('ranked');

const matchKey = (m: MatchHistory): string | undefined => (m as { matchId?: string }).matchId;

const parsePlacement = (m: MatchHistory): number | null => {
    const raw = typeof m.placement === 'number' ? m.placement : parseInt(String(m.placement ?? ''), 10);
    return Number.isFinite(raw) && raw > 0 ? raw : null;
};

/** strip: recent-games strip under the view tabs — centered label over a larger value. */
const SummaryStat = ({ label, value, color = 'var(--color-text-primary)', dense, stacked = false, strip = false }: {
    label: string; value: string; color?: string; dense: boolean; stacked?: boolean; strip?: boolean;
}) => (
    <div style={{
        flex: 1,
        minHeight: 0,
        display: 'flex',
        ...(stacked ? { flexDirection: 'column' as const } : {}),
        alignItems: stacked && !strip ? 'flex-start' : 'center',
        justifyContent: stacked ? 'center' : 'space-between',
        gap: stacked ? space[1] : space[4],
        // strip: rows sized by the block rows next to them, so no vertical padding.
        padding: strip && !stacked ? '0 10px' : dense ? '4px 8px' : '6px 10px',
        lineHeight: strip ? 1.2 : undefined,
        // Next to / under the placement blocks: same corner as the blocks.
        borderRadius: stacked || strip ? radius.sm : radius.md,
        border: '1px solid var(--color-border)',
        background: c.surfaceTintRaised,
        boxSizing: 'border-box',
        minWidth: 0,
    }}>
        <span style={{ fontSize: dense ? fs.captionSm : fs.caption, fontWeight: 600, color: 'var(--color-text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {label}
        </span>
        <span style={{ fontSize: strip ? fs.title : dense ? fs.body : fs.titleSm, fontWeight: 'bold', color, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
            {value}
        </span>
    </div>
);

type RpPoint = { match: MatchHistory; rp: number };

/** RP after the game: GEP rank_score pinned on the match, else start RP + processed delta. */
const rpAfterMatch = (m: MatchHistory): number | null => {
    const x = m as { rankScore?: unknown; rpChange?: unknown; rpProcessed?: boolean; rank?: { startScore?: unknown } };
    const score = Number(x.rankScore);
    if (x.rankScore != null && Number.isFinite(score) && score > 0) return score;
    const start = Number(x.rank?.startScore);
    const delta = Number(x.rpChange);
    if (x.rpProcessed && Number.isFinite(start) && start > 0 && Number.isFinite(delta)) return start + delta;
    return null;
};

const GRID_STEPS = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000];

/** Axis label outside the plot's right edge. */
const axisLabelStyle: React.CSSProperties = {
    position: 'absolute', left: 'calc(100% + 4px)', top: 0, transform: 'translateY(-50%)',
    fontSize: fs.micro, fontWeight: 600, color: 'var(--color-text-faint)', whiteSpace: 'nowrap',
    fontVariantNumeric: 'tabular-nums', pointerEvents: 'none',
};

const rankNameOf = (m: MatchHistory): string | null => (m as { rank?: { name?: string } }).rank?.name ?? null;

/** Actual RP per ranked game, oldest → newest; line, dots and tier floors use tier colors. */
const RpChangeChart = ({ games, dense, slots, toggle }: { games: RpPoint[]; dense: boolean; slots: number; toggle?: React.ReactNode }) => {
    const { t } = useTranslation();
    const dots = showRpDots(slots);
    const values = games.map((g) => g.rp);
    const deltas = games.map((g, i) => {
        const d = Number((g.match as { rpChange?: unknown }).rpChange);
        if (Number.isFinite(d) && (g.match as { rpProcessed?: boolean }).rpProcessed) return d;
        return i > 0 ? g.rp - games[i - 1].rp : null;
    });
    const colors = games.map((g) => getRankTierColorFromRp(g.rp, rankNameOf(g.match)));
    // Fewer games than slots: pad the oldest side so the newest point always sits at the right edge.
    const padCount = Math.max(0, slots - values.length);
    const min = values.length ? Math.min(...values) : 0;
    const max = values.length ? Math.max(...values) : 0;
    const pad = Math.max(40, Math.round((max - min) * 0.15));
    const lo = Math.max(0, min - pad);
    const hi = max + pad;
    const xOf = (i: number) => ((padCount + i + 0.5) / slots) * 100;
    const yOf = (rp: number) => 100 - ((rp - lo) / (hi - lo)) * 100;
    const floors = RANK_TIER_RP_FLOORS.filter((f) => f.rp > lo && f.rp < hi);
    // ~4 horizontal grid lines on a round RP step; skip ones that would sit on a tier floor.
    const step = GRID_STEPS.find((s) => s >= (hi - lo) / 4) ?? GRID_STEPS[GRID_STEPS.length - 1];
    // ~14% of plot height ≈ one label line on the short sidebar chart.
    const tooClose = (v: number, other: number) => Math.abs(yOf(v) - yOf(other)) < 14;
    const gridLines: number[] = [];
    for (let v = Math.ceil(lo / step) * step; v < hi; v += step) {
        if (floors.some((f) => tooClose(v, f.rp))) continue;
        gridLines.push(v);
    }
    const latest = games[games.length - 1];
    const net = games.length > 1 ? latest.rp - games[0].rp : 0;
    const fmtDelta = (v: number) => (v > 0 ? `+${formatNumber(v)}` : formatNumber(v));
    const trendTitle = t('sidebarStats.rpTrendTitle', { count: games.length, defaultValue: 'RP · last {{count}} ranked' });

    // Min height keeps a ~100px plot when the row is short (free view, compact profile card);
    // premium rows are taller (plot ≥ 103px at 1080), so this never kicks in there.
    return (
        <div style={{ flex: 1, minHeight: dense ? 136 : 140, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            {/* Header row: current RP + net change (left), range toggle (right). The "RP · last N ranked"
                caption is the tooltip, since the toggle already says which range is shown. */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: space[4], marginBottom: 6, flexShrink: 0, minWidth: 0 }}>
                {latest ? (
                    <span
                        title={trendTitle}
                        style={{ display: 'inline-flex', gap: space[3], alignItems: 'baseline', minWidth: 0, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}
                    >
                        <span style={{ fontSize: fs.label, fontWeight: 'bold', color: colors[colors.length - 1] }}>
                            {formatNumber(latest.rp)} RP
                        </span>
                        {games.length > 1 ? (
                            <span style={{ fontSize: fs.caption, fontWeight: 700, color: net > 0 ? 'var(--color-success)' : net < 0 ? 'var(--color-danger)' : 'var(--color-text-faint)' }}>
                                {fmtDelta(net)}
                            </span>
                        ) : null}
                    </span>
                ) : (
                    <span style={{ fontSize: fs.caption, fontWeight: 600, color: 'var(--color-text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {trendTitle}
                    </span>
                )}
                {toggle}
            </div>
            {games.length === 0 ? (
                <div style={{
                    flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: fs.label, color: 'var(--color-text-faint)',
                    border: '1px dashed var(--color-border)', borderRadius: radius.md,
                }}>
                    {t('sidebarStats.rpNoRanked', { defaultValue: 'No ranked games with RP yet' })}
                </div>
            ) : (
                <div style={{
                    flex: 1,
                    minHeight: 0,
                    // Right gutter holds the RP axis labels.
                    padding: '10px 40px 10px 6px',
                    borderRadius: radius.md,
                    border: '1px solid var(--color-border)',
                    background: c.surfaceTint,
                    boxSizing: 'border-box',
                    display: 'flex',
                }}>
                    <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
                        {/* Round-step RP grid. */}
                        {gridLines.map((v) => (
                            <div key={`grid-${v}`} style={{ position: 'absolute', left: 0, right: 0, top: `${yOf(v)}%`, pointerEvents: 'none' }}>
                                <div style={{ borderTop: '1px solid color-mix(in srgb, var(--color-border) 70%, transparent)' }} />
                                <span style={axisLabelStyle}>{formatNumber(v)}</span>
                            </div>
                        ))}
                        {/* Tier floors inside the visible RP range. */}
                        {floors.map((f) => {
                            const color = getRankTierColorFromRp(f.rp);
                            return (
                                <div key={f.key} style={{ position: 'absolute', left: 0, right: 0, top: `${yOf(f.rp)}%`, pointerEvents: 'none' }}>
                                    <div style={{ borderTop: `1px dashed color-mix(in srgb, ${color} 55%, transparent)` }} />
                                    <span style={{
                                        position: 'absolute', left: 2, bottom: 1,
                                        fontSize: fs.micro, fontWeight: 700, color, opacity: 0.85, whiteSpace: 'nowrap',
                                    }}>
                                        {f.name} {formatNumber(f.rp)}
                                    </span>
                                </div>
                            );
                        })}
                        <svg
                            viewBox="0 0 100 100"
                            preserveAspectRatio="none"
                            aria-hidden
                            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}
                        >
                            {values.slice(1).map((v, j) => (
                                <line
                                    key={j}
                                    x1={xOf(j)} y1={yOf(values[j])}
                                    x2={xOf(j + 1)} y2={yOf(v)}
                                    stroke={colors[j + 1]}
                                    strokeWidth={2}
                                    strokeLinecap="round"
                                    vectorEffect="non-scaling-stroke"
                                />
                            ))}
                        </svg>
                        {games.map((g, i) => {
                            const color = colors[i];
                            const d = deltas[i];
                            const tier = getRankTierNameFromRp(g.rp, rankNameOf(g.match));
                            const isLast = i === games.length - 1;
                            return (
                                <div
                                    key={`${matchKey(g.match) ?? i}`}
                                    title={`${tier} · ${formatNumber(g.rp)} RP${d != null ? ` (${fmtDelta(d)})` : ''}`}
                                    style={{
                                        position: 'absolute',
                                        left: `${xOf(i)}%`,
                                        top: `${yOf(g.rp)}%`,
                                        width: 14,
                                        height: 14,
                                        transform: 'translate(-50%, -50%)',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        cursor: 'default',
                                    }}
                                >
                                    {/* Long ranges hide the per-game dots; the hover area and tooltip stay. */}
                                    {(dots || isLast) ? (
                                        <div style={{
                                            width: isLast ? 8 : 6, height: isLast ? 8 : 6, borderRadius: '50%',
                                            background: color, border: '1px solid var(--color-bg-card)', boxShadow: `0 0 4px ${color}`,
                                        }} />
                                    ) : null}
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
};

/** Gap between placement blocks; the stacked summary row uses the same grid gap so its edges line up. */
const blocksGap = (dense: boolean): string | number => (dense ? 3 : space[2]);

/** 20 placement blocks, 10 per row; newest game is the top-left block. */
const PlacementBlocks = ({ games, dense, stacked, cell }: { games: MatchHistory[]; dense: boolean; stacked: boolean; cell?: number }) => {
    const { t } = useTranslation();
    const slots = Array.from({ length: RECENT_COUNT }, (_, i) => games[i] ?? null);
    return (
        <div style={{
            display: 'grid',
            // cell (recent strip): fixed row height, columns share the width.
            gridTemplateColumns: `repeat(${BLOCKS_PER_ROW}, minmax(0, 1fr))`,
            gridTemplateRows: cell ? `repeat(2, ${cell}px)` : stacked ? 'repeat(2, auto)' : 'repeat(2, minmax(0, 1fr))',
            gap: blocksGap(dense),
            minWidth: 0,
            height: stacked || cell ? 'auto' : '100%',
        }}>
            {slots.map((m, i) => {
                if (!m) {
                    return (
                        <div key={`empty-${i}`} style={{
                            borderRadius: radius.sm,
                            border: '1px dashed var(--color-border)',
                            minHeight: dense ? 24 : 28,
                            // Stacked: square blocks filling their column, so the gap is the same across and down.
                            ...(stacked ? { aspectRatio: '1 / 1' } : {}),
                        }} />
                    );
                }
                const place = parsePlacement(m);
                const color = place != null ? getRankColor(place) : 'var(--color-text-faint)';
                const isWin = place === 1;
                return (
                    <div
                        key={`${matchKey(m) ?? i}`}
                        title={t('sidebarStats.placementBlockTip', {
                            n: i + 1,
                            place: place ?? '-',
                            kills: m.kills ?? 0,
                            damage: formatNumber(m.damage ?? 0),
                            defaultValue: '{{n}} games ago · #{{place}} · {{kills}} kills · {{damage}} dmg',
                        })}
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            minHeight: dense ? 24 : 28,
                            minWidth: 0,
                            borderRadius: radius.sm,
                            border: `1px solid color-mix(in srgb, ${color} ${isWin ? 70 : 35}%, transparent)`,
                            background: `color-mix(in srgb, ${color} ${isWin ? 28 : 12}%, transparent)`,
                            color,
                            // Number grows with the square block (recent strip), so big blocks don't look empty.
                            fontSize: cell ? (cell < 34 ? fs.label : cell < 48 ? fs.body : cell < 60 ? fs.titleSm : cell < 80 ? fs.titleLg : fs.heading) : dense ? fs.label : fs.body,
                            fontWeight: 800,
                            fontVariantNumeric: 'tabular-nums',
                            cursor: 'default',
                            overflow: 'hidden',
                            // Stacked: square blocks filling their column, so the gap is the same across and down.
                            ...(stacked ? { aspectRatio: '1 / 1' } : {}),
                        }}
                    >
                        {place ?? '-'}
                    </div>
                );
            })}
        </div>
    );
};

const SidebarStats: React.FC<SidebarStatsProps> = ({
    history,
    layout = 'panel',
    dense = false,
    wholeSeason = false,
    part = 'all',
}) => {
    const { t } = useTranslation();
    const isInline = layout === 'inline';
    const [rpRange, setRpRange] = useState<RpRange>(20);
    const [rootWidth, setRootWidth] = useState(0);
    const stacked = rootWidth > 0 && rootWidth < STACKED_MAX_WIDTH;
    const rootRef = useRef<HTMLDivElement>(null);

    const recentMatches = useMemo(
        () => history.filter(m => isKnownLegend(m.legend) && hasUsableMatchStats(m)).slice(0, RECENT_COUNT),
        [history],
    );

    /** Every ranked game with a known post-game RP in the given history (already split/season-filtered), newest first. */
    const allRpGames = useMemo(
        () => history
            .map((m) => ({ match: m, rp: rpAfterMatch(m) }))
            .filter((p): p is RpPoint => p.rp != null && isRankedMatch(p.match)),
        [history],
    );

    /** Ranked games with a known post-game RP, oldest → newest for the chart. */
    const rpGames = useMemo(
        () => sliceRpRange(allRpGames, rpRange).reverse(),
        [allRpGames, rpRange],
    );

    const summary = useMemo<SummaryView | null>(() => {
        const count = recentMatches.length;
        if (count === 0) return null;
        let kills = 0, deaths = 0, damage = 0, placement = 0;
        recentMatches.forEach((m) => {
            kills += m.kills ?? 0;
            deaths += getMatchDeaths(m);
            damage += m.damage ?? 0;
            placement += parsePlacement(m) ?? 20;
        });
        return {
            avgPlacement: (placement / count).toFixed(1),
            kd: formatKd(kills, deaths),
            avgDamage: Math.round(damage / count),
        };
    }, [recentMatches]);

    useEffect(() => {
        const el = rootRef.current;
        if (!el || typeof ResizeObserver === 'undefined') return;


        const observer = new ResizeObserver((entries) => {
            setRootWidth(Math.round(entries[0]?.contentRect.width ?? 0));
        });
        observer.observe(el);
        return () => observer.disconnect();
    }, [recentMatches.length, rpGames.length, summary, part]);

    if (part === 'recent' && recentMatches.length === 0) return null;

    if (part === 'all' && recentMatches.length === 0 && rpGames.length === 0 && !summary) {
        return (
            <div style={{
                fontSize: fs.label,
                height: isInline ? 'auto' : '100%',
                minHeight: isInline ? 120 : undefined,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--color-text-faint)',
                background: isInline ? 'transparent' : 'var(--color-bg-sub-header)',
                padding: isInline ? 16 : undefined,
            }}>
                {t('sidebarStats.noMatches')}
            </div>
        );
    }

    const gap = dense ? 6 : 8;

    if (part === 'recent') {
        const shortDamage = t('sidebarStats.avgDamageShort', { defaultValue: t('sidebarStats.avgDamage') });
        const card: React.CSSProperties = {
            width: '100%',
            boxSizing: 'border-box',
            padding: dense ? 10 : 12,
            minWidth: 0,
            borderRadius: radius.xl,
            border: '1px solid var(--color-border)',
            background: 'var(--color-bg-card)',
        };
        // Narrow strip (free view at the minimum window): square blocks over the full width, summary under
        // them on the same 10-column grid (3 / 3 / 4 columns), every gap 3px.
        if (rootWidth > 0 && rootWidth < STRIP_SIDE_MIN_WIDTH) {
            return (
                <div ref={rootRef} style={{ ...card, display: 'flex', flexDirection: 'column', gap: blocksGap(true) }}>
                    <PlacementBlocks games={recentMatches} dense stacked />
                    {summary ? (
                        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${BLOCKS_PER_ROW}, minmax(0, 1fr))`, gap: blocksGap(true), minWidth: 0 }}>
                            <div style={{ gridColumn: 'span 3', minWidth: 0, display: 'flex' }}>
                                <SummaryStat stacked dense label={t('sidebarStats.avgPlacement')} value={`#${summary.avgPlacement}`} color={getAvgPlacementColor(summary.avgPlacement)} />
                            </div>
                            <div style={{ gridColumn: 'span 3', minWidth: 0, display: 'flex' }}>
                                <SummaryStat stacked dense label={t('statistics.legends.kd', { defaultValue: 'K/D' })} value={summary.kd} color={getKdColor(summary.kd)} />
                            </div>
                            <div style={{ gridColumn: 'span 4', minWidth: 0, display: 'flex' }}>
                                <SummaryStat stacked dense label={shortDamage} value={formatNumber(summary.avgDamage)} color={getAvgDamageColor(summary.avgDamage)} />
                            </div>
                        </div>
                    ) : null}
                </div>
            );
        }
        // Wide strip: the blocks get the main share and the summary is a narrow column of three rows
        // (24% of the width, 170–280px) as tall as the two block rows. Blocks stay square: the row height
        // follows the block width, so wide windows get a taller strip rather than a wider summary.
        const summaryWidth = Math.round(Math.min(280, Math.max(170, rootWidth * 0.24)));
        const blockWidth = (rootWidth - summaryWidth - 12 - 9 * 3) / BLOCKS_PER_ROW;
        const rowHeight = Math.max(40, Math.floor(blockWidth));
        return (
            <div ref={rootRef} style={{ ...card, display: 'flex', alignItems: 'stretch', gap: space[6] }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                    <PlacementBlocks games={recentMatches} dense stacked={false} cell={rowHeight} />
                </div>
                {summary ? (
                    <div style={{ width: summaryWidth, flexShrink: 0, display: 'grid', gridTemplateRows: 'repeat(3, minmax(0, 1fr))', gap: blocksGap(true), height: rowHeight * 2 + 3 }}>
                        <SummaryStat strip dense={false} label={t('sidebarStats.avgPlacement')} value={`#${summary.avgPlacement}`} color={getAvgPlacementColor(summary.avgPlacement)} />
                        <SummaryStat strip dense={false} label={t('statistics.legends.kd', { defaultValue: 'K/D' })} value={summary.kd} color={getKdColor(summary.kd)} />
                        {/* Short label (en "Avg Dmg"); until the language pack has it, the existing label is used. */}
                        <SummaryStat strip dense={false} label={shortDamage} value={formatNumber(summary.avgDamage)} color={getAvgDamageColor(summary.avgDamage)} />
                    </div>
                ) : null}
            </div>
        );
    }
    /** RP range toggle (20 / 50 / split or season), shown on the chart header row. */
    const rangeToggle = allRpGames.length > 0 ? (
                    <div role="group" aria-label="RP" style={{ ...segmentedGroup, height: 'auto' }}>
                        {RP_RANGES.map((r) => {
                            const active = rpRange === r;
                            return (
                                <button
                                    key={String(r)}
                                    type="button"
                                    className="btn-tab"
                                    aria-pressed={rpRange === r}
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => setRpRange(r)}
                                    style={{ padding: '2px 10px', minHeight: controlH.xs, display: 'inline-flex', alignItems: 'center', fontSize: fs.caption, fontWeight: 'bold', border: 'none', borderRadius: radius.xs, cursor: 'pointer', background: active ? 'var(--color-bg-card-hover)' : 'transparent', color: active ? 'var(--color-text-primary)' : 'var(--color-text-faint)', outline: 'none', boxShadow: 'none', whiteSpace: 'nowrap', flexShrink: 0 }}
                                >
                                    {r === 'all'
                                        ? (wholeSeason ? t('seasonPicker.wholeSeason', { defaultValue: 'Season' }) : t('seasonPicker.splitGroup', { defaultValue: 'Split' }))
                                        : String(r)}
                                </button>
                            );
                        })}
                    </div>
            ) : null;

    return (
        <div ref={rootRef} style={{
            width: '100%',
            height: '100%',
            padding: isInline ? (dense ? '10px 8px' : '12px 12px 10px') : '12px 10px',
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
            gap,
            background: isInline ? 'transparent' : 'var(--color-bg-sub-header)',
            minHeight: 0,
        }}>
            {/* Rows 1–2: RP change per game; the range toggle sits on the chart's header row. */}
            <RpChangeChart games={rpGames} dense={dense} slots={rpChartSlots(rpGames.length, rpRange)} toggle={rangeToggle} />
            {/* Row 3 (part "all" only): placement blocks (cols 1–2) | summary stack (col 3). */}
            {part !== 'all' ? null : stacked ? (
                // Blocks and summary as one unit: the same gap between every row and column.
                <div style={{ display: 'flex', flexDirection: 'column', gap: blocksGap(dense), flexShrink: 0, minWidth: 0 }}>
                    <PlacementBlocks games={recentMatches} dense={dense} stacked />
                    {summary ? (
                        // Same 10-column grid and gap as the placement blocks, cells spanning 3 / 3 / 4
                        // columns, so the cell edges continue the gaps between the blocks above.
                        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${BLOCKS_PER_ROW}, minmax(0, 1fr))`, gap: blocksGap(dense), flexShrink: 0, minWidth: 0 }}>
                            <div style={{ gridColumn: 'span 3', minWidth: 0, display: 'flex' }}>
                                <SummaryStat stacked dense={dense} label={t('sidebarStats.avgPlacement')} value={`#${summary.avgPlacement}`} color={getAvgPlacementColor(summary.avgPlacement)} />
                            </div>
                            <div style={{ gridColumn: 'span 3', minWidth: 0, display: 'flex' }}>
                                <SummaryStat stacked dense={dense} label={t('statistics.legends.kd', { defaultValue: 'K/D' })} value={summary.kd} color={getKdColor(summary.kd)} />
                            </div>
                            <div style={{ gridColumn: 'span 4', minWidth: 0, display: 'flex' }}>
                                <SummaryStat stacked dense={dense} label={t('sidebarStats.avgDamage')} value={formatNumber(summary.avgDamage)} color={getAvgDamageColor(summary.avgDamage)} />
                            </div>
                        </div>
                    ) : null}
                </div>
            ) : (
            <div style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 1fr)',
                gap,
                flexShrink: 0,
                minWidth: 0,
            }}>
                <PlacementBlocks games={recentMatches} dense={dense} stacked={false} />
                <div style={{ display: 'flex', flexDirection: 'column', gap: dense ? 3 : space[2], minWidth: 0 }}>
                    {summary ? (
                        <>
                            <SummaryStat dense={dense} label={t('sidebarStats.avgPlacement')} value={`#${summary.avgPlacement}`} color={getAvgPlacementColor(summary.avgPlacement)} />
                            <SummaryStat dense={dense} label={t('statistics.legends.kd', { defaultValue: 'K/D' })} value={summary.kd} color={getKdColor(summary.kd)} />
                            <SummaryStat dense={dense} label={t('sidebarStats.avgDamage')} value={formatNumber(summary.avgDamage)} color={getAvgDamageColor(summary.avgDamage)} />
                        </>
                    ) : null}
                </div>
            </div>
            )}
        </div>
    );
};

export default SidebarStats;
