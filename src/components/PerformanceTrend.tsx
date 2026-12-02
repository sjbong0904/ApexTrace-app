import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { Match } from '../types';
import { hasUsableMatchStats } from '../utils/match';
import { getRankColor } from '../utils/helpers';
import { fs, radius } from '../theme';

const PerformanceTrend = ({ history, embedded = false }: { history: Match[]; embedded?: boolean }) => {
    const { t } = useTranslation();

    const data = useMemo(
        () => history.filter((m) => hasUsableMatchStats(m)).slice(0, 20).reverse(),
        [history],
    );

    const width = 600;
    const height = embedded ? 88 : 120;
    const paddingY = embedded ? 20 : 25;
    const paddingX = 30;
    const maxRank = 20;

    const animationTriggerKey = useMemo(() => {
        if (data.length === 0) return 'empty';
        const first = data[0].matchId || data[0].startTime;
        const last = data[data.length - 1].matchId || data[data.length - 1].startTime;
        return `${first}-${last}-${data.length}`;
    }, [data]);

    const getX = (index: number) =>
        paddingX + (index / 19) * (width - paddingX * 2);

    const getXPercent = (index: number) => (getX(index) / width) * 100;

    const getY = (rank: number) => {
        const safeRank = Math.min(Math.max(rank, 1), maxRank);
        return paddingY + ((safeRank - 1) / (maxRank - 1)) * (height - paddingY * 2);
    };

    if (data.length === 0) {
        return (
            <div style={{
                width: '100%',
                height: embedded ? 72 : 100,
                borderRadius: embedded ? 0 : radius.md,
                background: embedded ? 'transparent' : 'var(--color-bg-card)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--color-text-subtle)',
                fontSize: fs.bodySm,
            }}>
                {t('performanceTrend.noData', 'No match data available')}
            </div>
        );
    }

    const coordinates = data.map((match, i) => {
        let rank = 20;
        if (match.placement && match.placement !== '-') {
            rank = typeof match.placement === 'string' ? parseInt(match.placement) : match.placement;
        }
        return { x: getX(i), y: getY(rank) };
    });

    const strokePathData = coordinates.map((pt, i) =>
        i === 0 ? `M ${pt.x},${pt.y}` : `L ${pt.x},${pt.y}`
    ).join(' ');

    const fillAreaPathData = `
        M ${coordinates.map(pt => `${pt.x},${pt.y}`).join(' ')} 
        L ${getX(data.length - 1)},${height} 
        L ${getX(0)},${height} 
        Z
    `;

    return (
        <div style={{ width: '100%', padding: embedded ? 0 : '10px 0' }}>
            <h3 style={{
                marginTop: 0,
                marginBottom: embedded ? 6 : 10,
                color: 'var(--color-text-secondary)',
                fontSize: embedded ? fs.bodySm : fs.titleLg,
                fontWeight: embedded ? 600 : 'bold',
                letterSpacing: embedded ? '0.02em' : undefined,
            }}>
                {t('performanceTrend.title', 'Performance Trend')}
                <span style={{ fontSize: embedded ? fs.caption : fs.bodySm, color: 'var(--color-text-faint)', fontWeight: 'normal', marginLeft: 8 }}>
                    {t('performanceTrend.subtitle', '(Old → Recent)')}
                </span>
            </h3>

            <div style={{
                width: '100%',
                height: embedded ? 88 : 120,
                background: embedded ? 'rgba(255,255,255,0.02)' : 'var(--color-bg-card)',
                borderRadius: radius.md,
                position: 'relative',
                border: '1px solid var(--color-border)',
                overflow: 'visible',
            }}>
                <div style={{ position: 'absolute', top: `${paddingY}px`, left: '10px', right: '10px', borderTop: '1px dashed var(--color-border-light)', height: '1px' }} />
                <div style={{ position: 'absolute', top: '50%', left: '10px', right: '10px', borderTop: '1px dashed var(--color-border)', height: '1px' }} />
                <div style={{ position: 'absolute', bottom: `${paddingY}px`, left: '10px', right: '10px', borderTop: '1px dashed var(--color-border-light)', height: '1px' }} />

                <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" style={{ width: '100%', height: '100%', position: 'absolute', top: 0, left: 0 }}>
                    <defs>
                        <linearGradient id="chartGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="var(--color-text-muted)" stopOpacity="0.25" />
                            <stop offset="100%" stopColor="var(--color-text-muted)" stopOpacity="0" />
                        </linearGradient>
                    </defs>
                    {data.length > 1 && (
                        <>
                            <path d={fillAreaPathData} fill="url(#chartGradient)" stroke="none" />
                            <path
                                key={animationTriggerKey}
                                d={strokePathData}
                                fill="none"
                                stroke="var(--color-text-muted)"
                                strokeOpacity="0.6"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                className="path-draw-animation apex-glow-line"
                            />
                        </>
                    )}
                </svg>

                <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
                    {data.map((match, i) => {
                        let rank = 20;
                        if (match.placement && match.placement !== '-') {
                            rank = typeof match.placement === 'string' ? parseInt(match.placement) : match.placement;
                        }
                        const isWin = rank === 1;
                        const pointColor = getRankColor(rank);

                        const left = getXPercent(i);
                        const top = getY(rank);

                        return (
                            <div
                                key={i}
                                style={{ position: 'absolute', left: `${left}%`, top: `${top}px`, transform: 'translate(-50%, -50%)', width: '20px', height: '20px', display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'auto', cursor: 'default' }}
                                title={`#${rank} Place (${match.kills} Kills)`}
                            >
                                <div style={{ width: isWin ? '8px' : '6px', height: isWin ? '8px' : '6px', background: pointColor, boxShadow: `0 0 4px ${pointColor}, 0 0 7px ${pointColor}`, borderRadius: '50%', border: '1px solid var(--color-bg-card)' }} />
                                <div style={{ position: 'absolute', top: '-10px', color: 'var(--color-text-dim)', fontSize: fs.label, fontWeight: 'bold', textShadow: '0 1px 2px color-mix(in srgb, var(--color-bg-deep) 80%, transparent)', whiteSpace: 'nowrap' }}>
                                    {rank}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
};

export default PerformanceTrend;
