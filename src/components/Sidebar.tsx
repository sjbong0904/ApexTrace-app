import React, { useMemo, useState, useEffect, useRef, useLayoutEffect } from 'react';
import {
    FaStar, FaRegStar, FaThumbtack, FaUndo, FaSkull, FaShieldAlt,
    FaRunning, FaFistRaised, FaMedal, FaCrown, FaCode, FaTrophy,
    FaGem, FaUserTag, FaFire, FaUserSecret, FaHandsHelping, FaSync
} from 'react-icons/fa';
import { GiBullets, GiGunshot } from 'react-icons/gi';
import { useTranslation } from 'react-i18next';
import { hasUsableMatchStats, type MatchHistory } from '../utils/match';
import { formatFullRankName, isKnownLegend } from '../utils/helpers';
import { formatNumber } from '../utils/formatNumber';
import { getWeaponTagTheme, getLegendImageId, getWeaponImageId, getWeaponDisplayName, type WeaponTagTier } from '../utils/weaponTheme';
import ProfileTagIcon from './ProfileTagIcon';
import ProfileRecordView from './ProfileRecordView';
import { hasAccountRecord } from '../utils/accountRecord';
import { useAccountStats } from '../hooks/useAccountStats';
import { fs, space, radius, FAVORITE_STAR, controlH } from '../theme';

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

interface SidebarProps {
    user: UserData;
    history: MatchHistory[];
    isFavorite: boolean;
    isPinned: boolean;
    hasPinnedUser: boolean;
    onToggleFavorite: () => void;
    onTogglePin: () => void;
    onReturnToPinned: () => void;
    /** Manual refresh, shown to the right of the player name. */
    onRefresh?: () => void;
    refreshCooldown?: number;
    /** panel = old full-height sidebar; inline = card inside main scroll */
    layout?: 'panel' | 'inline';
    /** Smaller avatar/padding for narrow side-by-side layouts */
    dense?: boolean;
    /** Hide pin / favorite controls (web shell). */
    showFavoritePin?: boolean;
    /** Premium: profile ↔ account record (GEP all-time / ranked season) switch. */
    isPremium?: boolean;
}

type CardView = 'PROFILE' | 'RECORD';

/** Stacked profile/record layer: hidden layer still takes space, so the cell height never changes. */
const swapLayerStyle = (active: boolean): React.CSSProperties => ({
    gridArea: '1 / 1',
    width: '100%',
    minWidth: 0,
    alignSelf: 'start',
    opacity: active ? 1 : 0,
    visibility: active ? 'visible' : 'hidden',
    pointerEvents: active ? 'auto' : 'none',
    transition: active ? 'opacity 0.15s ease' : 'opacity 0.15s ease, visibility 0s linear 0.15s',
});
const CARD_VIEW_STORAGE_KEY = 'apex_profile_card_view';
const readCardView = (): CardView => {
    try { return localStorage.getItem(CARD_VIEW_STORAGE_KEY) === 'RECORD' ? 'RECORD' : 'PROFILE'; } catch { return 'PROFILE'; }
};

interface PlayerTag {
    label: string;
    desc: string;
    icon: React.ReactNode;
    color: string;
    score: number;
    bgGradient?: string;
    isRole?: boolean;
    glow?: string;
    themeColor?: string;
    weaponTier?: WeaponTagTier;
    shineGradient?: string;
    imageId?: string;
    imageType?: 'legend' | 'weapon';
}

interface RoleTagConfig {
    label: string;
    icon: React.ReactNode;
    bg: string;
    color: string;
    themeColor: string;
    glow: string;
    score: number;
    isRole: boolean;
}

