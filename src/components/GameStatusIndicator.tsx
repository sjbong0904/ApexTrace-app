import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    collectGepGroupedIssues,
    collectOtherGepIssues,
    fetchGepStatus,
    GEP_STATUS_REFRESH_MS,
    getGepGroupImpactKey,
    getGepGroupLabelKey,
    type GepGroupedIssue,
    type GepStatusResponse,
} from '../utils/gepStatus';
import { fs, space, radius } from '../theme';

const getOverallStatusInfo = (state: number, t: (key: string, options?: { defaultValue?: string }) => string) => {
    switch (state) {
        case 1:
            return {
                color: 'var(--color-success)',
                shadow: '0 0 10px var(--color-success)',
                title: t('gameStatus.overall.goodTitle', { defaultValue: 'Event Status: Normal' }),
                summary: t('gameStatus.overall.goodSummary', {
                    defaultValue: 'Game events ApexTrace uses are currently reported as healthy.',
                }),
            };
        case 2:
            return {
                color: 'var(--color-rank-first)',
                shadow: '0 0 10px var(--color-rank-first)',
                title: t('gameStatus.overall.partialTitle', { defaultValue: 'Event Status: Partial Outage' }),
                summary: t('gameStatus.overall.partialSummary', {
                    defaultValue: 'Some game events are degraded. Match recording may be incomplete.',
                }),
            };
        case 3:
            return {
                color: 'var(--color-accent)',
                shadow: '0 0 10px var(--color-accent)',
                title: t('gameStatus.overall.unavailableTitle', { defaultValue: 'Event Status: Unavailable' }),
                summary: t('gameStatus.overall.unavailableSummary', {
                    defaultValue: 'Many game events are down. Several match stats may not be recorded.',
                }),
            };
        default:
            return {
                color: 'var(--color-rank-other)',
                shadow: 'none',
                title: t('gameStatus.overall.unknownTitle', { defaultValue: 'Event Status: Unknown' }),
                summary: t('gameStatus.overall.unknownSummary', {
                    defaultValue: 'Could not load the latest game event health report.',
                }),
            };
    }
};

const getIssueStatusLabel = (state: number, t: (key: string, options?: { defaultValue?: string }) => string) => {
    if (state >= 3) return t('gameStatus.severity.red', { defaultValue: 'Unavailable' });
    if (state >= 2) return t('gameStatus.severity.yellow', { defaultValue: 'Partial' });
    return t('gameStatus.severity.green', { defaultValue: 'Healthy' });
};

