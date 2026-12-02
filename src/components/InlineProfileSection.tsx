import React from 'react';
import type { Match } from '../types';
import type { MatchHistory } from '../utils/match';
import Sidebar from './Sidebar';
import SidebarStats from './SidebarStats';
import { fs, space, radius } from '../theme';

interface UserData {
    uid: string | null;
    name?: string;
    level?: number;
    prestige?: number;
    rankName?: string;
    rankScore?: number;
    rankDiv?: number | null;
    legend?: string | null;
    role?: string;
    currentXp?: number | null;
    neededXp?: number | null;
}

interface InlineProfileSectionProps {
    searchSlot: React.ReactNode;
    /** Mode tabs (BR / Ranked / …) — Dashboard only (web shell: one row under the search). */
    modeTabsSlot?: React.ReactNode;
    /**
     * Desktop layout: one control row, search (col 1, above the profile card) | season + split (col 2,
     * above the RP chart). The stats card then holds the RP chart only (placement blocks and summary
     * move above the match list, under the view tabs + mode filter). Overrides modeTabsSlot.
     */
    seasonSlot?: React.ReactNode;
    /** Season-filtered matches of every mode, for the RP chart (desktop): the mode filter must not empty it. */
    rpHistory?: Match[];
    statusMessage?: string;
    user: UserData;
    history: MatchHistory[];
    /** Mode/season-filtered matches (newest first) for the stats card (web shell: RP chart, placement blocks, summary). */
    trendHistory?: Match[];
    isFavorite: boolean;
    isPinned: boolean;
    hasPinnedUser: boolean;
    onToggleFavorite: () => void;
    onTogglePin: () => void;
    onReturnToPinned: () => void;
    /** Manual profile refresh — shown next to the player name. */
    onRefresh?: () => void;
    refreshCooldown?: number;
    compact?: boolean;
    /** Hide pin / favorite controls (web shell). */
    showFavoritePin?: boolean;
    /** Premium: account (GEP player_stats) scopes in the stats card. */
    isPremium?: boolean;
    /** Season picker is on "Season" (labels the RP chart's widest range). */
    wholeSeason?: boolean;
}

/** Profile : stats — stats column holds the RP chart + placement blocks. */
const PROFILE_STATS_COLUMNS = 'minmax(0, 1fr) minmax(0, 1.75fr)';

/**
 * Profile header inside main scroll:
 * col1: search → mode tabs → profile | stats [+ trend]
 */
const InlineProfileSection: React.FC<InlineProfileSectionProps> = ({
    searchSlot,
    modeTabsSlot,
    seasonSlot,
    rpHistory,
    statusMessage,
    user,
    history,
    trendHistory,
    isFavorite,
    isPinned,
    hasPinnedUser,
    onToggleFavorite,
    onTogglePin,
    onReturnToPinned,
    onRefresh,
    refreshCooldown = 0,
    compact = false,
    showFavoritePin = true,
    isPremium = false,
    wholeSeason,
}) => {
    const split = !!seasonSlot;
    const twoRows = !split && !!modeTabsSlot;
    const cardsRow = twoRows ? 3 : 2;
    const searchBlock = (
        <>
            {searchSlot}
            {statusMessage ? (
                <div style={{
                    color: 'var(--color-danger)',
                    fontSize: fs.label,
                    marginTop: 6,
                    fontWeight: 'bold',
                }}>
                    {statusMessage}
                </div>
            ) : null}
        </>
    );

    return (
        <div id="inline-profile" style={{ marginBottom: compact ? 16 : 24 }}>
            <div
                style={{
                    display: 'grid',
                    gridTemplateColumns: PROFILE_STATS_COLUMNS,
                    gridTemplateRows: twoRows
                        ? 'auto auto minmax(0, auto)'
                        : 'auto minmax(0, auto)',
                    columnGap: space[6],
                    rowGap: compact ? space[5] : space[6],
                    alignItems: 'stretch',
                    width: '100%',
                    minWidth: 0,
                }}
            >
                <div style={{ gridColumn: 1, gridRow: 1, minWidth: 0 }}>{searchBlock}</div>
                {split ? (
                    <div style={{ gridColumn: 2, gridRow: 1, minWidth: 0, display: 'flex', alignItems: 'flex-start' }}>{seasonSlot}</div>
                ) : null}

                {twoRows ? (
                    <div style={{ gridColumn: '1 / -1', gridRow: 2, minWidth: 0 }}>
                        {modeTabsSlot}
                    </div>
                ) : null}

                <div
                    style={{
                        gridColumn: 1,
                        gridRow: cardsRow,
                        borderRadius: radius.xl,
                        border: '1px solid var(--color-border)',
                        background: 'var(--color-bg-card)',
                        overflow: 'hidden',
                        minHeight: 0,
                        minWidth: 0,
                        display: 'flex',
                        flexDirection: 'column',
                    }}
                >
                    <Sidebar
                        layout="inline"
                        dense={compact}
                        user={user}
                        history={history}
                        isFavorite={isFavorite}
                        isPinned={isPinned}
                        hasPinnedUser={hasPinnedUser}
                        onToggleFavorite={onToggleFavorite}
                        onTogglePin={onTogglePin}
                        onReturnToPinned={onReturnToPinned}
                        onRefresh={onRefresh}
                        refreshCooldown={refreshCooldown}
                        showFavoritePin={showFavoritePin}
                        isPremium={isPremium}
                    />
                </div>

                <div
                    style={{
                        gridColumn: 2,
                        gridRow: cardsRow,
                        borderRadius: radius.xl,
                        border: '1px solid var(--color-border)',
                        background: 'var(--color-bg-card)',
                        overflow: 'hidden',
                        minWidth: 0,
                        minHeight: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        height: '100%',
                        // Border inside the 100% height, so both cards end on the same line.
                        boxSizing: 'border-box',
                    }}
                >
                    <div style={{
                        flex: 1,
                        minHeight: 0,
                        display: 'flex',
                        flexDirection: 'column',
                    }}>
                        <SidebarStats
                            history={((split ? rpHistory ?? trendHistory : trendHistory) as unknown as MatchHistory[] | undefined) ?? history}
                            part={split ? 'chart' : 'all'}
                            layout="inline"
                            dense={compact}
                            wholeSeason={wholeSeason}
                        />
                    </div>
                </div>
            </div>

        </div>
    );
};

export default InlineProfileSection;