const getDynamicGradient = (name: string): string => {
    const gradients = [
        'linear-gradient(135deg, #4158D0 0%, #C850C0 46%, #FFCC70 100%)',
        'linear-gradient(135deg, #00dbde 0%, #fc00ff 100%)',
        'linear-gradient(135deg, #f12711 0%, #f5af19 100%)',
        'linear-gradient(135deg, #11998e 0%, #38ef7d 100%)',
        'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
        'linear-gradient(135deg, #ff0844 0%, #ffb199 100%)',
        'linear-gradient(135deg, #FDC830 0%, #F37335 100%)',
        'linear-gradient(135deg, #00c6ff 0%, #0072ff 100%)',
        'linear-gradient(135deg, #141E30 0%, #243B55 100%)',
        'linear-gradient(135deg, #870000 0%, #190A05 100%)',
        'linear-gradient(135deg, #232526 0%, #414345 100%)',
        'linear-gradient(135deg, #757F9A 0%, #D7DDE8 100%)',
        'linear-gradient(135deg, #0BA360 0%, #3CBA92 100%)',
        'linear-gradient(135deg, #5C258D 0%, #4389A2 100%)',
        'linear-gradient(135deg, #3E5151 0%, #DECBA4 100%)',
    ];
    let hash = 2166136261;
    for (let i = 0; i < name.length; i++) {
        hash ^= name.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return gradients[Math.abs(hash) % gradients.length];
};

const ROLE_ICONS: Record<string, React.ReactNode> = {
    dev: <FaCode />,
    pro: <FaTrophy />,
    tester: <FaGem />,
    contributor: <FaStar />,
    default: <FaUserTag />,
};

const getRoleTagConfig = (role: string): RoleTagConfig => {
    const lower = role.toLowerCase();
    if (['dev', 'developer', 'admin'].includes(lower))
        return { label: 'DEVELOPER', icon: ROLE_ICONS.dev, bg: 'linear-gradient(110deg, #021a1c 25%, #00f2fe 50%, #021a1c 75%)', color: '#e0fbff', themeColor: '#00f2fe', glow: 'rgba(0, 242, 254, 0.7)', score: 9999, isRole: true };
    if (['pro', 'predator', 'player'].includes(lower))
        return { label: 'PRO PLAYER', icon: ROLE_ICONS.pro, bg: 'linear-gradient(110deg, #2b0505 25%, #ff0844 50%, #2b0505 75%)', color: '#ffebef', themeColor: '#ff0844', glow: 'rgba(255, 8, 68, 0.7)', score: 9999, isRole: true };
    if (['tester', 'test', 'alpha'].includes(lower))
        return { label: 'ALPHA USER', icon: ROLE_ICONS.tester, bg: 'linear-gradient(110deg, #2b2005 25%, #FDC830 50%, #2b2005 75%)', color: '#fff9e6', themeColor: '#FDC830', glow: 'rgba(253, 200, 48, 0.7)', score: 9999, isRole: true };
    if (['contributor', 'partner', 'creator'].includes(lower))
        return { label: 'Partner', icon: ROLE_ICONS.contributor, bg: 'linear-gradient(110deg, #1a052b 25%, #b224ef 50%, #1a052b 75%)', color: '#faedff', themeColor: '#b224ef', glow: 'rgba(178, 36, 239, 0.7)', score: 9999, isRole: true };
    return { label: role.toUpperCase(), icon: ROLE_ICONS.default, bg: 'linear-gradient(110deg, #1a1a1a 25%, #bdc3c7 50%, #1a1a1a 75%)', color: '#f0f0f0', themeColor: '#bdc3c7', glow: 'rgba(189, 195, 199, 0.7)', score: 9999, isRole: true };
};

/*
 * Badge shine sweeps once when the badge appears and again on hover — never on an infinite loop.
 * background-position is not compositor-animated: an infinite animation kept the renderer producing
 * frames (~270/s) while the app sat idle, and on high-refresh monitors those presents showed up as
 * white flicker. At 200% the repeating 200%-wide gradient lines up with 0%, so no fill-mode is needed.
 * The hover keyframes are a copy under another name so the animation restarts on hover.
 */
const SIDEBAR_STYLES = `
    @keyframes roleShine {
        from { background-position: -200% center; }
        to { background-position: 200% center; }
    }
    @keyframes roleShineHover {
        from { background-position: -200% center; }
        to { background-position: 200% center; }
    }
    .role-badge { background-size: 200% auto !important; animation: roleShine 2s linear 1; }
    .role-badge:hover { animation: roleShineHover 2s linear 1; }
    .weapon-god-badge {
        background-size: 200% auto !important;
        animation: roleShine 0.9s linear 1;
    }
    .weapon-god-badge:hover { animation: roleShineHover 0.9s linear 1; }
    .tag-item:hover { transform: translateY(-2px); transition: transform 0.2s; }
    .sidebar-refresh-btn:not(:disabled):hover { color: var(--color-text-primary) !important; transform: rotate(180deg); }
`;

const Sidebar: React.FC<SidebarProps> = ({
    user, history, isFavorite, isPinned, hasPinnedUser,
    onToggleFavorite, onTogglePin, onReturnToPinned,
    onRefresh, refreshCooldown = 0,
    showFavoritePin = true,
    layout = 'panel',
    dense = false,
    isPremium = false,
}) => {
    const { t } = useTranslation();
    const isInline = layout === 'inline';
    const account = useAccountStats(isPremium ? user?.uid ?? null : null);
    const [storedCardView, setStoredCardView] = useState<CardView>(readCardView);
    const canShowRecord = isPremium && hasAccountRecord(account);
    // Falls back to the profile when this account has no GEP snapshot.
    const cardView: CardView = canShowRecord ? storedCardView : 'PROFILE';
    const chooseCardView = (next: CardView) => {
        setStoredCardView(next);
        try { localStorage.setItem(CARD_VIEW_STORAGE_KEY, next); } catch { /* per-viewer convenience only */ }
    };
    const [viewMode, setViewMode] = useState<'compact' | 'medium'>(() =>
        typeof window !== 'undefined' && window.innerHeight <= 800 ? 'compact' : 'medium',
    );
    const nameRef = useRef<HTMLDivElement>(null);
    const rootRef = useRef<HTMLDivElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);
    const effectiveMode = dense || viewMode === 'compact' ? 'compact' : 'medium';
    /** Min-height windows: fewer tags so profile card height stays near stats card. */
    const maxTags = effectiveMode === 'compact' ? 3 : 5;

    const playerTags = useMemo((): PlayerTag[] => {
        const tags: PlayerTag[] = [];

        if (user.role) {
            const config = getRoleTagConfig(user.role);
            tags.push({
                label: config.label,
                desc: "Special identity in ApexTrace",
                icon: config.icon,
                color: config.color,
                score: config.score,
                bgGradient: config.bg,
                isRole: config.isRole,
                glow: config.glow,
                themeColor: config.themeColor
            });
        }

        if (!history || history.length < 3) return tags.slice(0, maxTags);
        const recent = history.slice(0, 20);
        const totalGames = recent.length;

        let totalKills = 0, totalDamage = 0, totalPlacement = 0, totalWins = 0, totalTop5 = 0, totalAssists = 0;
        const legendStats: Record<string, { count: number; kills: number; placement: number }> = {};
        const weaponStats: Record<string, { count: number; kills: number; damage: number }> = {};

        recent.forEach(match => {
            if (!hasUsableMatchStats(match)) return;
            const k = match.kills || 0;
            const d = match.damage || 0;
            const a = match.assists || 0;
            const p = typeof match.placement === 'number' ? match.placement : 20;
            totalKills += k; totalDamage += d; totalPlacement += p; totalAssists += a;
            if (p === 1) totalWins++;
            if (p <= 5) totalTop5++;
            // Unknown/missing legend buckets pollute tags; volume (kills/games) still counts above.
            const legendName = match.legend;
            if (legendName && isKnownLegend(legendName)) {
                if (!legendStats[legendName]) legendStats[legendName] = { count: 0, kills: 0, placement: 0 };
                legendStats[legendName].count++;
                legendStats[legendName].kills += k;
                legendStats[legendName].placement += p;
            }
            [match.loadout?.primary, match.loadout?.secondary].forEach(rawName => {
                if (!rawName || rawName === 'unknown' || rawName === 'none') return;
                const key = rawName;
                if (!weaponStats[key]) weaponStats[key] = { count: 0, kills: 0, damage: 0 };
                weaponStats[key].count++;
                weaponStats[key].damage += d;
            });
            const combat = match.weaponCombat || {};
            const combatKeys = Object.keys(combat);
            if (combatKeys.length > 0) {
                combatKeys.forEach(key => {
                    if (!weaponStats[key]) weaponStats[key] = { count: 0, kills: 0, damage: 0 };
                    // Dropped weapons with kills still count as a pick for tag math.
                    if (weaponStats[key].count === 0) weaponStats[key].count = 1;
                    weaponStats[key].kills += combat[key]?.kills || 0;
                });
            } else {
                // Legacy matches without weaponCombat: keep previous loadout attribution.
                [match.loadout?.primary, match.loadout?.secondary].forEach(rawName => {
                    if (!rawName || rawName === 'unknown' || rawName === 'none') return;
                    if (!weaponStats[rawName]) weaponStats[rawName] = { count: 0, kills: 0, damage: 0 };
                    weaponStats[rawName].kills += k;
                });
            }
        });

        const avgKills = totalKills / totalGames;
        const avgDmg = totalDamage / totalGames;
        const avgRank = totalPlacement / totalGames;
        const avgAssists = totalAssists / totalGames;
        const winRate = totalWins / totalGames;
        const top5Rate = totalTop5 / totalGames;

        if (avgKills >= 6 || avgDmg >= 2000)
            tags.push({ label: t('sidebar.tags.playstyle.grimReaper.label'), desc: t('sidebar.tags.playstyle.grimReaper.desc'), icon: <FaSkull />, color: '#fff', score: 110, bgGradient: 'linear-gradient(135deg, #870000 0%, #190a05 100%)' });
        if (winRate >= 0.20)
            tags.push({ label: t('sidebar.tags.playstyle.champion.label'), desc: t('sidebar.tags.playstyle.champion.desc'), icon: <FaTrophy />, color: '#fff', score: 105, bgGradient: 'linear-gradient(135deg, #FDC830 0%, #F37335 100%)' });
        if (avgKills >= 4)
            tags.push({ label: t('sidebar.tags.playstyle.killMove.label'), desc: t('sidebar.tags.playstyle.killMove.desc'), icon: <FaFistRaised />, color: '#fff', score: 95, bgGradient: 'linear-gradient(135deg, #cb2d3e 0%, #ef473a 100%)' });
        else if (avgKills >= 2)
            tags.push({ label: t('sidebar.tags.playstyle.fighter.label'), desc: t('sidebar.tags.playstyle.fighter.desc'), icon: <FaFistRaised />, color: '#e67e22', score: 70 });
        if (avgDmg >= 1200)
            tags.push({ label: t('sidebar.tags.playstyle.mainDps.label'), desc: t('sidebar.tags.playstyle.mainDps.desc'), icon: <GiBullets />, color: '#fff', score: 92, bgGradient: 'linear-gradient(135deg, #ff7e5f 0%, #feb47b 100%)' });
        else if (avgDmg >= 700)
            tags.push({ label: t('sidebar.tags.playstyle.bruiser.label'), desc: t('sidebar.tags.playstyle.bruiser.desc'), icon: <GiBullets />, color: '#ff9ff3', score: 65 });
        if (avgAssists >= 3.5)
            tags.push({ label: t('sidebar.tags.playstyle.teamPlayer.label'), desc: t('sidebar.tags.playstyle.teamPlayer.desc'), icon: <FaHandsHelping />, color: '#fff', score: 85, bgGradient: 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)' });
        if (top5Rate >= 0.5)
            tags.push({ label: t('sidebar.tags.playstyle.top5Machine.label'), desc: t('sidebar.tags.playstyle.top5Machine.desc'), icon: <FaShieldAlt />, color: '#fff', score: 90, bgGradient: 'linear-gradient(135deg, #11998e 0%, #38ef7d 100%)' });
        else if (top5Rate >= 0.3)
            tags.push({ label: t('sidebar.tags.playstyle.consistent.label'), desc: t('sidebar.tags.playstyle.consistent.desc'), icon: <FaRunning />, color: '#2ecc71', score: 60 });
        if (avgRank >= 14 && avgDmg >= 600)
            tags.push({ label: t('sidebar.tags.playstyle.hotDropper.label'), desc: t('sidebar.tags.playstyle.hotDropper.desc'), icon: <FaFire />, color: '#e74c3c', score: 75 });
        if (avgRank <= 8 && avgDmg <= 250)
            tags.push({ label: t('sidebar.tags.playstyle.survivor.label'), desc: t('sidebar.tags.playstyle.survivor.desc'), icon: <FaUserSecret />, color: '#95a5a6', score: 60 });

        Object.entries(weaponStats).forEach(([key, wstats]) => {
            const pickRate = wstats.count / totalGames;
            const avgWpnKills = wstats.kills / wstats.count;
            const avgWpnDmg = wstats.damage / wstats.count;
            const weaponLocalizedName = getWeaponDisplayName(key);

            if (pickRate >= 0.3 && (avgWpnKills >= 5 || avgWpnDmg >= 1200)) {
                const theme = getWeaponTagTheme(key, 'god');
                tags.push({
                    label: `${weaponLocalizedName}${t('sidebar.tags.suffix.god')}`,
                    desc: t('sidebar.tags.desc.weaponGod'),
                    icon: <FaCrown />,
                    color: theme.color,
                    score: 97,
                    bgGradient: theme.bgGradient,
                    shineGradient: theme.shineGradient,
                    themeColor: theme.themeColor,
                    weaponTier: 'god',
                    imageId: getWeaponImageId(key),
                    imageType: 'weapon',
                });
            } else if (pickRate >= 0.3 && (avgWpnKills >= 2.5 || avgWpnDmg >= 700)) {
                const theme = getWeaponTagTheme(key, 'master');
                tags.push({
                    label: `${weaponLocalizedName}${t('sidebar.tags.suffix.master')}`,
                    desc: t('sidebar.tags.desc.weaponMaster'),
                    icon: <GiGunshot />,
                    color: theme.color,
                    score: 90,
                    bgGradient: theme.bgGradient,
                    themeColor: theme.themeColor,
                    weaponTier: 'master',
                    imageId: getWeaponImageId(key),
                    imageType: 'weapon',
                });
            } else if (pickRate >= 0.35) {
                const theme = getWeaponTagTheme(key, 'user');
                tags.push({
                    label: `${weaponLocalizedName}${t('sidebar.tags.suffix.user')}`,
                    desc: t('sidebar.tags.desc.weaponUser'),
                    icon: <GiGunshot />,
                    color: theme.color,
                    score: 72,
                    themeColor: theme.themeColor,
                    weaponTier: 'user',
                    imageId: getWeaponImageId(key),
                    imageType: 'weapon',
                });
            }
        });

        Object.entries(legendStats).forEach(([name, lstats]) => {
            const pickRate = lstats.count / totalGames;
            const avgLegRank = lstats.placement / lstats.count;
            const avgLegKills = lstats.kills / lstats.count;
            const legendKey = name.toLowerCase().replace(/[^a-z]/g, '');
            const legendLocalizedName = t(`sidebar.legendNames.${legendKey}`, name);

            if (pickRate >= 0.8)
                tags.push({ label: `${legendLocalizedName}${t('sidebar.tags.suffix.oneTrick')}`, desc: t('sidebar.tags.desc.legendOneTrick'), icon: <FaGem />, color: '#fff', score: 98, bgGradient: getDynamicGradient(legendKey), imageId: getLegendImageId(name), imageType: 'legend' });
            else if (pickRate >= 0.3 && (avgLegRank <= 5 || avgLegKills >= 3))
                tags.push({ label: `${legendLocalizedName}${t('sidebar.tags.suffix.master')}`, desc: t('sidebar.tags.desc.legendMaster'), icon: <FaMedal />, color: '#fff', score: 96, bgGradient: getDynamicGradient(legendKey), imageId: getLegendImageId(name), imageType: 'legend' });
            else if (pickRate >= 0.4)
                tags.push({ label: `${legendLocalizedName}${t('sidebar.tags.suffix.main')}`, desc: t('sidebar.tags.desc.legendMain'), icon: <FaStar />, color: '#a29bfe', score: 76, imageId: getLegendImageId(name), imageType: 'legend' });
        });

        const MAX_WEAPON_TAGS = 2;
        const MAX_LEGEND_TAGS = 1;
        let weaponCount = 0;
        let legendCount = 0;

        return tags
            .sort((a, b) => b.score - a.score)
            .filter((tag) => {
                if (tag.imageType === 'weapon') {
                    if (weaponCount >= MAX_WEAPON_TAGS) return false;
                    weaponCount += 1;
                } else if (tag.imageType === 'legend') {
                    if (legendCount >= MAX_LEGEND_TAGS) return false;
                    legendCount += 1;
                }
                return true;
            })
            .slice(0, maxTags);
    }, [history, user.role, t, maxTags]);

    useEffect(() => {
        // Desktop min_size.height is 780 — treat near-min as compact for layout + tag cap.
        const handleResize = () => {
            setViewMode(window.innerHeight <= 800 ? 'compact' : 'medium');
        };
        handleResize();
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    // onRefresh 포함: 새로고침 버튼 표시 여부가 이름 영역 너비에 영향을 줌
    useLayoutEffect(() => {
        const el = nameRef.current;
        if (!el) return;
        const maxFontSize = effectiveMode === 'compact' ? 18 : 24;
        let currentSize = maxFontSize;
        el.style.fontSize = `${currentSize}px`;
        while (el.scrollWidth > el.clientWidth && currentSize > 12) {
            currentSize--;
            el.style.fontSize = `${currentSize}px`;
        }
    }, [user.name, effectiveMode, onRefresh, cardView]);

    if (!user || !user.uid) {
        return (
            <div style={{
                width: '100%',
                height: isInline ? '100%' : '100%',
                minHeight: isInline ? 200 : undefined,
                background: isInline ? 'transparent' : 'var(--color-bg-main)',
                color: 'var(--color-text-secondary)',
                display: 'flex',
                flexDirection: 'column',
                borderRight: isInline ? 'none' : '1px solid var(--color-border)',
                alignItems: 'center',
                justifyContent: 'center',
            }}>
                <div style={{ opacity: 0.3, textAlign: 'center', padding: '20px' }}>
                    <img src="/images/unknown.png" alt="Logo" style={{ width: '80px', marginBottom: '15px', filter: 'grayscale(100%)' }} />
                    <div style={{ fontSize: fs.titleLg, fontWeight: 'bold' }}>ApexTrace</div>
                    <span style={{ fontSize: fs.bodySm, fontWeight: 'normal', lineHeight: '1.4', display: 'block' }}>{t('sidebar.emptyNotice')}</span>
                </div>
            </div>
        );
    }

    const getRankAsset = (rankName: string): string => {
        if (!rankName || rankName === '-' || rankName === 'Waiting...' || rankName === 'Unranked')
            return '/images/unranked.png';
        const tier = rankName.split(' ')[0].toLowerCase();
        if (tier === 'apex')
            return '/images/predator.png';
        return `/images/${tier}.png`;
    };

    const rankIcon = getRankAsset(user.rankName || '');
    const displayRankName = user.rankName === 'Apex Predator'
        ? t('favorites.predator')
        : formatFullRankName(user.rankName, user.rankDiv);
    const legendName = user.legend ? user.legend.toLowerCase() : 'unknown';
    const displayImage = `/images/${legendName}.png`;
    const avatarSize = dense ? '56px' : effectiveMode === 'compact' ? '72px' : '100px';
    const rankIconSize = dense ? '24px' : effectiveMode === 'compact' ? '28px' : '40px';
    const containerPadding = effectiveMode === 'compact' ? '20px 15px' : '30px 20px';
    const showReturnBtn = showFavoritePin && !isPinned && hasPinnedUser;
    /** Icon buttons next to the name (refresh, back to pinned): one control height in both densities. */
    const btnSize = 28;
    const btnGap = dense ? 6 : 8;
    const totalLevel = ((user.prestige || 0) * 500) + (user.level || 0);
    // GEP player_stats only (local player, or someone who has used the app).
    const hasXp = typeof user.currentXp === 'number' && typeof user.neededXp === 'number' && user.neededXp > 0;
    const xpPct = hasXp ? Math.min(100, Math.max(0, (user.currentXp! / user.neededXp!) * 100)) : 0;
    const xpLabel = hasXp
        ? t('favorites.xpProgress', {
            current: formatNumber(user.currentXp!),
            needed: formatNumber(user.neededXp!),
            defaultValue: '{{current}} / {{needed}} XP',
        })
        : '';

    const inlinePadding = dense ? '12px 10px' : effectiveMode === 'compact' ? '14px 12px' : '20px 16px';
    const avatarBorder = dense ? '3px' : '4px';
    const avatarMarginBottom = dense ? 8 : 15;
    const rankMarginBottom = dense ? 10 : 20;

    return (
        <div
            id="sidebar-profile"
            ref={rootRef}
            style={{
                width: '100%',
                height: '100%',
                background: isInline ? 'transparent' : 'var(--color-bg-main)',
                color: 'var(--color-text-secondary)',
                display: 'flex',
                flexDirection: 'column',
                borderRight: isInline ? 'none' : '1px solid var(--color-border)',
                position: 'relative',
            }}
        >
            <style>{SIDEBAR_STYLES}</style>

            <div ref={contentRef} style={{ padding: isInline ? inlinePadding : containerPadding, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>

                {showFavoritePin && (
                <div style={{ position: 'absolute', top: dense ? 8 : 15, width: '100%', padding: dense ? '0 10px' : '0 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', left: 0, boxSizing: 'border-box', zIndex: 10, overflow: 'hidden', maxWidth: '100%' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: space[2] }}>
                        <button
                            onClick={onTogglePin}
                            title={isPinned ? t('controls.unpin') : t('controls.pin')}
                            style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: dense ? fs.title : 20, color: isPinned ? 'var(--color-success)' : 'var(--color-text-subtle)', transform: isPinned ? 'rotate(-45deg)' : 'rotate(0deg)', transition: 'color 0.2s ease, transform 0.2s ease', padding: '5px', filter: isPinned ? 'drop-shadow(0 0 5px rgba(46, 204, 113, 0.5))' : 'none' }}
                        >
                            <FaThumbtack />
                        </button>
                        {showReturnBtn && (
                            <button
                                onClick={onReturnToPinned}
                                title={t('controls.returnToPinned')}
                                aria-label={t('controls.returnToPinned')}
                                style={{ width: `${btnSize}px`, height: `${btnSize}px`, minWidth: `${btnSize}px`, minHeight: `${btnSize}px`, borderRadius: '50%', background: 'var(--color-success)', border: 'none', color: 'var(--color-text-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, cursor: 'pointer', flexShrink: 0, transition: 'all 0.2s', boxShadow: '0 2px 5px rgba(46, 204, 113, 0.4)' }}
                            >
                                <FaUndo size={dense ? 10 : 12} />
                            </button>
                        )}
                    </div>
                    <button
                        onClick={onToggleFavorite}
                        title={t('nav.favorites')}
                        style={{ minWidth: controlH.icon, minHeight: controlH.icon, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'none', border: 'none', cursor: 'pointer', fontSize: dense ? fs.titleLg : fs.heading, color: isFavorite ? FAVORITE_STAR : 'var(--color-text-subtle)', transition: 'color 0.2s ease', transform: 'none', padding: '5px', filter: isFavorite ? 'drop-shadow(0 0 5px rgba(241, 196, 15, 0.5))' : 'none' }}
                    >
                        {isFavorite ? <FaStar /> : <FaRegStar />}
                    </button>
                </div>
                )}

                <div style={{ width: avatarSize, height: avatarSize, borderRadius: '50%', border: `${avatarBorder} solid var(--color-border)`, overflow: 'hidden', background: 'var(--color-bg-deep)', marginBottom: avatarMarginBottom, marginTop: dense ? 4 : 10, boxShadow: '0 8px 20px rgba(0,0,0,0.3)', flexShrink: 0 }}>
                    <img src={displayImage} alt="Legend" style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scale(1.1)' }} />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', marginBottom: '4px', position: 'relative' }}>
                    {onRefresh && <div style={{ width: `${btnSize}px`, marginRight: `${btnGap}px`, flexShrink: 0 }} />}
                    <div
                        ref={nameRef}
                        style={{ fontWeight: 'bold', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'clip', maxWidth: '100%', lineHeight: '1.2', textAlign: 'center' }}
                    >
                        {user.name}
                    </div>
                    {onRefresh && (
                        <button
                            onClick={onRefresh}
                            disabled={refreshCooldown > 0}
                            title={refreshCooldown > 0 ? t('controls.waitSec', { sec: refreshCooldown }) : t('controls.refresh')}
                            aria-label={t('controls.refresh')}
                            className="sidebar-refresh-btn"
                            style={{ width: `${btnSize}px`, height: `${btnSize}px`, minWidth: `${btnSize}px`, minHeight: `${btnSize}px`, marginLeft: `${btnGap}px`, borderRadius: '50%', background: 'transparent', border: 'none', color: refreshCooldown > 0 ? 'var(--color-border-light)' : 'var(--color-text-dim)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, cursor: refreshCooldown > 0 ? 'not-allowed' : 'pointer', flexShrink: 0, transition: 'color 0.2s, transform 0.2s' }}
                        >
                            <FaSync size={dense ? 12 : 14} />
                        </button>
                    )}
                </div>

                <div style={{ fontSize: dense ? fs.label : fs.body, color: 'var(--color-text-muted)', marginBottom: hasXp || canShowRecord ? (dense ? 6 : 8) : (dense ? 8 : 15), background: 'var(--color-bg-card)', padding: '2px 10px', borderRadius: radius.xl }}>
                    {t('favorites.level')} {totalLevel}
                </div>

                {(hasXp || canShowRecord) && (
                    <div
                        style={{ width: '100%', marginBottom: dense ? 8 : 15, display: 'flex', flexDirection: 'column', gap: space[2] }}
                    >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: space[4], minWidth: 0 }}>
                            {canShowRecord ? (
                                <div
                                    role="tablist"
                                    aria-label={t('profileRecord.switchLabel', { defaultValue: 'Profile card view' })}
                                    style={{
                                        display: 'inline-flex', padding: 2, gap: space[1], borderRadius: radius.full, flexShrink: 0,
                                        background: 'var(--color-bg-deep)', border: '1px solid var(--color-border)',
                                    }}
                                >
                                    {(['PROFILE', 'RECORD'] as const).map((v) => {
                                        const active = cardView === v;
                                        return (
                                            <button
                                                key={v}
                                                type="button"
                                                role="tab"
                                                aria-selected={active}
                                                onMouseDown={(e) => e.preventDefault()}
                                                onClick={() => chooseCardView(v)}
                                                style={{
                                                    padding: dense ? '1px 7px' : '2px 9px', borderRadius: radius.full, border: 'none', cursor: 'pointer',
                                                    fontSize: dense ? fs.captionSm : fs.caption, fontWeight: 700, lineHeight: 1.3, whiteSpace: 'nowrap',
                                                    background: active ? 'var(--color-accent)' : 'transparent',
                                                    color: active ? 'var(--color-text-primary)' : 'var(--color-text-muted)',
                                                    outline: 'none',
                                                }}
                                            >
                                                {v === 'PROFILE'
                                                    ? t('profileRecord.tabProfile', { defaultValue: 'Profile' })
                                                    : t('profileRecord.tabRecord', { defaultValue: 'Record' })}
                                            </button>
                                        );
                                    })}
                                </div>
                            ) : <span />}
                            {hasXp ? (
                                <div title={xpLabel} style={{ fontSize: dense ? fs.captionSm : fs.caption, color: 'var(--color-text-subtle)', textAlign: 'right', lineHeight: 1.2, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>
                                    {xpLabel}
                                </div>
                            ) : null}
                        </div>
                        {hasXp && (
                        <div
                            role="progressbar"
                            aria-label={xpLabel}
                            aria-valuemin={0}
                            aria-valuemax={user.neededXp!}
                            aria-valuenow={user.currentXp!}
                            style={{ height: dense ? 3 : 4, borderRadius: radius.full, background: 'var(--color-bg-card)', border: '1px solid var(--color-border)', overflow: 'hidden', boxSizing: 'content-box' }}
                        >
                            <div style={{ width: `${xpPct}%`, height: '100%', background: 'var(--color-accent, var(--color-warning))', transition: 'width 0.4s ease' }} />
                        </div>
                        )}
                    </div>
                )}

                {/* Both views share one grid cell: the cell keeps the taller one's height,
                    so switching never resizes the card (or the stats card beside it). */}
                <div style={{ display: 'grid', width: '100%' }}>
                {canShowRecord ? (
                    <div
                        aria-hidden={cardView !== 'RECORD'}
                        style={swapLayerStyle(cardView === 'RECORD')}
                    >
                        <ProfileRecordView account={account} dense={dense || effectiveMode === 'compact'} />
                    </div>
                ) : null}
                <div
                    aria-hidden={cardView !== 'PROFILE'}
                    style={{ ...swapLayerStyle(cardView === 'PROFILE'), display: 'flex', flexDirection: 'column', alignItems: 'center' }}
                >

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: dense ? space[3] : space[5], marginBottom: rankMarginBottom, background: 'var(--color-bg-card)', border: '1px solid var(--color-border)', padding: dense ? '6px 10px' : '8px 15px', borderRadius: radius.md, width: '100%', boxSizing: 'border-box' }}>
                    <img src={rankIcon} alt="Rank" style={{ width: rankIconSize, height: rankIconSize, objectFit: 'contain' }} />
                    <div style={{ textAlign: 'left', minWidth: 0 }}>
                        <div style={{ fontSize: dense ? fs.bodySm : fs.titleSm, fontWeight: 'bold', color: 'var(--color-text-secondary)', lineHeight: '1.2', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {displayRankName || t('favorites.unranked')}
                        </div>
                        <div style={{ fontSize: dense ? fs.label : fs.bodySm, color: 'var(--color-warning)', fontWeight: '600' }}>
                            {formatNumber(user.rankScore || 0)} RP
                        </div>
                    </div>
                </div>

                {playerTags.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: space[3], width: '100%' }}>
                        {playerTags.map((tag, idx) => {
                            const isWeaponGod = tag.weaponTier === 'god';
                            const isWeaponMaster = tag.weaponTier === 'master';
                            const isWeaponUser = tag.weaponTier === 'user';
                            const accent = tag.themeColor ?? tag.color;
                            const useGradientBg = isWeaponGod || isWeaponMaster || (!!tag.bgGradient && !isWeaponUser);
                            const iconColor = tag.isRole
                                ? accent
                                : isWeaponUser
                                    ? accent
                                    : useGradientBg
                                        ? '#fff'
                                        : tag.color;
                            const labelColor = tag.isRole
                                ? tag.color
                                : isWeaponUser
                                    ? accent
                                    : useGradientBg
                                        ? '#fff'
                                        : tag.color;

                            return (
                            <div
                                key={idx}
                                className={`tag-item ${tag.isRole ? 'role-badge' : ''} ${isWeaponGod ? 'weapon-god-badge' : ''}`}
                                title={tag.desc}
                                style={{
                                    display: 'flex', alignItems: 'center',
                                    background: isWeaponGod
                                        ? tag.shineGradient
                                        : isWeaponMaster
                                            ? tag.bgGradient
                                            : isWeaponUser
                                                ? 'transparent'
                                                : tag.bgGradient ?? `${tag.color}22`,
                                    padding: '4px 10px', borderRadius: radius.sm,
                                    border: tag.isRole || isWeaponUser || isWeaponGod
                                        ? `1px solid ${accent}`
                                        : useGradientBg
                                            ? '1px solid transparent'
                                            : `1px solid ${tag.color}`,
                                    fontSize: fs.label, cursor: 'help',
                                    boxShadow: tag.isRole
                                        ? `0 0 10px ${tag.glow}, inset 0 0 5px ${tag.glow}`
                                        : isWeaponGod
                                            ? `0 0 10px ${accent}66, inset 0 0 5px ${accent}33`
                                            : isWeaponMaster
                                                ? '0 2px 6px rgba(0,0,0,0.3)'
                                                : 'none',
                                    letterSpacing: tag.isRole ? '1px' : 'normal',
                                }}
                            >
                                <span style={{
                                    color: iconColor,
                                    marginRight: '6px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    filter: tag.isRole || isWeaponGod
                                        ? `drop-shadow(0 0 3px ${accent})`
                                        : 'none',
                                }}>
                                    {tag.imageId && tag.imageType ? (
                                        <ProfileTagIcon
                                            imageId={tag.imageId}
                                            imageType={tag.imageType}
                                            color={labelColor}
                                            fallback={tag.icon}
                                        />
                                    ) : (
                                        tag.icon
                                    )}
                                </span>
                                <span style={{
                                    color: labelColor,
                                    fontWeight: '600',
                                    textShadow: tag.isRole
                                        ? `0 0 6px ${tag.glow}, 0 0 2px #000`
                                        : useGradientBg && !isWeaponUser
                                            ? '0 1px 2px rgba(0,0,0,0.4)'
                                            : 'none',
                                }}>
                                    {tag.label}
                                </span>
                            </div>
                            );
                        })}
                    </div>
                )}
                </div>
                </div>
            </div>
        </div>
    );
};

export default Sidebar;