const GameStatusIndicator: React.FC = () => {
    const { t } = useTranslation();
    const rootRef = useRef<HTMLDivElement>(null);
    const [open, setOpen] = useState(false);
    const [loading, setLoading] = useState(true);
    const [statusData, setStatusData] = useState<GepStatusResponse | null>(null);
    const [lastUpdated, setLastUpdated] = useState<number | null>(null);

    const applyStatus = useCallback((data: GepStatusResponse | null) => {
        setStatusData(data);
        setLastUpdated(Date.now());
        setLoading(false);
    }, []);

    const refreshStatus = useCallback(async () => {
        setLoading(true);
        applyStatus(await fetchGepStatus());
    }, [applyStatus]);

    useEffect(() => {
        // `loading` already starts true, so the first load skips the spinner reset.
        void fetchGepStatus().then(applyStatus);
        const interval = window.setInterval(refreshStatus, GEP_STATUS_REFRESH_MS);
        return () => window.clearInterval(interval);
    }, [refreshStatus, applyStatus]);

    useEffect(() => {
        if (!open) return;

        const handlePointerDown = (event: MouseEvent) => {
            if (!rootRef.current?.contains(event.target as Node)) {
                setOpen(false);
            }
        };

        document.addEventListener('mousedown', handlePointerDown);
        return () => document.removeEventListener('mousedown', handlePointerDown);
    }, [open]);

    // Pause ads while the GEP dropdown can cover the rail (OW ads policy).
    useEffect(() => {
        window.dispatchEvent(new CustomEvent('apex-ads-cover', { detail: open }));
        return () => {
            if (open) {
                window.dispatchEvent(new CustomEvent('apex-ads-cover', { detail: false }));
            }
        };
    }, [open]);

    const overallState = statusData?.state ?? 0;
    const info = getOverallStatusInfo(overallState, t);
    const groupedIssues = useMemo(
        () => (statusData ? collectGepGroupedIssues(statusData) : []),
        [statusData],
    );
    const otherIssues = useMemo(
        () => (statusData ? collectOtherGepIssues(statusData) : []),
        [statusData],
    );

    const renderGroup = (group: GepGroupedIssue) => {
        const label = t(getGepGroupLabelKey(group.id), { defaultValue: group.id });
        const impact = t(getGepGroupImpactKey(group.id), { defaultValue: '' });
        const severityColor = group.state >= 3 ? 'var(--color-danger)' : 'var(--color-warning)';

        return (
            <div
                key={group.id}
                style={{
                    padding: '10px 12px',
                    borderRadius: radius.md,
                    background: 'var(--color-bg-sub-header)',
                    border: '1px solid var(--color-border-light)',
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: space[4] }}>
                    <span style={{ fontWeight: 700, fontSize: fs.bodySm, color: 'var(--color-text-secondary)' }}>
                        {label}
                    </span>
                    <span style={{ fontSize: fs.caption, fontWeight: 700, color: severityColor, whiteSpace: 'nowrap' }}>
                        {getIssueStatusLabel(group.state, t)}
                    </span>
                </div>
                {impact && (
                    <div style={{ marginTop: '6px', fontSize: fs.label, lineHeight: 1.45, color: 'var(--color-text-muted)' }}>
                        {impact}
                    </div>
                )}
            </div>
        );
    };

    return (
        <div ref={rootRef} style={{ position: 'relative' }}>
            <button
                type="button"
                aria-label={info.title}
                aria-expanded={open}
                onClick={() => setOpen((prev) => !prev)}
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    padding: 0,
                    border: 'none',
                    background: 'transparent',
                    cursor: 'pointer',
                }}
            >
                <span
                    style={{
                        width: '10px',
                        height: '10px',
                        borderRadius: '50%',
                        backgroundColor: info.color,
                        boxShadow: info.shadow,
                        flexShrink: 0,
                        transition: 'all 0.3s ease',
                    }}
                />
            </button>

            {open && (
                <div
                    style={{
                        position: 'absolute',
                        top: 'calc(100% + 10px)',
                        right: 0,
                        width: '320px',
                        maxHeight: '420px',
                        overflowY: 'auto',
                        background: 'var(--color-bg-card)',
                        border: '1px solid var(--color-border)',
                        borderRadius: radius.xl,
                        boxShadow: '0 12px 32px rgba(0,0,0,0.35)',
                        zIndex: 2000,
                        padding: '14px',
                    }}
                >
                    <div style={{ marginBottom: '12px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: space[4], marginBottom: '6px' }}>
                            <span
                                style={{
                                    width: '10px',
                                    height: '10px',
                                    borderRadius: '50%',
                                    backgroundColor: info.color,
                                    boxShadow: info.shadow,
                                    flexShrink: 0,
                                }}
                            />
                            <span style={{ fontSize: fs.body, fontWeight: 700, color: 'var(--color-text-primary)' }}>
                                {info.title}
                            </span>
                        </div>
                        <div style={{ fontSize: fs.label, lineHeight: 1.5, color: 'var(--color-text-muted)' }}>
                            {loading
                                ? t('gameStatus.panel.loading', { defaultValue: 'Loading game event health report...' })
                                : info.summary}
                        </div>
                    </div>

                    {!loading && groupedIssues.length > 0 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: space[4], marginBottom: '12px' }}>
                            <div style={{ fontSize: fs.label, fontWeight: 700, color: 'var(--color-text-dim)' }}>
                                {t('gameStatus.panel.affectedTitle', { defaultValue: 'Recording impact in ApexTrace' })}
                            </div>
                            {groupedIssues.map(renderGroup)}
                        </div>
                    )}

                    {!loading && groupedIssues.length === 0 && overallState <= 1 && (
                        <div
                            style={{
                                padding: '10px 12px',
                                borderRadius: radius.md,
                                background: 'var(--color-bg-sub-header)',
                                fontSize: fs.label,
                                color: 'var(--color-text-muted)',
                                marginBottom: '12px',
                            }}
                        >
                            {t('gameStatus.panel.allTrackedGood', {
                                defaultValue: 'All tracked game events are currently healthy.',
                            })}
                        </div>
                    )}

                    {!loading && otherIssues.length > 0 && (
                        <div style={{ marginBottom: '12px' }}>
                            <div style={{ fontSize: fs.label, fontWeight: 700, color: 'var(--color-text-dim)', marginBottom: '6px' }}>
                                {t('gameStatus.panel.otherIssuesTitle', {
                                    count: otherIssues.length,
                                    defaultValue: `Other affected events (${otherIssues.length})`,
                                })}
                            </div>
                            <div style={{ fontSize: fs.label, color: 'var(--color-text-muted)', lineHeight: 1.45 }}>
                                {otherIssues.map((issue) => issue.keyName).join(', ')}
                            </div>
                        </div>
                    )}

                    {!loading && !statusData && (
                        <div style={{ fontSize: fs.label, color: 'var(--color-text-muted)', marginBottom: '12px' }}>
                            {t('gameStatus.panel.fetchFailed', {
                                defaultValue: 'Failed to fetch the game event status report.',
                            })}
                        </div>
                    )}

                    <div
                        style={{
                            padding: '10px 12px',
                            borderRadius: radius.md,
                            background: 'rgba(241, 196, 15, 0.08)',
                            border: '1px solid rgba(241, 196, 15, 0.25)',
                            fontSize: fs.label,
                            lineHeight: 1.45,
                            color: 'var(--color-text-muted)',
                            marginBottom: '12px',
                        }}
                    >
                        {t('gameStatus.panel.obituariesTip', {
                            defaultValue: 'For full combat / kill feed recording, set Apex Settings → Obituaries to On.',
                        })}
                    </div>

                    <div
                        style={{
                            borderTop: '1px solid var(--color-border-light)',
                            paddingTop: '10px',
                            fontSize: fs.caption,
                            color: 'var(--color-text-faint)',
                            lineHeight: 1.45,
                        }}
                    >
                        <div>{t('gameStatus.panel.source', { defaultValue: 'Source: Overwolf game-events-status API' })}</div>
                        {lastUpdated && (
                            <div style={{ marginTop: '4px' }}>
                                {t('gameStatus.panel.updatedAt', {
                                    time: new Date(lastUpdated).toLocaleTimeString(),
                                    defaultValue: `Updated at ${new Date(lastUpdated).toLocaleTimeString()}`,
                                })}
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export default GameStatusIndicator;
