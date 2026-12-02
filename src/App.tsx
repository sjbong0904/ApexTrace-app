import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import ResizeHandles from './components/ResizeHandle';
import { CONTENT_MAX_WIDTH, useWindowAutoResize } from './hooks/useWindowAutoResize';
import { getLayoutFlags } from './utils/layoutWidth';
import Navigation from './components/Navigation';
import InlineProfileSection from './components/InlineProfileSection';
import type { Match, PlayerCandidate, User } from './types';
import StatisticsTab from './components/StatisticsTab';
import MatchDetailBody from './components/MatchDetailBody';
import MatchAccordion from './components/MatchAccordion';
import TierTableTab from './components/TierTableTab';
import { formatFullRankName, formatRelativeTime, getAvgDamageColor, getRankColor, getRelativeTime, normalizeMapDisplayName } from './utils/helpers';
import { formatNumber } from './utils/formatNumber';
import { getDevPremiumOverride } from './utils/premium';
import { FaSync, FaQuestionCircle, FaList, FaStar, FaChartBar, FaCog, FaThList, FaUser } from 'react-icons/fa';
import { isIncompleteMatchStats } from './utils/match';
import PlayerSelectionModal from './components/PlayerSelectionModal';
import AdsRail, { ADS_RAIL_WIDTH } from './components/AdsRail';
import PremiumDialog from './components/PremiumDialog';
import FirstRunPanel from './components/FirstRunPanel';
import DemoBanner, { type DemoTask } from './components/DemoBanner';
import { isDemoEligible, loadDemoProfile, retireDemo, reviveDemo, REPLAY_PLAYED_EVENT, type DemoProfile } from './utils/demoMode';
import { buildRecentComparison, type RecentComparison } from './utils/matchComparison';
import SettingsTab from './components/SettingsTab';
import SearchBar from './components/SearchBar';
import { startDemoTour, startTutorial } from './utils/tutorial';
import WindowControls from './components/WindowControls';
import { LocalDB } from './utils/LocalDB';
import { normalizeHistoryForFrontend, normalizeMatchForFrontend } from './utils/matchNormalizer';
import { isMatchDetailFresh, mergeMatchDetail, markMatchDetailLoaded } from './utils/matchDetail';
import { invalidatePlayerStatsCache } from './utils/playerStatsApi';
import {
    getOldestMatchTime,
    isArchiveFullySynced,
    markArchiveFullySynced,
    MATCH_SAVED_MESSAGE,
    mergeAndSortHistory,
    preferRicherMatch,
    reuseUnchangedHistory,
    shallowEqualRecord,
    type MatchSavedPayload,
    withLiveMatchProtection,
} from './utils/historySync';
import { getModeColor, getModeDisplayLabel, isSupportedMode, matchesHistoryTab } from './utils/matchMode';
import NetworkStatus from './components/NetworkStatus';
import OverlayHealthBanner from './components/OverlayHealthBanner';
import GameStatusIndicator from './components/GameStatusIndicator';
import HotkeyReminder from './components/HotkeyReminder';
import AppSelect from './components/AppSelect';
import { useTranslation } from 'react-i18next';
import { APP_LANGUAGES } from './constants/languages';
import { resolveCurrentSeasonId } from './utils/seasons';
import { useSeasonsWithData } from './utils/seasonAvailability';
import { groupSeasons, getSelectionRange, readWholeSeason, storeWholeSeason } from './utils/seasonGroups';
import SeasonPicker from './components/SeasonPicker';
import {
    clearRecentSearches,
    loadRecentSearches,
    pushRecentSearch,
    removeRecentSearch,
    type RecentSearchProfile,
} from './utils/recentSearches';
import { fs, space, radius, controlH, segmentedGroup } from './theme';

interface Season {
  id: number;
  name: string;
  startTime: number;
  endTime?: number | null;
}

const FALLBACK_SEASONS: Season[] = [
  { id: 3, name: "Season 28 : Split 2", startTime: new Date("2026-03-24T18:00:00Z").getTime(), endTime: new Date("2026-08-04T18:00:00Z").getTime() },
  { id: 2, name: "Season 28 : Split 1", startTime: new Date("2026-02-10T18:00:00Z").getTime(), endTime: new Date("2026-03-24T18:00:00Z").getTime() },
  { id: 1, name: "Season 27 : Split 2", startTime: 0, endTime: new Date("2026-02-10T18:00:00Z").getTime() }
];

const ProfileLoadingOverlay = ({ label }: { label: string }) => (
    <div
        aria-busy
        style={{
            position: 'absolute',
            inset: 0,
            zIndex: 50,
            background: 'color-mix(in srgb, var(--color-bg-main) 88%, transparent)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: space[5],
            backdropFilter: 'blur(2px)',
            pointerEvents: 'auto',
        }}
    >
        <FaSync className="spin-animation" size={22} color="var(--color-warning)" />
        <span style={{ fontSize: fs.bodySm, color: 'var(--color-text-muted)', fontWeight: 'bold' }}>{label}</span>
    </div>
);

/** Collapse all pill: gap from the scroller's top edge, and its fixed height (it sits in the scroller's top padding). */
const COLLAPSE_ALL_TOP_PX = 4;
const COLLAPSE_ALL_HEIGHT_PX = 24;
/**
 * How far the pill hangs below the list's top edge. The gap above the first card is 32px
 * (24px panel margin + 8px list padding); 4px centres the 24px pill in it.
 */
const COLLAPSE_ALL_DROP_PX = 4;

const App = () => {
    const { t, i18n } = useTranslation();
    const [SEASONS, setSeasons] = useState<Season[]>(FALLBACK_SEASONS);
    /** TEMP local preview — set back to false before store QA / commit. */
    const devPremiumOverride = getDevPremiumOverride();
    const isPremium = devPremiumOverride ?? true;
    /** false until window name is known — avoids mounting AdsRail on in-game briefly */
    const [isDesktopWindow, setIsDesktopWindow] = useState(false);
    const [history, setHistory] = useState<Match[]>([]);
    const [user, setUser] = useState<User>({ name: t('search.defaultName'), level: 0, prestige: 0, rankName: '-', rankScore: 0, legend: 'unknown', avatar: null, uid: null });
    const [selectedSeasonId, setSelectedSeasonId] = useState<number>(
        () => resolveCurrentSeasonId(FALLBACK_SEASONS) ?? FALLBACK_SEASONS[0].id,
    );
    /** Split buttons: false = the split in selectedSeasonId, true = every split of that season. */
    const [wholeSeason, setWholeSeason] = useState<boolean>(readWholeSeason);
    const [expandedMatchIds, setExpandedMatchIds] = useState<string[]>([]);
    const [loadingDetailMatchId, setLoadingDetailMatchId] = useState<string | null>(null);
    const detailPrefetchRef = useRef<Map<string, Promise<Match | null>>>(new Map());
    const lazyHistoryFetchInFlightRef = useRef(false);
    const [refreshCooldown, setRefreshCooldown] = useState(0);
    const [isSearching, setIsSearching] = useState(false);
    const [isProfileLoading, setIsProfileLoading] = useState(false);
    const [activeTab, setActiveTab] = useState("BR");
    const [mainTab, setMainTab] = useState("DASHBOARD");
    const [statusMessage, setStatusMessage] = useState("");
    const [isDownloadingArchive, setIsDownloadingArchive] = useState(false);
    const [downloadProgress, setDownloadProgress] = useState(0);
    const [statsRefreshToken, setStatsRefreshToken] = useState(0);
    const [isFetchingHistoryPage, setIsFetchingHistoryPage] = useState(false);
    const [currentPage, setCurrentPage] = useState(1);
    const MATCHES_PER_PAGE = 20;
    const [searchResetKey, setSearchResetKey] = useState(0);
    const [lastSearchQuery, setLastSearchQuery] = useState("");
    const [recentSearches, setRecentSearches] = useState<RecentSearchProfile[]>(() => loadRecentSearches('app'));
    const [isMaximized, setIsMaximized] = useState(false);
    const [isWindowMinimized, setIsWindowMinimized] = useState(false);
    const [adsCoveredByDialog, setAdsCoveredByDialog] = useState(false);
    const adsCoverCountRef = useRef(0);
    const [windowWidth, setWindowWidth] = useState(() =>
        typeof window !== 'undefined' ? window.innerWidth : 1680,
    );

    useEffect(() => {
        // ConfigController 로드 대기 후 window.SEASONS 읽기
        let cancelled = false;
        let attempts = 0;
        const MAX_ATTEMPTS = 40; // ~20s
        let timer = 0;

        const tryLoadSeasons = () => {
            if (cancelled) return;
            const bg = overwolf.windows.getMainWindow();
            if (bg?.SEASONS && bg.SEASONS.length > 0) {
                setSeasons(bg.SEASONS);
                return;
            }
            attempts += 1;
            if (attempts >= MAX_ATTEMPTS) return;
            timer = window.setTimeout(tryLoadSeasons, 500);
        };
        tryLoadSeasons();
        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, []);

    useEffect(() => {
        const currentId = resolveCurrentSeasonId(SEASONS);
        if (currentId != null) {
            setSelectedSeasonId(currentId);
        }
    }, [SEASONS]);

    const seasonGroups = useMemo(() => groupSeasons(SEASONS), [SEASONS]);

    /** Dropdown seasons: only those where the viewed player has stored matches (+ the current season). */
    const pickerSeasons = useSeasonsWithData(user.uid, SEASONS);
    useEffect(() => {
        if (pickerSeasons.some((s) => s.id === selectedSeasonId)) return;
        const next = resolveCurrentSeasonId(pickerSeasons);
        if (next != null) setSelectedSeasonId(next);
    }, [pickerSeasons, selectedSeasonId]);

    useEffect(() => {
        setCurrentPage(1);
        if (mainScrollRef.current) {
            mainScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
        }
    }, [activeTab, selectedSeasonId, wholeSeason, user.uid]);

    useWindowAutoResize(1680, 920);

    const mainScrollRef = useRef<HTMLDivElement>(null);
    const userRef = useRef(user);
    const historyRef = useRef(history);
    const archiveSyncGenerationRef = useRef(0);
    const profileLoadGenerationRef = useRef(0);
    const historyFlushEnabledRef = useRef(false);
    const handleSelectUserRef = useRef<(
        selectedUser: SelectableProfile,
        skipTabSwitch?: boolean,
        preloaded?: { data: BgProfile; history?: unknown[] },
    ) => Promise<void>>(async () => {});
    const [searchCandidates, setSearchCandidates] = useState<PlayerCandidate[]>([]);
    const [showSearchModal, setShowSearchModal] = useState(false);
    const [pinnedUid, setPinnedUid] = useState<string | null>(localStorage.getItem('apex_pinned_uid'));
    const [favorites, setFavorites] = useState<User[]>(() => {
        try {
            const saved = localStorage.getItem('apex_favorites');
            return saved ? JSON.parse(saved) : [];
        } catch (e) {
            console.error("Failed to load favorites:", e);
            return [];
        }
    });

    useEffect(() => {
        overwolf.windows.getCurrentWindow((result) => {
            if (result.success) {
                const windowId = result.window.id;
                overwolf.windows.setTopmost(windowId, false, () => {});
                const name = String(result.window.name || '').toLowerCase();
                setIsDesktopWindow(name === 'desktop');
            }
        });
    }, []);

    /** Free: desktop ads. Premium: no ads + unlocked analytics. */
    const showDesktopAds = !isPremium && isDesktopWindow;
    /**
     * Layout decisions use the width left for content, not the window: the free view's ads rail
     * takes ADS_RAIL_WIDTH, so a 1366 window there has less room than a 1080 premium window.
     * Premium (no rail) gets exactly the old window-width behavior.
     */
    const { isNarrowLayout, showAllMatchColumns } = getLayoutFlags(windowWidth, showDesktopAds ? ADS_RAIL_WIDTH : 0);
    /** Narrowest content width (free view at the minimum window): controls drop icons / shrink labels. */
    const tightControls = !showAllMatchColumns;
    /** OW: pause via display:none (settings, covering modal, minimized) — keep instances mounted across tabs. */
    const adsPaused =
        mainTab === 'SETTINGS' || showSearchModal || isWindowMinimized || adsCoveredByDialog;

    useEffect(() => {
        const onCover = (e: Event) => {
            const covering = Boolean((e as CustomEvent).detail);
            if (covering) {
                adsCoverCountRef.current += 1;
            } else {
                adsCoverCountRef.current = Math.max(0, adsCoverCountRef.current - 1);
            }
            setAdsCoveredByDialog(adsCoverCountRef.current > 0);
        };
        window.addEventListener('apex-ads-cover', onCover);
        return () => window.removeEventListener('apex-ads-cover', onCover);
    }, []);

    useEffect(() => { userRef.current = user; }, [user]);
    useEffect(() => { historyRef.current = history; }, [history]);

    const isViewingUid = useCallback((uid: string | null | undefined) => {
        if (!uid) return false;
        return String(userRef.current?.uid) === String(uid);
    }, []);

    const getLocalUid = useCallback((): string | null => {
        const bg = window.overwolf?.windows?.getMainWindow() as {
            apexData?: { getLocalUid?: () => string | null };
            Store?: { system?: { localUser?: { uid?: string | null } } };
        } | undefined;
        return bg?.apexData?.getLocalUid?.() ?? bg?.Store?.system?.localUser?.uid ?? null;
    }, []);

    const isViewingOwnAccount = useMemo(() => {
        const localUid = getLocalUid();
        if (!user.uid || !localUid) return false;
        return String(localUid) === String(user.uid);
    }, [user.uid, getLocalUid]);

    useEffect(() => {
        localStorage.setItem('apex_favorites', JSON.stringify(favorites));
    }, [favorites]);

    const showTemporaryStatus = (msg: string) => {
        setStatusMessage(msg);
        setTimeout(() => {
            setStatusMessage("");
        }, 5000);
    };

    const mergeHistoryForUser = useCallback((
        prev: Match[],
        freshUser: { uid: string | null },
        rawHistory: unknown[],
        previousUserUid?: string | null
    ) => {
        const newMatches = normalizeHistoryForFrontend(rawHistory);
        if (prev.length > 0 && previousUserUid && String(previousUserUid) !== String(freshUser.uid)) {
            return newMatches.sort((a, b) => (b.startTime || b.endTime) - (a.startTime || a.endTime));
        }

        const uniqueMap = new Map<string, Match>();
        prev.forEach(m => uniqueMap.set(m.matchId, m));
        newMatches.forEach((m) => {
            uniqueMap.set(m.matchId, preferRicherMatch(uniqueMap.get(m.matchId), m));
        });

        return Array.from(uniqueMap.values()).sort((a, b) =>
            (b.startTime || b.endTime) - (a.startTime || a.endTime)
        );
    }, []);

    const applyProfileToUi = useCallback((
        freshUser: BgProfile,
        rawHistory: unknown[] = [],
        options?: { skipTabSwitch?: boolean }
    ) => {
        const previousUserUid = userRef.current?.uid ?? null;
        // Copy so background Store.user mutations cannot silently alias React state.
        setUser({ ...freshUser });

        setFavorites(prevFavs => {
            const existingIndex = prevFavs.findIndex(f => String(f.uid) === String(freshUser.uid));
            if (existingIndex !== -1) {
                const oldUser = prevFavs[existingIndex];
                const newFavs = [...prevFavs];
                newFavs[existingIndex] = { ...oldUser, ...freshUser };
                return newFavs;
            }
            return prevFavs;
        });

        setHistory(prev => mergeHistoryForUser(prev, freshUser, rawHistory, previousUserUid));

        if (freshUser?.uid && freshUser?.name) {
            setRecentSearches(pushRecentSearch('app', {
                uid: String(freshUser.uid),
                name: String(freshUser.name),
                rankName: freshUser.rankName || freshUser.rank_name || 'Unranked',
                rankScore: freshUser.rankScore ?? freshUser.rank_score ?? 0,
                level: freshUser.level || 0,
                prestige: freshUser.prestige || 0,
                legend: freshUser.legend || 'unknown',
            }));
        }

        const normalized = normalizeHistoryForFrontend(rawHistory).filter((m) => isSupportedMode(m.mode));
        if (freshUser?.uid && normalized.length > 0) {
            void LocalDB.saveMatches(freshUser.uid, normalized);
        }

        if (!options?.skipTabSwitch) {
            setActiveTab("BR");
            setMainTab("DASHBOARD");
        }
    }, [mergeHistoryForUser]);

    useEffect(() => {
        if (typeof overwolf === 'undefined') return;

        let currentWindowId: string | null = null;

        // 앱 켰을 때 초기 상태 확인
        overwolf.windows.getCurrentWindow((res) => {
            if (res.success && res.window) {
                currentWindowId = res.window.id;
                const stateEx = String(res.window.stateEx || '').toLowerCase();
                const state = String(res.window.state || '').toLowerCase();
                setIsMaximized(stateEx === 'maximized' || state === 'maximized');
                setIsWindowMinimized(stateEx === 'minimized' || state === 'minimized');
            }
        });

        // Only this window — in-game minimize must not pause desktop 2nd-screen ads (STORE-QA #2)
        const onWindowStateChanged = (state: overwolf.windows.WindowStateChangedEvent) => {
            if (currentWindowId && state.window_id && state.window_id !== currentWindowId) return;
            const stateEx = String(state.window_state_ex || state.window_state || '').toLowerCase();
            if (stateEx === 'maximized') {
                setIsMaximized(true);
                setIsWindowMinimized(false);
            } else if (stateEx === 'normal') {
                setIsMaximized(false);
                setIsWindowMinimized(false);
            } else if (stateEx === 'minimized') {
                setIsWindowMinimized(true);
            } else if (stateEx === 'hidden') {
                setIsWindowMinimized(true);
            }
        };

        overwolf.windows.onStateChanged.addListener(onWindowStateChanged);
        return () => overwolf.windows.onStateChanged.removeListener(onWindowStateChanged);
    }, []);

    useEffect(() => {
        const updateWidth = () => setWindowWidth(window.innerWidth);
        updateWidth();
        window.addEventListener('resize', updateWidth);
        return () => window.removeEventListener('resize', updateWidth);
    }, []);

    useEffect(() => {
        if (mainTab === 'WEAPONS') setMainTab('DASHBOARD');
    }, [mainTab]);

    useEffect(() => {
        // While handleSelectUser / refresh is loading, its own ALS call is in flight — don't add a second.
        if (!user?.uid || (user.level ?? 0) > 0 || isProfileLoading) return;

        const fetchDetail = async () => {
            const requestUid = userRef.current?.uid;
            if (!requestUid || (userRef.current?.level ?? 0) > 0) return;

            const loadGeneration = profileLoadGenerationRef.current;

            try {
                const bg = window.overwolf?.windows?.getMainWindow();
                if (!bg?.apexData) return;

                const result = await bg.apexData.getUserDetail(requestUid);
                if (loadGeneration !== profileLoadGenerationRef.current) return;
                if (!isViewingUid(requestUid)) return;
                if ((userRef.current?.level ?? 0) > 0) return;

                if (result.success) {
                    applyProfileToUi(result.data, result.history ?? [], { skipTabSwitch: true });
                }
            } catch (e) {
                console.error('Auto-fetch failed:', e);
            }
        };

        void fetchDetail();
        const intervalId = setInterval(fetchDetail, 300000);
        return () => clearInterval(intervalId);
    }, [user.uid, user.level, isProfileLoading, applyProfileToUi, isViewingUid]);

    const handleTogglePin = () => {
        if (!user || !user.uid) return;
        if (pinnedUid === user.uid) {
            setPinnedUid(null);
            localStorage.removeItem('apex_pinned_uid');
        } else {
            setPinnedUid(user.uid);
            localStorage.setItem('apex_pinned_uid', user.uid);
        }
    };

    /** Click handler (arg = the click event → current profile) or called with a profile to toggle. */
    const handleToggleFavorite = (arg?: unknown) => {
        const candidate = arg as Partial<User> | undefined;
        const targetUser = (candidate && candidate.uid) ? candidate as User : user;
        if (!targetUser || !targetUser.uid) return;
        setFavorites(prevFavs => {
            const exists = prevFavs.some(f => String(f.uid) === String(targetUser.uid));
            if (exists) return prevFavs.filter(f => String(f.uid) !== String(targetUser.uid)); 
            else return [...prevFavs, targetUser]; 
        });
    };

    const handleRemoveFavorite = (uidToRemove: string | number) => {
        setFavorites(prevFavs => prevFavs.filter(f => String(f.uid) !== String(uidToRemove)));
    };

    const isCurrentFavorite = useMemo(() => {
        return favorites.some(f => f.uid === user.uid);
    }, [favorites, user.uid]);

    const fetchData = useCallback(() => {
        const bg = window.overwolf?.windows?.getMainWindow();
        const currentUser = userRef.current;

        if (!bg?.apexData) return;

        const bgUser = bg.apexData.user;
        const localUid = bg.Store?.system?.localUser?.uid;

        if (bgUser?.uid) {
            const isEmptyProfile = !currentUser.uid;
            const isViewingMyself = String(currentUser.uid) === String(bgUser.uid);
            const isViewingLocalAccount = localUid && String(currentUser.uid) === String(localUid);

            if (isEmptyProfile || isViewingMyself || isViewingLocalAccount) {
                const stillViewingBgUser = !userRef.current?.uid
                    || String(userRef.current.uid) === String(bgUser.uid);
                if (stillViewingBgUser) {
                    setUser((prev) => {
                        const merged = {
                            ...prev,
                            ...bgUser,
                            uid: bgUser.uid ?? prev.uid,
                        };
                        // Compare total level: level resets to 1 on prestige.
                        const totalOf = (u: { level?: number; prestige?: number } | null | undefined) =>
                            (u?.prestige ?? 0) * 500 + (u?.level ?? 0);
                        if (totalOf(prev) > totalOf(bgUser)) {
                            merged.level = prev.level;
                            merged.prestige = prev.prestige;
                        }
                        // RP can drop (losses), so never keep the higher one — only cover a missing value.
                        const bgRp = Number(bgUser.rankScore);
                        if (!Number.isFinite(bgRp) || (bgRp === 0 && (prev.rankScore ?? 0) > 0)) {
                            merged.rankScore = prev.rankScore;
                        }
                        if (
                            prev.name
                            && prev.name !== 'Search for a player...'
                            && (!bgUser.name || bgUser.name === 'Unknown')
                        ) {
                            merged.name = prev.name;
                        }
                        // Same profile as before → keep the old object (no App re-render on every poll).
                        return shallowEqualRecord(prev as unknown as Record<string, unknown>, merged as unknown as Record<string, unknown>) ? prev : merged;
                    });
                }
            }
        }

        if (typeof bg.apexData.getHistory !== 'function') return;

        const historyOwnerUid = bgUser?.uid;
        const viewingUid = userRef.current?.uid;
        const canSyncHistory = viewingUid && historyOwnerUid
            && String(viewingUid) === String(historyOwnerUid);

        if (!canSyncHistory) return;

        const liveMatches = (bg.apexData.getHistory() || []).filter((m) => isSupportedMode(m.mode));
        if (liveMatches.length === 0) return;

        // 30s poll: keep the same array/objects when nothing changed, so the list doesn't re-render.
        setHistory((prev) => reuseUnchangedHistory(prev, withLiveMatchProtection(
            mergeAndSortHistory(prev, liveMatches),
            prev,
            viewingUid,
        )));
    }, []);

    useEffect(() => {
        fetchData();
        const interval = setInterval(fetchData, 30000);
        return () => clearInterval(interval);
    }, [fetchData]);

    useEffect(() => {
        if (refreshCooldown > 0) {
            const timer = setTimeout(() => setRefreshCooldown(prev => prev - 1), 1000);
            return () => clearTimeout(timer);
        }
    }, [refreshCooldown]);

    const handleSearch = async (submittedQuery: string) => {
        setStatusMessage("");
        setLastSearchQuery(submittedQuery.trim());

        if (isSearching) return;
        setIsSearching(true);

        try {
            const bg = window.overwolf?.windows?.getMainWindow();
            if (bg && bg.apexData) {
                const timeoutPromise = new Promise<never>((_, reject) =>
                    setTimeout(() => reject(new Error("TIMEOUT")), 8000)
                );

                const query = submittedQuery.trim().toLowerCase();
                const isNumeric = /^\d+$/.test(query);

                let finalCandidates: PlayerCandidate[] = [];
                let exactMatchUser: BgProfile | null = null;

                if (isNumeric) {
                    const uidResult = await Promise.race([
                        bg.apexData.getUserDetail(query),
                        timeoutPromise
                    ]);

                    if (uidResult?.success) {
                        await handleSelectUser(uidResult.data, false, {
                            data: uidResult.data,
                            history: uidResult.history,
                        });
                        return;
                    }

                    showTemporaryStatus(t('search.notFoundExact'));
                    return;
                } else {
                    const searchPromise = bg.apexData.searchUser(query);
                    const result = await Promise.race([searchPromise, timeoutPromise]);

                    if (result.success) {
                        exactMatchUser = result.data;
                    } else if (result.status === 'AMBIGUOUS') {
                        finalCandidates = result.candidates;
                    } else {
                        showTemporaryStatus(t('search.notFoundExact'));
                        setIsSearching(false);
                        return;
                    }
                }

                const exactMatchedCandidates = finalCandidates.filter(user => {
                    const lowerName = (user.name || "").toLowerCase();
                    return lowerName === query || String(user.uid) === query;
                });

                const uniqueCandidates = Array.from(new Map(exactMatchedCandidates.map(item => [item.uid, item])).values())
                    .map(user => ({
                        ...user,
                        rank_name: user.rank_name || user.rankName || 'Unranked',
                        rank_score: user.rank_score || user.rankScore || 0,
                        updated_at: user.updated_at || user.updatedAt || null,
                        level: user.level || 0,
                        legend: user.legend || 'unknown'
                    }));

                uniqueCandidates.sort((a, b) => (b.rank_score || 0) - (a.rank_score || 0));

                const isValidExactMatch = exactMatchUser && (
                    (exactMatchUser.name || "").toLowerCase() === query || 
                    String(exactMatchUser.uid) === query
                );

                if (isValidExactMatch && exactMatchUser) {
                    await handleSelectUser(exactMatchUser);
                } 
                else if (uniqueCandidates.length === 1) {
                    await handleSelectUser(uniqueCandidates[0]);
                } 
                else if (uniqueCandidates.length > 1) {
                    setSearchCandidates(uniqueCandidates);
                    setShowSearchModal(true);
                } 
                else {
                    showTemporaryStatus(t('search.notFoundExact'));
                }
            }
        } catch (error) {
            console.error("Search Logic Error:", error);
            setStatusMessage((error as Error | undefined)?.message === "TIMEOUT" ? t('search.serverTimeout') : t('search.error'));
        } finally {
            setIsSearching(false);
        }
    };

    const stageSelectedUserForLoad = (selectedUser: SelectableProfile) => {
        if (!selectedUser?.uid) return;

        const previousUserUid = userRef.current?.uid ?? null;
        const uidChanged = !previousUserUid || String(previousUserUid) !== String(selectedUser.uid);
        if (uidChanged) {
            setHistory([]);
            setExpandedMatchIds([]);
        }

        setUser((prev) => ({
            ...prev,
            uid: selectedUser.uid,
            name: selectedUser.name ?? prev.name,
            level: selectedUser.level ?? (uidChanged ? 0 : prev.level),
            prestige: selectedUser.prestige ?? prev.prestige ?? 0,
            rankScore: selectedUser.rankScore ?? selectedUser.rank_score ?? (uidChanged ? 0 : prev.rankScore),
            rankName: selectedUser.rankName ?? selectedUser.rank_name ?? (uidChanged ? 'Unranked' : prev.rankName),
            legend: selectedUser.legend ?? (uidChanged ? 'unknown' : prev.legend ?? 'unknown'),
            avatar: selectedUser.avatar ?? (uidChanged ? null : prev.avatar ?? null),
        }));
    };

    /** Paint legend/rank from the stored global_profiles row while ALS is still in flight. */
    const applyStoredProfilePreview = (uid: string, row: StoredProfileRow | null) => {
        if (!row) return;
        setUser((prev) => {
            if (String(prev.uid) !== String(uid)) return prev;
            const rowLevel = Number(row.level) || 0;
            const rowScore = row.rank_score ?? row.rankScore;
            return {
                ...prev,
                level: prev.level > 0 ? prev.level : rowLevel,
                prestige: prev.level > 0 ? prev.prestige : (Number(row.prestige) || 0),
                rankScore: prev.rankScore > 0 ? prev.rankScore : (Number(rowScore) || 0),
                rankName: prev.rankName && prev.rankName !== 'Unranked'
                    ? prev.rankName
                    : formatFullRankName(row.rank_name ?? row.rankName, row.rank_div ?? row.rankDiv),
                legend: prev.legend && prev.legend !== 'unknown' ? prev.legend : (row.legend ?? prev.legend),
                avatar: prev.avatar ?? row.avatar ?? null,
            };
        });
    };

    const handleSelectUser = async (
        selectedUser: SelectableProfile,
        skipTabSwitch: boolean = false,
        preloaded?: { data: BgProfile; history?: unknown[] }
    ) => {
        setShowSearchModal(false);
        setIsSearching(true);
        setIsProfileLoading(true);
        const loadGeneration = ++profileLoadGenerationRef.current;

        stageSelectedUserForLoad(selectedUser);

        if (!skipTabSwitch) {
            setActiveTab("BR");
            setMainTab("DASHBOARD");
        }

        let loadedSuccessfully = false;
        try {
            const bg = window.overwolf?.windows?.getMainWindow();
            if (bg && bg.apexData) {
                if (preloaded?.data) {
                    if (loadGeneration === profileLoadGenerationRef.current) {
                        applyProfileToUi(preloaded.data, preloaded.history ?? [], { skipTabSwitch: true });
                        loadedSuccessfully = true;
                    }
                    return;
                }

                const historyPromise = bg.apexData.fetchUserHistory?.(selectedUser.uid)
                    ?? Promise.resolve([] as unknown[]);
                historyPromise.then((earlyHistory) => {
                    if (loadGeneration !== profileLoadGenerationRef.current) return;

                    const normalized = normalizeHistoryForFrontend(earlyHistory ?? [])
                        .filter((m) => isSupportedMode(m.mode));
                    if (normalized.length === 0) return;

                    const previousUserUid = userRef.current?.uid ?? null;
                    setHistory((prev) => mergeHistoryForUser(
                        prev,
                        selectedUser,
                        normalized,
                        previousUserUid,
                    ));
                    void LocalDB.saveMatches(selectedUser.uid, normalized);
                });

                // Teammate / pinned clicks carry only { uid, name }: show the stored row first.
                let profileSettled = false;
                const storedProfilePromise: Promise<StoredProfileRow | null> | undefined =
                    bg.apexData.fetchStoredProfile?.(selectedUser.uid);
                storedProfilePromise?.then((row) => {
                    if (profileSettled || loadGeneration !== profileLoadGenerationRef.current) return;
                    applyStoredProfilePreview(selectedUser.uid, row);
                });

                const result = await bg.apexData.getUserDetail(selectedUser.uid, selectedUser, {
                    preloadedHistory: historyPromise,
                    ...(storedProfilePromise ? { preloadedDbInfo: storedProfilePromise } : {}),
                });
                profileSettled = true;

                if (loadGeneration !== profileLoadGenerationRef.current) return;
                
                if (!result.success) {
                    console.error("API request failed.");
                    if (selectedUser && selectedUser.name) {
                        applyProfileToUi({
                            ...selectedUser,
                            level: selectedUser.level || 0,
                            rankScore: selectedUser.rankScore || selectedUser.rank_score || 0,
                            rankName: selectedUser.rankName || selectedUser.rank_name || "Unknown",
                            _source: 'UI_CACHE'
                        // UI-cache fallback: may lack prestige/legend/avatar, exactly as before typing.
                        } as BgProfile, [], { skipTabSwitch: true });
                        loadedSuccessfully = true;
                        return; 
                    } else {
                        setStatusMessage(t('search.failedToLoad'));
                        return;
                    }
                }

                const freshUser = result.data;

                if (!freshUser.name || freshUser.name.trim() === "") {
                    if (selectedUser.name) {
                        freshUser.name = selectedUser.name; 
                    } else {
                        setStatusMessage(t('search.serverError')); 
                        return; 
                    }
                }

                applyProfileToUi(freshUser, result.history ?? [], { skipTabSwitch: true });
                loadedSuccessfully = true;
            }
        } catch (e) {
            console.error("handleSelectUser Error:", e);
            setStatusMessage(t('search.error'));
        } finally {
            if (loadGeneration === profileLoadGenerationRef.current) {
                if (loadedSuccessfully) setSearchResetKey(k => k + 1);
                setIsProfileLoading(false);
                setIsSearching(false);
            }
        }
    };

    handleSelectUserRef.current = handleSelectUser;

    useEffect(() => {
        const savedPin = localStorage.getItem('apex_pinned_uid');
        if (!savedPin) return;
        void handleSelectUserRef.current({ uid: savedPin }, true);
    }, []);

    const handleApiSearch = async () => {
        const targetName = searchCandidates.length > 0 ? searchCandidates[0].name : lastSearchQuery;
        if (!targetName) return;
        setIsSearching(true);
        try {
            const bg = window.overwolf?.windows?.getMainWindow();
            if (bg && bg.apexData) {
                const result = await bg.apexData.searchUser(targetName);
                if (result.success) {
                    await handleSelectUser(result.data);
                    setShowSearchModal(false);
                    setSearchCandidates([]);
                } else {
                    showTemporaryStatus(t('search.notFoundApi'));
                }
            }
        } catch {
            // Fallback search failed: nothing to show, the spinner just stops.
        } finally {
            setIsSearching(false);
        }
    };

    const ensureMatchDetail = useCallback(async (matchId: string): Promise<Match | null> => {
        const uid = userRef.current?.uid;
        if (!uid) return null;

        const existing = historyRef.current.find((m) => m.matchId === matchId);
        if (existing && isMatchDetailFresh(existing)) {
            return existing;
        }

        const inflight = detailPrefetchRef.current.get(matchId);
        if (inflight) return inflight;

        const task = (async () => {
            const requestUid = uid;
            const bg = window.overwolf?.windows?.getMainWindow() as {
                apexData?: { fetchMatchDetail?: (u: string, m: string) => Promise<unknown> };
            } | undefined;
            const raw = await bg?.apexData?.fetchMatchDetail?.(requestUid, matchId);
            if (!isViewingUid(requestUid)) return existing ?? null;
            if (!raw) return existing ?? null;

            const base = existing ?? normalizeMatchForFrontend(raw);
            if (!base) return null;

            const merged = mergeMatchDetail(base, raw);
            await LocalDB.saveMatches(requestUid, [merged]);
            if (!isViewingUid(requestUid)) return merged;

            setHistory((prev) => mergeAndSortHistory(prev, [merged]));
            return merged;
        })();

        detailPrefetchRef.current.set(matchId, task);
        try {
            return await task;
        } finally {
            detailPrefetchRef.current.delete(matchId);
        }
    }, [isViewingUid]);

    const prefetchMatchDetail = useCallback((matchId: string) => {
        const existing = historyRef.current.find((m) => m.matchId === matchId);
        if (existing && isMatchDetailFresh(existing)) return;
        void ensureMatchDetail(matchId);
    }, [ensureMatchDetail]);

    /** After a match opens, bring its whole row (header + detail) into view. */
    const scrollMatchIntoView = useCallback((accordionEl: HTMLElement) => {
        const row = accordionEl.closest('[data-match-id]') ?? accordionEl;
        row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, []);

    const handleMatchToggle = useCallback(async (matchId: string) => {
        if (expandedMatchIds.includes(matchId)) {
            setExpandedMatchIds((prev) => prev.filter((id) => id !== matchId));
            return;
        }

        setLoadingDetailMatchId(matchId);
        try {
            await ensureMatchDetail(matchId);
            // MatchAccordion scrolls the row into view once its open animation ends.
            setExpandedMatchIds((prev) => [...prev, matchId]);
        } finally {
            setLoadingDetailMatchId((current) => (current === matchId ? null : current));
        }
    }, [expandedMatchIds, ensureMatchDetail]);

    /**
     * First recorded match ever on this device: celebrate it once and open it.
     * Only when history goes from empty to exactly one match (existing users load many at once).
     */
    const [firstRecordId, setFirstRecordId] = useState<string | null>(null);
    useEffect(() => {
        if (history.length === 0) return;
        let seen = false;
        try { seen = localStorage.getItem('first_record_seen') === '1'; } catch { /* ignore */ }
        if (seen) return;
        try { localStorage.setItem('first_record_seen', '1'); } catch { /* ignore */ }
        if (history.length !== 1 || !history[0]?.matchId) return;
        setFirstRecordId(history[0].matchId);
        void handleMatchToggle(history[0].matchId);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- fire once when the first match lands
    }, [history.length]);
    const collapseAll = () => setExpandedMatchIds([]);

    /**
     * First-run sample profile (view-only). Shown while no profile is loaded at all; the real
     * `user`/`history` stay untouched, so account detection / search / pin replace it as usual.
     */
    const [demoProfile, setDemoProfile] = useState<DemoProfile | null>(null);
    const [demoOff, setDemoOff] = useState(() => !isDemoEligible());
    const [demoTasks, setDemoTasks] = useState<Record<DemoTask, boolean>>({ open: false, replay: false, stats: false });
    const [demoHandoff, setDemoHandoff] = useState(false);
    const isDemo = !demoOff && !!demoProfile && !user.uid;
    const viewUser = isDemo && demoProfile ? demoProfile.user : user;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- same loose shape as `history`
    const viewHistory: any[] = isDemo && demoProfile ? demoProfile.history : history;
    /** Premium views are unlocked while exploring the sample. */
    const effectivePremium = devPremiumOverride ?? (isPremium || isDemo);
    const wasDemoRef = useRef(false);

    useEffect(() => {
        if (demoOff || demoProfile || user.uid) return;
        let cancelled = false;
        loadDemoProfile()
            .then((profile) => { if (!cancelled) setDemoProfile(profile); })
            .catch((e) => console.error('Demo profile failed to load:', e));
        return () => { cancelled = true; };
    }, [demoOff, demoProfile, user.uid]);

    // Own account showed up → the sample is done on this device.
    useEffect(() => {
        if (!isViewingOwnAccount || demoOff) return;
        retireDemo();
        setDemoOff(true);
    }, [isViewingOwnAccount, demoOff]);

    // Leaving the sample (account detected or a search): drop its open rows, say what happened.
    useEffect(() => {
        if (isDemo) {
            wasDemoRef.current = true;
            return;
        }
        if (!wasDemoRef.current) return;
        wasDemoRef.current = false;
        setExpandedMatchIds((prev) => prev.filter((id) => !id.startsWith('demo_')));
        if (user.uid && isViewingOwnAccount) {
            setDemoHandoff(true);
            const timer = window.setTimeout(() => setDemoHandoff(false), 8000);
            return () => window.clearTimeout(timer);
        }
    }, [isDemo, user.uid, isViewingOwnAccount]);

    useEffect(() => {
        if (!isDemo) return;
        const onReplay = () => setDemoTasks((prev) => (prev.replay ? prev : { ...prev, replay: true }));
        window.addEventListener(REPLAY_PLAYED_EVENT, onReplay);
        return () => window.removeEventListener(REPLAY_PLAYED_EVENT, onReplay);
    }, [isDemo]);

    useEffect(() => {
        if (!isDemo) return;
        if (mainTab === 'STATISTICS') setDemoTasks((prev) => (prev.stats ? prev : { ...prev, stats: true }));
        if (expandedMatchIds.length > 0) setDemoTasks((prev) => (prev.open ? prev : { ...prev, open: true }));
    }, [isDemo, mainTab, expandedMatchIds.length]);

    const dismissDemo = () => {
        retireDemo();
        setDemoOff(true);
        setExpandedMatchIds([]);
    };
    const reopenDemo = () => {
        reviveDemo();
        setDemoOff(false);
    };

    const filteredHistory = useMemo(() => {
        return viewHistory.filter(match => {
            if (!matchesHistoryTab(match.mode, activeTab as 'BR' | 'RANKED' | 'TRIO' | 'DUO')) {
                return false;
            }

            const matchTime = match.startTime || match.endTime || 0;
            const range = getSelectionRange(SEASONS, seasonGroups, selectedSeasonId, wholeSeason);

            // Sample games are re-timed to "recent"; keep them visible whatever season is picked.
            if (!range || isDemo) return true;

            const isAfterStart = matchTime >= (range.startTime ?? 0);
            const isBeforeEnd = range.endTime != null ? matchTime < range.endTime : true;

            return isAfterStart && isBeforeEnd;
        });
    }, [viewHistory, isDemo, activeTab, selectedSeasonId, wholeSeason, SEASONS, seasonGroups]);

    const totalPages = useMemo(() => {
        const base = Math.max(1, Math.ceil(filteredHistory.length / MATCHES_PER_PAGE));
        const remoteMayHaveMore = user.uid
            && !isViewingOwnAccount
            && !isArchiveFullySynced(user.uid)
            && filteredHistory.length >= MATCHES_PER_PAGE;
        if (!remoteMayHaveMore) return base;
        return Math.max(base + 1, currentPage);
    }, [filteredHistory.length, user.uid, isViewingOwnAccount, currentPage]);
    const effectiveCurrentPage = Math.min(currentPage, totalPages);
    const currentMatches = useMemo(() => {
        const startIndex = (effectiveCurrentPage - 1) * MATCHES_PER_PAGE;
        return filteredHistory.slice(startIndex, startIndex + MATCHES_PER_PAGE);
    }, [filteredHistory, effectiveCurrentPage]);

    /** Each visible match vs the user's earlier games in the same tab (detail strip + row highlight). */
    const recentComparisons = useMemo(() => {
        const out = new Map<string, RecentComparison>();
        currentMatches.forEach((m: Match) => {
            const cmp = buildRecentComparison(m, filteredHistory);
            if (cmp) out.set(m.matchId, cmp);
        });
        return out;
    }, [currentMatches, filteredHistory]);

    useEffect(() => {
        if (currentPage > totalPages) {
            setCurrentPage(totalPages);
        }
    }, [currentPage, totalPages]);

    const syncHistory = useCallback(async () => {
        const requestUid = user.uid;
        if (!requestUid) return;
        try {
            const prevHistory = historyRef.current;
            let latestLocalTime = prevHistory.length > 0
                ? (prevHistory[0].endTime || prevHistory[0].startTime)
                : 0;

            if (latestLocalTime === 0) {
                const localMatches = await LocalDB.getMatchesByUid(requestUid);
                if (!isViewingUid(requestUid)) return;
                latestLocalTime = localMatches.length > 0
                    ? (localMatches[0].endTime || localMatches[0].startTime)
                    : 0;
            }

            const bg = window.overwolf?.windows?.getMainWindow();
            if (!bg?.APIService) return;

            const serverMatches = normalizeHistoryForFrontend(
                await bg.APIService.getHistorySince(requestUid, latestLocalTime + 1),
            );
            if (!isViewingUid(requestUid)) return;
            if (serverMatches.length === 0) return;

            const validServerMatches = serverMatches.filter((m: Match) => isSupportedMode(m.mode));
            if (validServerMatches.length > 0) {
                await LocalDB.saveMatches(requestUid, validServerMatches);
            }
            if (!isViewingUid(requestUid)) return;

            setHistory((prev) => withLiveMatchProtection(
                mergeAndSortHistory(prev, validServerMatches),
                prev,
                requestUid,
            ));
        } catch (e) { console.error(e); }
    }, [user.uid, isViewingUid]);

    const handleManualRefresh = useCallback(async () => {
        if (refreshCooldown > 0 || !user.uid) return;

        const bg = window.overwolf?.windows?.getMainWindow();
        if (!bg?.apexData) return;

        const requestUid = user.uid;
        const loadGeneration = ++profileLoadGenerationRef.current;

        setIsProfileLoading(true);
        try {
            await syncHistory();
            if (loadGeneration !== profileLoadGenerationRef.current) return;
            if (!isViewingUid(requestUid)) return;

            const result = await bg.apexData.getUserDetail(requestUid, null, {
                preloadedHistory: historyRef.current,
            });
            if (loadGeneration !== profileLoadGenerationRef.current) return;
            if (!isViewingUid(requestUid)) return;

            if (result.success) {
                applyProfileToUi(result.data, result.history ?? [], { skipTabSwitch: true });
            }
            invalidatePlayerStatsCache(requestUid);
            setStatsRefreshToken((token) => token + 1);
        } catch (e) {
            console.error('Manual refresh failed:', e);
        } finally {
            if (loadGeneration === profileLoadGenerationRef.current) {
                setIsProfileLoading(false);
            }
        }
        setRefreshCooldown(30);
    }, [refreshCooldown, user.uid, syncHistory, applyProfileToUi, isViewingUid]);

    const syncMatchFromStore = useCallback(async (payload: MatchSavedPayload) => {
        const viewingUid = userRef.current?.uid;
        if (!viewingUid || String(viewingUid) !== String(payload.uid)) return;

        const bg = window.overwolf?.windows?.getMainWindow() as {
            apexData?: { getHistory?: () => unknown[] };
        } | undefined;
        const storeMatches = normalizeHistoryForFrontend(bg?.apexData?.getHistory?.() ?? []);
        const incoming = storeMatches.filter((m) => m.matchId === payload.matchId);
        if (incoming.length === 0) return;

        const validMatches = incoming
            .filter((m) => isSupportedMode(m.mode))
            .map((m) => markMatchDetailLoaded(m));
        if (validMatches.length === 0) return;

        await LocalDB.saveMatches(payload.uid, validMatches);
        if (!isViewingUid(payload.uid)) return;

        setHistory((prev) => mergeAndSortHistory(prev, validMatches));
        invalidatePlayerStatsCache(payload.uid);
        setStatsRefreshToken((token) => token + 1);
    }, [isViewingUid]);

    const flushHistoryFromLocal = useCallback(async (expectedUid?: string | null) => {
        const requestUid = expectedUid ?? userRef.current?.uid;
        if (!requestUid) return;

        try {
            const localMatches = await LocalDB.getMatchesByUid(requestUid);
            if (!isViewingUid(requestUid)) return;

            setHistory((prev) => withLiveMatchProtection(
                mergeAndSortHistory(prev, localMatches),
                prev,
                requestUid,
            ));
        } catch (e) { console.error(e); }
    }, [isViewingUid]);

    const mergeHistoryIntoUi = useCallback((incoming: Match[], expectedUid?: string | null) => {
        if (incoming.length === 0) return;

        const targetUid = expectedUid ?? userRef.current?.uid;
        if (!targetUid || !isViewingUid(targetUid)) return;

        setHistory((prev) => withLiveMatchProtection(
            mergeAndSortHistory(prev, incoming),
            prev,
            targetUid,
        ));
    }, [isViewingUid]);

    const fetchHistoryPage = useCallback(async (uid: string, cursor: number) => {
        const bg = window.overwolf?.windows?.getMainWindow();
        if (!bg?.APIService) return [] as Match[];

        const matches = normalizeHistoryForFrontend(await bg.APIService.getHistoryPage(uid, cursor));
        if (!matches?.length) return [] as Match[];
        return matches.filter((m: Match) => isSupportedMode(m.mode));
    }, []);

    const fetchLazyHistoryPage = useCallback(async (uid: string) => {
        if (isArchiveFullySynced(uid) || lazyHistoryFetchInFlightRef.current) return;

        lazyHistoryFetchInFlightRef.current = true;
        setIsFetchingHistoryPage(true);
        try {
            if (!isViewingUid(uid)) return;

            const seed = historyRef.current;
            const cursor = seed.length > 0 ? getOldestMatchTime(seed) : Date.now();
            const chunk = await fetchHistoryPage(uid, cursor);
            if (!isViewingUid(uid)) return;

            if (chunk.length === 0) {
                markArchiveFullySynced(uid);
                return;
            }

            await LocalDB.saveMatches(uid, chunk);
            mergeHistoryIntoUi(chunk, uid);
            if (chunk.length < MATCHES_PER_PAGE) {
                markArchiveFullySynced(uid);
            }
        } catch (e) {
            console.error('Lazy history page fetch failed:', e);
        } finally {
            lazyHistoryFetchInFlightRef.current = false;
            setIsFetchingHistoryPage(false);
        }
    }, [fetchHistoryPage, mergeHistoryIntoUi, isViewingUid]);

    const downloadHistoryInBackground = useCallback(async (
        uid: string,
        startCursor: number,
        generation: number,
    ) => {
        if (isArchiveFullySynced(uid)) return;

        setIsDownloadingArchive(true);
        setDownloadProgress(0);

        let cursor = startCursor;
        let totalDownloaded = 0;

        try {
            while (true) {
                if (archiveSyncGenerationRef.current !== generation) return;

                const chunk = await fetchHistoryPage(uid, cursor);
                if (chunk.length === 0) {
                    markArchiveFullySynced(uid);
                    break;
                }

                await LocalDB.saveMatches(uid, chunk);
                mergeHistoryIntoUi(chunk, uid);
                totalDownloaded += chunk.length;
                setDownloadProgress((prev) => prev + chunk.length);

                if (chunk.length < 20) {
                    markArchiveFullySynced(uid);
                    break;
                }

                const oldestInChunk = Math.min(...chunk.map((m) => m.startTime || m.endTime || cursor));
                if (oldestInChunk >= cursor) {
                    markArchiveFullySynced(uid);
                    break;
                }
                cursor = oldestInChunk;
                await new Promise((resolve) => setTimeout(resolve, 100));
            }

            if (totalDownloaded > 0) {
                showTemporaryStatus(t('sync.archiveComplete', { count: totalDownloaded }));
            }
        } catch (e) {
            console.error('History background sync failed:', e);
        } finally {
            if (archiveSyncGenerationRef.current === generation) {
                setIsDownloadingArchive(false);
            }
        }
    }, [fetchHistoryPage, mergeHistoryIntoUi, t]);

    const runHistorySyncPipeline = useCallback(async (uid: string, generation: number) => {
        await flushHistoryFromLocal(uid);
        if (archiveSyncGenerationRef.current !== generation) return;
        if (!isViewingUid(uid)) return;

        historyFlushEnabledRef.current = true;

        const localUid = getLocalUid();
        const isOwnAccount = localUid && String(localUid) === String(uid);
        if (!isOwnAccount) return;

        if (isArchiveFullySynced(uid)) return;

        const seedMatches = historyRef.current.length > 0
            ? historyRef.current
            : await LocalDB.getMatchesByUid(uid);
        if (archiveSyncGenerationRef.current !== generation) return;
        if (!isViewingUid(uid)) return;

        const startCursor = seedMatches.length > 0
            ? getOldestMatchTime(seedMatches)
            : Date.now();

        void downloadHistoryInBackground(uid, startCursor, generation);
    }, [flushHistoryFromLocal, downloadHistoryInBackground, isViewingUid, getLocalUid]);

    useEffect(() => {
        if (!user.uid || isViewingOwnAccount || mainTab !== 'DASHBOARD') return;
        if (isArchiveFullySynced(user.uid)) return;

        const neededMatches = currentPage * MATCHES_PER_PAGE;
        if (filteredHistory.length >= neededMatches) return;

        void fetchLazyHistoryPage(user.uid);
    }, [
        user.uid,
        isViewingOwnAccount,
        mainTab,
        currentPage,
        filteredHistory.length,
        fetchLazyHistoryPage,
    ]);

    useEffect(() => {
        if (!user.uid || currentMatches.length === 0) return;
        currentMatches.slice(0, 3).forEach((match) => prefetchMatchDetail(match.matchId));
    }, [user.uid, currentMatches, prefetchMatchDetail]);

    useEffect(() => {
        if (typeof overwolf === 'undefined') return;

        const onMessageReceived = (message: { id?: string; content?: MatchSavedPayload | string }) => {
            if (message.id !== MATCH_SAVED_MESSAGE) return;

            let payload: MatchSavedPayload | null = null;
            if (typeof message.content === 'string') {
                try {
                    payload = JSON.parse(message.content) as MatchSavedPayload;
                } catch {
                    return;
                }
            } else if (message.content && typeof message.content === 'object') {
                payload = message.content as MatchSavedPayload;
            }
            if (!payload?.uid || !payload?.matchId) return;

            void syncMatchFromStore(payload);
        };

        overwolf.windows.onMessageReceived.addListener(onMessageReceived);
        return () => overwolf.windows.onMessageReceived.removeListener(onMessageReceived);
    }, [syncMatchFromStore]);

    useEffect(() => {
        if (!user.uid) return;

        historyFlushEnabledRef.current = false;
        setDownloadProgress(0);
        setIsDownloadingArchive(false);

        const generation = ++archiveSyncGenerationRef.current;
        void runHistorySyncPipeline(user.uid, generation);

        return () => {
            archiveSyncGenerationRef.current += 1;
        };
    }, [user.uid, runHistorySyncPipeline]);

    useEffect(() => {
        if (!user.uid || !historyFlushEnabledRef.current) return;
        void flushHistoryFromLocal(user.uid);
    }, [mainTab, currentPage, activeTab, selectedSeasonId, wholeSeason, flushHistoryFromLocal, user.uid]);

    const handleHeaderDoubleClick = () => {
        if (typeof overwolf === 'undefined') return;
        overwolf.windows.getCurrentWindow((res) => {
            if (res.success && res.window) {
                const win = res.window;
                if (win.stateEx === "maximized" || win.state === "Maximized") {
                    overwolf.windows.restore(win.id);
                } else {
                    overwolf.windows.maximize(win.id);
                }
            }
        });
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', width: '100vw', height: '100vh', background: 'var(--color-bg-main)', fontFamily: "'Segoe UI', sans-serif", overflow: 'hidden', color: 'var(--color-text-primary)', boxSizing: 'border-box', border: isMaximized ? 'none' : '1px solid var(--color-border-light)' }}>
            <style>{`
                @keyframes spin {
                    from { transform: rotate(0deg); }
                    to { transform: rotate(360deg); }
                }
                .spin-animation {
                    animation: spin 1s linear infinite;
                }
            `}</style>
            
            {!isMaximized && (
                <ResizeHandles insetRight={showDesktopAds ? ADS_RAIL_WIDTH : 0} />
            )}

            {/* Title bar sits above driver.js overlay (STORE-QA #4). */}
            <div
                id="apex-title-bar"
                onDoubleClick={handleHeaderDoubleClick}
                onMouseDown={(e) => {
                    const target = e.target as HTMLElement;
                    if (target.closest('button, select, input, a, [data-no-window-drag]')) return;
                    overwolf.windows.getCurrentWindow((result) => {
                        if (result.success && result.window) overwolf.windows.dragMove(result.window.id);
                    });
                }}
                style={{ height: '35px', background: 'var(--color-bg-top-bar)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'default', flexShrink: 0, userSelect: 'none', position: 'relative', zIndex: 100000001 } as React.CSSProperties }>
                
                <div style={{ paddingLeft: '15px', fontSize: fs.bodySm, fontWeight: 'bold', color: 'var(--color-text-muted)', letterSpacing: '1px', display: 'flex', alignItems: 'center' }}>
                    <img src="/icons/IconMouseOver.png" style={{ width: '18px', height: '18px', marginRight: '8px', objectFit: 'contain' }} />
                    {t('app.title')}
                </div>
                
                <div style={{ display: 'flex', alignItems: 'center', gap: space[5], paddingRight: '0px' }}>
                    <HotkeyReminder />
                    <AppSelect
                        sizeVariant="sm"
                        value={i18n.language}
                        onChange={(e) => {
                            const newLang = e.target.value;
                            i18n.changeLanguage(newLang);
                            localStorage.setItem('app_language', newLang);
                        }}
                        title="Select Language"
                    >
                        {APP_LANGUAGES.map(({ code, label }) => (
                            <option key={code} value={code}>{label}</option>
                        ))}
                    </AppSelect>

                    <WindowControls />
                </div>
            </div>

            <div style={{ flex: 1, display: 'flex', overflow: 'hidden', position: 'relative' }}>
                <div style={{ flex: '0 0 70px', background: 'var(--color-bg-nav)', borderRight: '1px solid var(--color-border)', zIndex: 20, display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: '20px' }}>
                    <Navigation
                        activeTab={mainTab}
                        onTabChange={setMainTab}
                        mergeRecords
                        showLabels
                        showPremiumEntry={!isPremium}
                    />
                </div>

                <div style={{ flex: 8, display: 'flex', flexDirection: 'column', background: 'var(--color-bg-panel)', minWidth: 0, position: 'relative', overflow: 'hidden' }}>
                    <NetworkStatus />
                    <OverlayHealthBanner />
                    
                    <div style={{ height: '60px', borderBottom: '1px solid var(--color-border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: isNarrowLayout ? '0 12px' : '0 30px', background: 'var(--color-bg-sub-header)', gap: space[4], flexShrink: 0, minWidth: 0 }}>    
                        <div style={{ fontWeight: 'bold', fontSize: isNarrowLayout ? fs.titleSm : '20px', color: 'var(--color-text-secondary)', display: 'flex', alignItems: 'center', gap: space[4], minWidth: 0, overflow: 'hidden' }}>
                            <span style={{ display: 'flex', alignItems: 'center', gap: space[4], minWidth: 0, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>
                            {(mainTab === "DASHBOARD" || mainTab === "STATISTICS") ? (
                                <>
                                    <FaUser color="var(--color-text-muted)" /> {t('nav.records', { defaultValue: 'Records' })}
                                </>
                            ) :
                             mainTab === "FAVORITES" ? <><FaStar color="var(--color-text-muted)"/> {t('nav.favorites')}</> :
                             mainTab === "TIER_TABLE" ? <><FaThList color="var(--color-text-muted)"/> {t('nav.tierTable')}</> :
                             <><FaCog color="var(--color-text-muted)"/> {t('nav.settings')}</>}
                            </span>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: isNarrowLayout ? space[4] : '15px', flexShrink: 0 }}>
                            {isDownloadingArchive && (
                                <div style={{ fontSize: fs.bodySm, color: 'var(--color-warning)', display: 'flex', alignItems: 'center', gap: space[3], marginRight: isNarrowLayout ? 0 : '10px' }} title={`${t('sync.syncingArchive')} (${downloadProgress})`}>
                                    <FaSync className="spin-animation" />
                                    {!isNarrowLayout && <>{t('sync.syncingArchive')} ({downloadProgress})</>}
                                </div>
                            )}

                            {!(mainTab === "DASHBOARD" || mainTab === "STATISTICS") && (
                                <button 
                                    onClick={handleManualRefresh} 
                                    disabled={refreshCooldown > 0} 
                                    style={{ 
                                        background: 'transparent',
                                        border: 'none',
                                        cursor: refreshCooldown > 0 ? 'not-allowed' : 'pointer', 
                                        color: refreshCooldown > 0 ? 'var(--color-border-light)' : 'var(--color-text-dim)', 
                                        display: 'flex', 
                                        alignItems: 'center', 
                                        justifyContent: 'center', 
                                        padding: '5px',
                                        transition: 'color 0.2s, transform 0.2s',
                                        fontSize: fs.title
                                    }} 
                                    onMouseEnter={(e) => { 
                                        if(refreshCooldown === 0) {
                                            e.currentTarget.style.color = 'var(--color-text-primary)'; 
                                            e.currentTarget.style.transform = 'scale(1.1) rotate(180deg)'; 
                                        }
                                    }}
                                    onMouseLeave={(e) => { 
                                        if(refreshCooldown === 0) {
                                            e.currentTarget.style.color = 'var(--color-text-dim)';
                                            e.currentTarget.style.transform = 'scale(1) rotate(0deg)';
                                        }
                                    }}
                                    title={refreshCooldown > 0 ? t('controls.waitSec', { sec: refreshCooldown }) : t('controls.refresh')}
                                >
                                    <FaSync size={18} />
                                </button>
                            )}

                            <div style={{ marginLeft: '5px' }}>
                                <GameStatusIndicator />
                            </div>
                        </div>
                    </div>
                
                    <div style={{
                        flex: 1,
                        minHeight: 0,
                        minWidth: 0,
                        position: 'relative',
                        overflow: 'hidden',
                        display: 'flex',
                        flexDirection: 'column',
                    }}>
                        {isProfileLoading && (mainTab === "DASHBOARD" || mainTab === "STATISTICS") && (
                            <ProfileLoadingOverlay label={t('search.loadingProfile')} />
                        )}
                    <div ref={mainScrollRef} style={{
                        padding: isNarrowLayout ? '16px' : '30px',
                        // Not toggled while a profile loads: flipping hidden ↔ auto tears down and
                        // rebuilds the scroll layer (full re-raster). ProfileLoadingOverlay sits over
                        // this scroller outside it, so wheel input can't scroll it meanwhile.
                        overflowY: mainTab === 'TIER_TABLE' ? 'hidden' : 'auto',
                        overflowX: 'hidden',
                        // Opaque on purpose: tiles of this scroll layer that aren't rastered yet are
                        // filled with its background — transparent made CEF show them white.
                        background: 'var(--color-bg-main)',
                        flex: 1,
                        height: '100%',
                        minHeight: 0,
                        position: 'relative',
                        minWidth: 0,
                        boxSizing: 'border-box',
                    }}>
                    <div style={{
                        width: '100%',
                        maxWidth: CONTENT_MAX_WIDTH,
                        marginLeft: 'auto',
                        marginRight: 'auto',
                        boxSizing: 'border-box',
                        minWidth: 0,
                        height: mainTab === 'TIER_TABLE' ? '100%' : undefined,
                    }} data-catalog-bounds="content">
                        {isDemo && (mainTab === "DASHBOARD" || mainTab === "STATISTICS") && (
                            <DemoBanner done={demoTasks} onStartTour={startDemoTour} onDismiss={dismissDemo} />
                        )}
                        {demoHandoff && (mainTab === "DASHBOARD" || mainTab === "STATISTICS") && (
                            <div role="status" style={{ display: 'flex', alignItems: 'center', gap: space[6], marginBottom: 16, padding: '10px 16px', borderRadius: radius.xl, border: '1px solid color-mix(in srgb, var(--color-success) 45%, var(--color-border))', background: 'color-mix(in srgb, var(--color-success) 10%, var(--color-bg-card))', fontSize: fs.body, color: 'var(--color-text-secondary)' }}>
                                <span style={{ flex: 1, minWidth: 0 }}>
                                    {t('demo.handoff', { defaultValue: 'Your account was detected — showing your own records now.' })}
                                </span>
                                <button type="button" onClick={() => setDemoHandoff(false)} aria-label={t('controls.close', { defaultValue: 'Close' })} style={{ border: 'none', background: 'transparent', color: 'var(--color-text-muted)', cursor: 'pointer', fontSize: fs.bodyLg }}>✕</button>
                            </div>
                        )}
                        {(mainTab === "DASHBOARD" || mainTab === "STATISTICS") && (
                            <InlineProfileSection
                                controls={{
                                    // tightControls: narrowest content (free 1080) — tab icons off, smaller mode labels, so long
                                    // translations (es: Estadísticas, Clasificatorio) still fit the profile column.
                                    // Matches ↔ Statistics, filling the profile column.
                                    tabs: (
                                        <div role="tablist" style={{ ...segmentedGroup, width: '100%' }}>
                                            {([
                                                { id: 'DASHBOARD', domId: 'records-matches', icon: <FaList size={12} />, label: t('records.matches', { defaultValue: 'Matches' }) },
                                                { id: 'STATISTICS', domId: 'nav-statistics', icon: <FaChartBar size={12} />, label: t('nav.statistics') },
                                            ] as const).map(({ id, domId, icon, label }) => {
                                                const active = mainTab === id;
                                                return (
                                                    <button
                                                        key={id}
                                                        id={domId}
                                                        role="tab"
                                                        aria-selected={active}
                                                        title={label}
                                                        onMouseDown={(e) => e.preventDefault()}
                                                        onClick={() => setMainTab(id)}
                                                        style={{
                                                            // Width follows the label, leftover width is shared: long labels (es: Estadísticas) still fit.
                                                            flex: '1 1 auto', minWidth: 0, overflow: 'hidden',
                                                            display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: space[3],
                                                            padding: '0 8px', minHeight: controlH.sm,
                                                            borderRadius: radius.xs, border: 'none', cursor: 'pointer',
                                                            fontSize: fs.body, fontWeight: 700, whiteSpace: 'nowrap',
                                                            background: active ? 'var(--color-accent)' : 'transparent',
                                                            color: active ? 'var(--color-text-primary)' : 'var(--color-text-muted)',
                                                            outline: 'none', boxShadow: 'none',
                                                            transition: 'background 0.15s, color 0.15s',
                                                        }}
                                                    >
                                                        {tightControls ? null : icon}<span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    ),
                                    // Mode filter, filling the profile column (four equal buttons).
                                    mode: (
                                        <div style={{ ...segmentedGroup, width: '100%' }}>
                                            {(["BR", "RANKED", "TRIO", "DUO"] as const).map(tab => (
                                                <button
                                                    key={tab}
                                                    className="btn-tab"
                                                    aria-pressed={activeTab === tab}
                                                    onMouseDown={(e) => e.preventDefault()}
                                                    onClick={() => setActiveTab(tab)}
                                                    style={{
                                                        flex: '1 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis',
                                                        padding: tightControls ? '0 3px' : '0 6px', minHeight: controlH.sm, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                                                        fontSize: tightControls ? fs.caption : fs.label, fontWeight: 'bold',
                                                        border: 'none', borderRadius: radius.xs, cursor: 'pointer',
                                                        background: activeTab === tab ? 'var(--color-bg-card-hover)' : 'transparent',
                                                        color: activeTab === tab ? 'var(--color-text-primary)' : 'var(--color-text-faint)',
                                                        outline: 'none', boxShadow: 'none',
                                                        whiteSpace: 'nowrap',
                                                    }}
                                                >
                                                    {/* BR covers every BR mode — show the same "All" wording as Statistics. */}
                                                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                        {t(`statistics.modes.${tab === 'BR' ? 'all' : tab.toLowerCase()}`)}
                                                    </span>
                                                </button>
                                            ))}
                                        </div>
                                    ),
                                    // Season select (takes the free width) + split buttons, filling the stats column.
                                    season: (
                                        <SeasonPicker
                                            fill
                                            seasons={pickerSeasons}
                                            selectedSeasonId={selectedSeasonId}
                                            wholeSeason={wholeSeason}
                                            compact={isNarrowLayout}
                                            onChange={({ seasonId, wholeSeason: whole }) => {
                                                setSelectedSeasonId(seasonId);
                                                setWholeSeason(whole);
                                                storeWholeSeason(whole);
                                                if (mainScrollRef.current) {
                                                    mainScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
                                                }
                                            }}
                                        />
                                    ),
                                }}
                                searchSlot={
                                    <SearchBar
                                        onSearch={handleSearch}
                                        isSearching={isSearching}
                                        resetKey={searchResetKey}
                                        recent={recentSearches}
                                        onSelectRecent={(profile) => {
                                            void handleSelectUser({
                                                uid: profile.uid,
                                                name: profile.name,
                                                rankName: profile.rankName,
                                                rankScore: profile.rankScore,
                                                level: profile.level,
                                                prestige: profile.prestige,
                                                legend: profile.legend,
                                            });
                                        }}
                                        onRemoveRecent={(uid) => setRecentSearches(removeRecentSearch('app', uid))}
                                        onClearRecent={() => setRecentSearches(clearRecentSearches('app'))}
                                    />
                                }
                                statusMessage={statusMessage}
                                user={viewUser}
                                history={viewHistory}
                                trendHistory={filteredHistory}
                                wholeSeason={wholeSeason}
                                isFavorite={isCurrentFavorite}
                                isPinned={user.uid !== null && user.uid === pinnedUid}
                                hasPinnedUser={!!pinnedUid}
                                onReturnToPinned={() => { if (pinnedUid) handleSelectUser({ uid: pinnedUid }); }}
                                onToggleFavorite={handleToggleFavorite}
                                onTogglePin={handleTogglePin}
                                onRefresh={handleManualRefresh}
                                refreshCooldown={refreshCooldown}
                                compact={isNarrowLayout}
                                isPremium={effectivePremium}
                                showFavoritePin={!isDemo}
                            />
                        )}
                        {mainTab === "FAVORITES" ? (
                            <>
                                {favorites.length === 0 ? (
                                    <div style={{ textAlign: 'center', color: 'var(--color-text-faint)', marginTop: '50px', fontSize: fs.bodyLg }}>{t('favorites.empty')}<br/></div>
                                ) : (
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '15px' }}>
                                        {favorites.map(fav => (
                                            <div key={fav.uid} onClick={() => { if (fav.uid) void handleSelectUser({ ...fav, uid: fav.uid }); }} style={{ background: 'var(--color-bg-card)', padding: '20px', borderRadius: radius.lg, border: '1px solid var(--color-border)', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', transition: 'transform 0.2s, background 0.2s', position: 'relative' }} onMouseEnter={e => { e.currentTarget.style.background = 'var(--color-bg-card-hover)'; e.currentTarget.style.transform = 'translateY(-2px)'; }} onMouseLeave={e => { e.currentTarget.style.background = 'var(--color-bg-card)'; e.currentTarget.style.transform = 'translateY(0)'; }}>
                                                <div onClick={(e) => { e.preventDefault(); e.stopPropagation(); if (fav.uid) handleRemoveFavorite(fav.uid); }} style={{ position: 'absolute', top: '10px', right: '10px', width: '24px', height: '24px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.3)', color: 'var(--color-text-muted)', fontSize: fs.bodyLg, transition: 'all 0.2s', zIndex: 100 }} onMouseEnter={e => { e.currentTarget.style.background = 'var(--color-accent-hover)'; e.currentTarget.style.color = 'var(--color-text-primary)'; }} onMouseLeave={e => { e.currentTarget.style.background = 'rgba(0,0,0,0.4)'; e.currentTarget.style.color = 'var(--color-text-dim)'; }}>✕</div>
                                                <img src={`/images/${(fav.legend || 'unknown').toLowerCase()}.png`} alt={fav.name} style={{ width: '60px', height: '60px', borderRadius: '50%', objectFit: 'cover', marginBottom: '10px', border: '2px solid var(--color-border-light)', background: 'var(--color-bg-deep)' }} onError={(e) => { (e.target as HTMLImageElement).src = '/images/unknown.png'; }} />
                                                <div style={{ fontSize: fs.title, fontWeight: 'bold', color: 'var(--color-text-primary)', marginBottom: '5px', textAlign: 'center', width: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{fav.name}</div>
                                                <div style={{ fontSize: fs.bodySm, color: 'var(--color-text-muted)' }}> Lv.{fav.level + 500 * fav.prestige} / {fav.rankScore} RP / {fav.rankName==='Apex Predator' ? t('favorites.predator') : fav.rankName || t('favorites.unranked')}</div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </>
                        ) : mainTab === "STATISTICS" ? (
                            <StatisticsTab 
                                isPremium={effectivePremium} 
                                selectedSeasonId={selectedSeasonId}
                                wholeSeason={wholeSeason}
                                seasons={SEASONS}
                                profileUid={isDemo ? null : user.uid}
                                profileName={viewUser.name}
                                statsRefreshToken={statsRefreshToken}
                                demoMatches={isDemo && demoProfile ? demoProfile.history : null}
                                mode={activeTab === 'BR' ? 'ALL' : (activeTab as 'RANKED' | 'TRIO' | 'DUO')}
                            />
                        ) : mainTab === "TIER_TABLE" ? (
                            <div style={{ width: '100%', height: '100%', minHeight: 0, overflow: 'hidden' }}>
                                <TierTableTab />
                            </div>
                        ) : mainTab === "SETTINGS" ? (
                            <SettingsTab />
                        ) : (
                            <>
                                {expandedMatchIds.length > 0 && (
                                    // Sticky: follows the scroll so a long expanded list can be collapsed from anywhere.
                                    // Wrapper ignores pointer events so the cards scrolling under it stay clickable.
                                    // Zero height: the button hangs upward into the scroller's top padding instead of
                                    // taking a row, so opening the first match no longer pushes the whole list down.
                                    <div style={{ position: 'sticky', top: COLLAPSE_ALL_TOP_PX + COLLAPSE_ALL_HEIGHT_PX - COLLAPSE_ALL_DROP_PX, zIndex: 30, height: 0, display: 'flex', justifyContent: 'flex-end', alignItems: 'flex-end', pointerEvents: 'none' }}>
                                        <button
                                            onClick={collapseAll}
                                            style={{
                                                pointerEvents: 'auto',
                                                height: COLLAPSE_ALL_HEIGHT_PX,
                                                boxSizing: 'border-box',
                                                lineHeight: 1,
                                                flexShrink: 0,
                                                marginBottom: -COLLAPSE_ALL_DROP_PX,
                                                background: 'var(--color-bg-card)',
                                                border: '1px solid var(--color-border-light)',
                                                color: 'var(--color-text-secondary)',
                                                padding: '5px 12px',
                                                cursor: 'pointer',
                                                borderRadius: radius.full,
                                                fontSize: fs.label,
                                                fontWeight: 700,
                                                boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
                                            }}
                                        >
                                            {t('controls.collapseAll')}
                                        </button>
                                    </div>
                                )}
                                {firstRecordId && mainTab === 'DASHBOARD' && history[0]?.matchId === firstRecordId && (
                                    <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 12, padding: '12px 16px', borderRadius: radius.xl, border: '1px solid color-mix(in srgb, var(--color-accent) 45%, var(--color-border))', background: 'color-mix(in srgb, var(--color-accent) 12%, var(--color-bg-card))' }}>
                                        <span style={{ fontSize: fs.bodySm, fontWeight: 900, color: 'var(--color-accent)', whiteSpace: 'nowrap' }}>
                                            {t('firstRun.recordedTitle', { defaultValue: 'First match recorded!' })}
                                        </span>
                                        <span style={{ flex: 1, minWidth: 0, fontSize: fs.body, color: 'var(--color-text-secondary)' }}>
                                            {t('firstRun.recordedDesc', { defaultValue: 'Every match from now on lands here automatically. Use the share button to post it.' })}
                                        </span>
                                        <button type="button" onClick={() => setFirstRecordId(null)} aria-label={t('controls.close', { defaultValue: 'Close' })} style={{ border: 'none', background: 'transparent', color: 'var(--color-text-muted)', cursor: 'pointer', fontSize: fs.bodyLg }}>✕</button>
                                    </div>
                                )}
                                {!isDemo && history.length === 0 && (!user.uid || isViewingOwnAccount) ? (
                                    <FirstRunPanel onStartTutorial={startTutorial} onTryDemo={!user.uid ? reopenDemo : undefined} />
                                ) : filteredHistory.length === 0 ? (
                                    <div
                                        onMouseDown={(e) => {
                                            const target = e.target as HTMLElement;
                                            if (target.closest('button, a, input, select')) return;
                                            if (typeof overwolf === 'undefined') return;
                                            overwolf.windows.getCurrentWindow((result) => {
                                                if (result.success && result.window) overwolf.windows.dragMove(result.window.id);
                                            });
                                        }}
                                        style={{ display: 'flex', flexDirection: 'column', textAlign: 'center', padding: '40px', color: 'var(--color-text-subtle)', border: '2px dashed var(--color-border)', borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', cursor: 'default' }}
                                    >
                                        <>
                                            <div style={{ marginBottom: '15px', fontSize: fs.bodyLg, lineHeight: '1.5', color: 'var(--color-text-muted)' }}>{t('match.emptyTitle')}<br />{t('match.emptyDesc')}</div>
                                            <button onClick={startTutorial} style={{ background: 'var(--color-warning)', color: 'var(--color-text-primary)', border: 'none', padding: '10px 20px', borderRadius: radius.sm, fontSize: fs.body, fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: space[4], boxShadow: '0 4px 6px rgba(0,0,0,0.2)', transition: 'transform 0.2s, background 0.2s' }} onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--color-warning-hover)'; e.currentTarget.style.transform = 'translateY(-2px)'; }} onMouseLeave={(e) => { e.currentTarget.style.background = 'var(--color-warning)'; e.currentTarget.style.transform = 'translateY(0)'; }}>
                                                <FaQuestionCircle /> {t('controls.tutorial')}
                                            </button>
                                        </>
                                    </div>
                                ) : (
                                    <div style={{ position: 'relative' }}>
                                        {isDownloadingArchive && (
                                            <ProfileLoadingOverlay label={`${t('sync.syncingArchive')} (${downloadProgress})`} />
                                        )}
                                    {/* pt: room for incomplete badge poking above the first card corner */}
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: space[6], paddingTop: '8px' }}>
                                        {currentMatches.map((match) => {
                                            const isIncomplete = isIncompleteMatchStats(match);
                                            const displayRank = (match.placement === 1 || match.placement === '1') ? 1 : match.placement;
                                            const isExpanded = expandedMatchIds.includes(match.matchId);
                                            const legendFile = (match.legend || "unknown").toLowerCase();
                                            const timePart = getRelativeTime(match.endTime || match.startTime);
                                            const timeLabel = formatRelativeTime(timePart, t);
                                            const gameMode = getModeDisplayLabel(match.mode);
                                            const modeColor = getModeColor(match.mode);
                                            const rowComparison = recentComparisons.get(match.matchId) ?? null;
                                            const formatStat = (value: number | null | undefined) =>
                                                isIncomplete || value == null ? '-' : value;
                                            const incompleteSignals = Array.isArray(match.missingSignals)
                                                ? match.missingSignals
                                                    .map((signal: string) => t(`match.missingSignals.${signal}`, { defaultValue: signal }))
                                                    .filter(Boolean)
                                                    .join(', ')
                                                : '';
                                            const incompleteTooltip = incompleteSignals
                                                ? t('match.dataQualityTooltip', { signals: incompleteSignals })
                                                : t('match.dataQualityIncomplete');
                                            return (
                                                <div key={match.matchId} data-match-id={match.matchId} style={{ position: 'relative', borderRadius: radius.md }}>
                                                    {isIncomplete && (
                                                        <span
                                                            title={incompleteTooltip}
                                                            onClick={(e) => e.stopPropagation()}
                                                            aria-label={incompleteTooltip}
                                                            style={{
                                                                position: 'absolute',
                                                                /* Center on the left-bar / top-edge corner; may poke slightly outside the card */
                                                                left: '3px',
                                                                top: 0,
                                                                zIndex: 5,
                                                                width: '18px',
                                                                height: '18px',
                                                                display: 'flex',
                                                                alignItems: 'center',
                                                                justifyContent: 'center',
                                                                transform: 'translate(-50%, -45%)',
                                                                cursor: 'help',
                                                                pointerEvents: 'auto',
                                                            }}
                                                        >
                                                            {/* High-contrast badge: crimson triangle + white bang (readable on orange bar) */}
                                                            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden style={{ display: 'block', flexShrink: 0, filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.75))' }}>
                                                                <path fill="#e74c3c" stroke="rgba(0,0,0,0.35)" strokeWidth="0.8" d="M12 2.2L22.8 21.2H1.2L12 2.2z" />
                                                                <rect x="11" y="8.2" width="2" height="7.2" rx="0.6" fill="#fff" />
                                                                <rect x="11" y="17.2" width="2" height="2.2" rx="0.6" fill="#fff" />
                                                            </svg>
                                                        </span>
                                                    )}
                                                    <div style={{ background: 'var(--color-bg-card)', borderRadius: radius.md, overflow: 'hidden', boxShadow: '0 2px 5px rgba(0,0,0,0.2)', border: '1px solid var(--color-border)' }}>
                                                    <div
                                                        role="button"
                                                        tabIndex={0}
                                                        aria-expanded={isExpanded}
                                                        onPointerDown={() => prefetchMatchDetail(match.matchId)}
                                                        onClick={() => { void handleMatchToggle(match.matchId); }}
                                                        onKeyDown={(e) => {
                                                            if (e.target !== e.currentTarget) return;
                                                            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); prefetchMatchDetail(match.matchId); e.currentTarget.click(); }
                                                        }}
                                                        style={{ display: 'flex', alignItems: 'center', padding: isNarrowLayout ? '12px 12px' : '15px 20px', cursor: 'pointer', borderLeft: `6px solid ${isIncomplete ? 'var(--color-warning)' : getRankColor(displayRank)}`, background: isExpanded ? 'var(--color-bg-card-hover)' : 'var(--color-bg-card)', transition: 'background 0.2s', opacity: loadingDetailMatchId === match.matchId ? 0.75 : 1, minWidth: 0, gap: isNarrowLayout ? space[5] : undefined }}
                                                    >
                                                        <div style={{ position: 'relative', width: isNarrowLayout ? '42px' : '50px', height: isNarrowLayout ? '42px' : '50px', marginRight: isNarrowLayout ? 0 : '20px', flexShrink: 0 }}>
                                                            <div style={{ width: '100%', height: '100%', borderRadius: radius.lg, background: 'var(--color-bg-sub-header)', overflow: 'hidden', border: '2px solid var(--color-border-light)' }}>
                                                                <img src={`/images/${legendFile}.png`} alt={match.legend || "?"} style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scale(1.1)' }} onError={(e) => { (e.target as HTMLImageElement).src = '/images/unknown.png'; }} />
                                                            </div>
                                                            <div style={{ position: 'absolute', top: 0, left: 0, background: 'color-mix(in srgb, var(--color-bg-deep) 80%, transparent)', color: 'var(--color-text-secondary)', fontSize: fs.caption, padding: '2px 4px', borderBottomRightRadius: '5px', fontWeight: 'bold', lineHeight: '1', whiteSpace: 'nowrap', pointerEvents: 'none' }}>{timeLabel}</div>
                                                        </div>
                                                        <div style={{
                                                            flex: 1,
                                                            display: 'grid',
                                                            /* Rank needs less width → frees space for map/mode/stats when narrow */
                                                            gridTemplateColumns: !isNarrowLayout
                                                                ? 'minmax(0, 0.7fr) minmax(0, 1.1fr) minmax(0, 1.35fr) repeat(4, minmax(0, 1fr))'
                                                                : showAllMatchColumns
                                                                    ? 'minmax(0, 0.55fr) minmax(0, 1.15fr) minmax(0, 1.35fr) minmax(0, 0.95fr) repeat(3, minmax(0, 0.85fr))'
                                                                    : 'minmax(0, 0.55fr) minmax(0, 1.15fr) minmax(0, 1.35fr) minmax(0, 0.95fr) minmax(0, 0.85fr)',
                                                            gap: isNarrowLayout ? space[3] : space[5],
                                                            alignItems: 'center',
                                                            minWidth: 0,
                                                        }}>
                                                            <div style={{ minWidth: 0 }}>
                                                                <div style={{ fontSize: fs.caption, color: 'var(--color-text-muted)' }}>{t('match.rank')}</div>
                                                                <div style={{
                                                                    fontWeight: 'bold',
                                                                    fontSize: isNarrowLayout ? fs.bodyLg : fs.title,
                                                                    // Same tier color as the row's left bar, so the bar reads as "placement".
                                                                    color: isIncomplete ? 'var(--color-text-faint)' : getRankColor(displayRank),
                                                                }}>
                                                                    {isIncomplete || displayRank == null || displayRank === '' ? '-' : `#${displayRank}`}
                                                                </div>
                                                                {/* Ranked RP change — server fills it from GEP player_stats after the match. */}
                                                                {match.rpProcessed && typeof match.rpChange === 'number' && String(match.mode || '').toLowerCase().includes('ranked') ? (
                                                                    <div
                                                                        title={typeof match.rankScore === 'number' ? `${formatNumber(match.rankScore)} RP` : undefined}
                                                                        style={{
                                                                            fontSize: fs.caption,
                                                                            fontWeight: 700,
                                                                            lineHeight: 1.2,
                                                                            whiteSpace: 'nowrap',
                                                                            fontVariantNumeric: 'tabular-nums',
                                                                            color: match.rpChange > 0
                                                                                ? 'var(--color-success)'
                                                                                : match.rpChange < 0 ? 'var(--color-danger)' : 'var(--color-text-muted)',
                                                                        }}
                                                                    >
                                                                        {match.rpChange > 0 ? `+${match.rpChange}` : match.rpChange} RP
                                                                    </div>
                                                                ) : null}
                                                            </div>
                                                            <div style={{ minWidth: 0 }}><div style={{ fontSize: fs.caption, color: 'var(--color-text-muted)' }}>{t('match.gamemode')}</div><div style={{ fontWeight: 'bold', fontSize: isNarrowLayout ? fs.bodySm : fs.bodyLg, color: modeColor, textTransform: 'uppercase', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={gameMode}>{gameMode}</div></div>
                                                            <div style={{ overflow: 'hidden', minWidth: 0 }}><div style={{ fontSize: fs.caption, color: 'var(--color-text-muted)' }}>{t('match.map')}</div><div style={{ fontWeight: 'bold', color: 'var(--color-text-dim)', fontSize: isNarrowLayout ? fs.bodySm : fs.bodyLg, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' }} title={normalizeMapDisplayName(match.map)}>{normalizeMapDisplayName(match.map)}</div></div>
                                                            <div style={{ minWidth: 0 }}><div style={{ fontSize: fs.caption, color: 'var(--color-text-muted)' }}>{t('match.damage')}</div><div style={{ fontWeight: 'bold', color: isIncomplete || match.damage == null ? 'var(--color-text-faint)' : getAvgDamageColor(match.damage), fontSize: isNarrowLayout ? fs.bodyLg : fs.title }}>{isIncomplete || match.damage == null ? '-' : Math.round(match.damage)}</div></div>
                                                            <div style={{ minWidth: 0 }}><div style={{ fontSize: fs.caption, color: 'var(--color-text-muted)' }}>{t('match.kills')}</div><div style={{ fontWeight: 'bold', color: isIncomplete ? 'var(--color-text-faint)' : 'var(--color-text-primary)', fontSize: isNarrowLayout ? fs.bodyLg : fs.title }}>{formatStat(match.kills)}</div></div>
                                                            {showAllMatchColumns && (
                                                                <>
                                                                    <div style={{ minWidth: 0 }}><div style={{ fontSize: fs.caption, color: 'var(--color-text-muted)' }}>{t('match.assists')}</div><div style={{ fontWeight: 'bold', color: isIncomplete ? 'var(--color-text-faint)' : 'var(--color-text-primary)', fontSize: isNarrowLayout ? fs.bodyLg : fs.title }}>{formatStat(match.assists)}</div></div>
                                                                    <div style={{ minWidth: 0 }}><div style={{ fontSize: fs.caption, color: 'var(--color-text-muted)' }}>{t('match.knocks')}</div><div style={{ fontWeight: 'bold', color: isIncomplete ? 'var(--color-text-faint)' : 'var(--color-text-primary)', fontSize: isNarrowLayout ? fs.bodyLg : fs.title }}>{formatStat(match.knocks)}</div></div>
                                                                </>
                                                            )}
                                                        </div>
                                                        <div style={{ fontSize: fs.bodySm, color: 'var(--color-text-faint)', marginLeft: '10px', flexShrink: 0, transition: 'transform 0.3s', transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)' }}>▼</div>
                                                    </div>

                                                    <MatchAccordion open={isExpanded} onOpened={scrollMatchIntoView}>
                                                        {(settled) => (
                                                            <MatchDetailBody
                                                                match={match}
                                                                isPremium={effectivePremium}
                                                                isExpanded={isExpanded}
                                                                mapReady={settled}
                                                                modeLabel={gameMode}
                                                                modeColor={modeColor}
                                                                comparison={rowComparison}
                                                                onUserSelect={isDemo ? undefined : handleSelectUser}
                                                            />
                                                        )}
                                                    </MatchAccordion>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                        {(totalPages > 1 || isFetchingHistoryPage) && (
                                            <div style={{ 
                                                display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '15px', 
                                                marginTop: '10px', padding: '15px 0', borderTop: '1px solid var(--color-border)'
                                            }}>
                                                <button
                                                    onClick={() => {
                                                        setCurrentPage(1);
                                                        mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                                                    }}
                                                    disabled={effectiveCurrentPage === 1}
                                                    style={{
                                                        padding: '8px 14px', background: effectiveCurrentPage === 1 ? 'var(--color-bg-card-hover)' : 'var(--color-border-light)',
                                                        color: effectiveCurrentPage === 1 ? 'var(--color-text-faint)' : 'var(--color-text-primary)', border: 'none',
                                                        borderRadius: radius.sm, cursor: effectiveCurrentPage === 1 ? 'not-allowed' : 'pointer',
                                                        fontWeight: 'bold', transition: 'background 0.2s'
                                                    }}
                                                >
                                                    {t('controls.first', { defaultValue: '« First' })}
                                                </button>

                                                <button
                                                    onClick={() => {
                                                        setCurrentPage(p => Math.max(1, p - 1));
                                                        mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                                                    }} 
                                                    disabled={effectiveCurrentPage === 1}
                                                    style={{ 
                                                        padding: '8px 20px', background: effectiveCurrentPage === 1 ? 'var(--color-bg-card-hover)' : 'var(--color-border-light)', 
                                                        color: effectiveCurrentPage === 1 ? 'var(--color-text-faint)' : 'var(--color-text-primary)', border: 'none', 
                                                        borderRadius: radius.sm, cursor: effectiveCurrentPage === 1 ? 'not-allowed' : 'pointer',
                                                        fontWeight: 'bold', transition: 'background 0.2s'
                                                    }}
                                                >
                                                    {t('controls.prev')}
                                                </button>
                                                
                                                <span style={{ fontSize: fs.bodyLg, color: 'var(--color-text-dim)', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: space[4] }}>
                                                    {t('controls.page')} <span style={{color: 'var(--color-text-primary)'}}>{effectiveCurrentPage}</span> {t('controls.of')} {totalPages}
                                                    {isFetchingHistoryPage && <FaSync className="spin-animation" size={12} />}
                                                </span>
                                                
                                                <button 
                                                    onClick={() => {
                                                        setCurrentPage(p => Math.min(totalPages, p + 1));
                                                        mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                                                    }} 
                                                    disabled={effectiveCurrentPage === totalPages}
                                                    style={{ 
                                                        padding: '8px 20px', background: effectiveCurrentPage === totalPages ? 'var(--color-bg-card-hover)' : 'var(--color-border-light)', 
                                                        color: effectiveCurrentPage === totalPages ? 'var(--color-text-faint)' : 'var(--color-text-primary)', border: 'none', 
                                                        borderRadius: radius.sm, cursor: effectiveCurrentPage === totalPages ? 'not-allowed' : 'pointer',
                                                        fontWeight: 'bold', transition: 'background 0.2s'
                                                    }}
                                                >
                                                    {t('controls.next')}
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                    </div>
                    </div>
                </div>
                {showDesktopAds && <AdsRail paused={adsPaused} />}
                <PremiumDialog />
            </div>
            {showSearchModal && (
                <PlayerSelectionModal 
                    candidates={searchCandidates} 
                    onSelect={handleSelectUser} 
                    onSearchApi={handleApiSearch} 
                    onClose={() => { 
                        setShowSearchModal(false); 
                        setIsSearching(false); 
                    }} 
                />
            )}
        </div>
    );
};

export default App;