import React, { useState, useEffect, useRef } from 'react';
import { FaDiscord, FaInfoCircle, FaFolderOpen, FaQuestionCircle, FaChevronRight, FaKeyboard, FaPalette, FaRedo, FaFileAlt } from 'react-icons/fa';
import { ICON_CREDITS, LIBRARY_CREDITS, type CreditEntry } from '../utils/credits';
import { startTutorial } from '../utils/tutorial';
import { resetAppCache } from '../utils/resetApp';
import { useTranslation } from 'react-i18next';
import { useTheme, c, fs, space, radius } from '../theme';
import AppDialog, { type AppDialogMode } from './AppDialog';

const HOTKEY_CONFIGS = [
    {
        name: 'toggle_desktop_window',
        defaultBinding: 'Ctrl+Shift+=',
        cacheKey: 'apextrace_desktop_hotkey',
        titleKey: 'settings.items.desktopHotkeyTitle',
        descKey: 'settings.items.desktopHotkeyDesc',
    },
    {
        name: 'toggle_in_game_window',
        defaultBinding: 'Ctrl+Shift+-',
        cacheKey: 'apextrace_in_game_hotkey',
        titleKey: 'settings.items.inGameHotkeyTitle',
        descKey: 'settings.items.inGameHotkeyDesc',
    },
] as const;

type HotkeyName = typeof HOTKEY_CONFIGS[number]['name'];
type HotkeyBindings = Record<HotkeyName, string>;

interface ParsedHotkey {
    binding: string;
    virtualKey: number;
    modifiers: {
        ctrl?: boolean;
        shift?: boolean;
        alt?: boolean;
    };
}

interface HotkeyBinding {
    name?: string;
    binding?: string;
}

interface GameHotkeys {
    gameId?: number;
    hotkeys?: HotkeyBinding[];
}

interface HotkeyGetResult {
    success?: boolean;
    games?: GameHotkeys[] | Record<string, HotkeyBinding[]>;
    globals?: HotkeyBinding[];
}

const parseHotkeyEvent = (event: KeyboardEvent): ParsedHotkey | null => {
    const modifierKeys = ['Control', 'Shift', 'Alt', 'Meta'];
    if (modifierKeys.includes(event.key)) return null;

    const parts: string[] = [];
    const modifiers = {
        ctrl: event.ctrlKey || undefined,
        shift: event.shiftKey || undefined,
        alt: event.altKey || undefined,
    };

    if (modifiers.ctrl) parts.push('Ctrl');
    if (modifiers.shift) parts.push('Shift');
    if (modifiers.alt) parts.push('Alt');

    let key = event.key;
    const virtualKey = event.keyCode || event.which;
    if (!virtualKey) return null;

    if (event.code === 'Equal') key = '=';
    else if (event.code === 'Minus') key = '-';
    else if (event.code === 'Space') key = 'Space';
    else if (/^Key[A-Z]$/.test(event.code)) key = event.code.replace('Key', '');
    else if (/^Digit\d$/.test(event.code)) key = event.code.replace('Digit', '');
    else if (key.length === 1) key = key.toUpperCase();

    parts.push(key);
    return {
        binding: parts.join('+'),
        virtualKey,
        modifiers,
    };
};

const findBindingByName = (result: HotkeyGetResult, hotkeyName: HotkeyName): string | null => {
    const games = Array.isArray(result.games)
        ? result.games
        : Object.entries(result.games || {}).map(([gameId, hotkeys]) => ({
            gameId: Number(gameId),
            hotkeys,
        }));
    const apexHotkeys = games.find((game) => Number(game.gameId) === 21566)?.hotkeys;
    const gameMatch = Array.isArray(apexHotkeys)
        ? apexHotkeys.find((hotkey) => hotkey.name === hotkeyName)
        : null;

    if (gameMatch?.binding) return gameMatch.binding;

    const globals = Array.isArray(result.globals) ? result.globals : [];
    const globalMatch = globals.find((hotkey) => hotkey.name === hotkeyName);
    return globalMatch?.binding || null;
};

const styles = {
    container: {
        padding: '30px',
        color: 'var(--color-text-secondary)',
        maxWidth: '800px',
        margin: '0 auto',
        fontFamily: "'Segoe UI', sans-serif"
    } as React.CSSProperties,
    sectionTitle: {
        fontSize: fs.body,
        color: 'var(--color-text-muted)',
        fontWeight: 'bold' as const,
        textTransform: 'uppercase' as const,
        marginBottom: '15px',
        letterSpacing: '1px'
    },
    card: {
        background: 'var(--color-bg-card)',
        borderRadius: radius.lg,
        overflow: 'hidden',
        border: '1px solid var(--color-border)'
    } as React.CSSProperties,
    discordCard: {
        background: 'linear-gradient(135deg, #5865F2 0%, #4752C4 100%)',
        borderRadius: radius.xl,
        padding: '25px',
        display: 'flex' as const,
        alignItems: 'center' as const,
        justifyContent: 'space-between' as const,
        boxShadow: '0 4px 15px rgba(88, 101, 242, 0.3)',
        marginBottom: '40px'
    },
    iconBox: {
        background: 'var(--color-border)',
        padding: '10px',
        borderRadius: radius.md,
        marginRight: '15px',
        display: 'flex' as const,
        alignItems: 'center' as const,
        justifyContent: 'center' as const,
        width: '40px',
        height: '40px'
    }
};

interface ActionRowProps {
    icon: React.ReactNode;
    title: string;
    desc: string;
    onClick?: () => void;
    actionElement?: React.ReactNode;
    showArrow?: boolean;
    isLast?: boolean;
}

const ActionRow = ({ icon, title, desc, onClick, actionElement, showArrow = false, isLast = false }: ActionRowProps) => {
    const [isHovered, setIsHovered] = useState(false);

    return (
        <div
            onClick={onClick}
            style={{
                padding: '20px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                cursor: onClick ? 'pointer' : 'default',
                transition: 'background 0.2s',
                background: isHovered && onClick ? c.bgCardHover : 'transparent',
                borderBottom: isLast ? 'none' : `1px solid ${c.border}`
            }}
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
        >
            <div style={{ display: 'flex', alignItems: 'center' }}>
                <div style={styles.iconBox}>{icon}</div>
                <div>
                    <div style={{ fontWeight: 'bold', fontSize: fs.titleSm, color: c.textSecondary }}>{title}</div>
                    <div style={{ fontSize: fs.bodySm, color: c.textMuted }}>{desc}</div>
                </div>
            </div>
            <div>
                {actionElement ?? (showArrow ? <FaChevronRight color={c.textFaint} /> : null)}
            </div>
        </div>
    );
};

// ── Open-source licenses ─────────────────────────────────────────────────────
const linkStyle: React.CSSProperties = {
    background: 'none', border: 'none', padding: 0, cursor: 'pointer', font: 'inherit', color: c.textSecondary, textDecoration: 'underline', textUnderlineOffset: '2px',
};

const CreditRow = ({ entry, onOpen }: { entry: CreditEntry; onOpen: (url: string) => void }) => (
    <li style={{ padding: '8px 0', borderTop: `1px solid ${c.border}`, listStyle: 'none' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: space[6], fontSize: fs.body }}>
            <button type="button" style={{ ...linkStyle, fontWeight: 'bold' }} onClick={() => onOpen(entry.url)}>{entry.name}</button>
            <button type="button" style={{ ...linkStyle, color: c.textMuted, flexShrink: 0 }} onClick={() => onOpen(entry.licenseUrl)}>{entry.license}</button>
        </div>
        {entry.note && <div style={{ fontSize: fs.bodySm, color: c.textMuted, marginTop: '2px' }}>{entry.note}</div>}
    </li>
);

const LicenseList = ({ onOpen }: { onOpen: (url: string) => void }) => {
    const { t } = useTranslation();
    const group = (title: string, entries: CreditEntry[]) => (
        <div style={{ marginBottom: '12px' }}>
            <div style={{ fontSize: fs.bodySm, fontWeight: 'bold', color: c.textSecondary, marginBottom: '4px' }}>{title}</div>
            <ul style={{ margin: 0, padding: 0 }}>
                {entries.map((e) => <CreditRow key={e.name} entry={e} onOpen={onOpen} />)}
            </ul>
        </div>
    );
    return (
        <div style={{ padding: '4px 20px 12px 75px' }}>
            {group(t('settings.licenses.icons', { defaultValue: 'Icons' }), ICON_CREDITS)}
            {group(t('settings.licenses.libraries', { defaultValue: 'Libraries' }), LIBRARY_CREDITS)}
        </div>
    );
};

// ── Theme toggle ─────────────────────────────────────────────────────────────
const ThemeToggle = () => {
    const { t } = useTranslation();
    const { isDark, setThemeById } = useTheme();

    const optionStyle = (active: boolean): React.CSSProperties => ({
        flex: 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: space[4],
        padding: '10px 0',
        borderRadius: radius.md,
        cursor: 'pointer',
        fontWeight: 'bold',
        fontSize: fs.body,
        transition: 'all 0.2s',
        background: active ? 'var(--color-accent)' : 'transparent',
        color: active ? '#ffffff' : 'var(--color-text-muted)',
        userSelect: 'none',
    });

    return (
        <div style={{
            display: 'flex',
            gap: space[2],
            padding: '4px',
            background: 'var(--color-bg-main)',
            borderRadius: radius.lg,
            border: '1px solid var(--color-border)',
        }}>
            <div style={optionStyle(isDark)} onClick={() => setThemeById('dark')}>
                <span style={{ fontSize: fs.titleSm }}>🌙</span>
                {t('settings.theme.dark')}
            </div>
            <div style={optionStyle(!isDark)} onClick={() => setThemeById('light')}>
                <span style={{ fontSize: fs.titleSm }}>☀️</span>
                {t('settings.theme.light')}
            </div>
        </div>
    );
};

const HotkeySettingsRows = () => {
    const { t } = useTranslation();
    const [bindings, setBindings] = useState<HotkeyBindings>(() => {
        return HOTKEY_CONFIGS.reduce((acc, config) => {
            acc[config.name] = localStorage.getItem(config.cacheKey) || config.defaultBinding;
            return acc;
        }, {} as HotkeyBindings);
    });
    const [listeningFor, setListeningFor] = useState<HotkeyName | null>(null);
    const [feedback, setFeedback] = useState<{ hotkeyName: HotkeyName; message: string } | null>(null);

    useEffect(() => {
        if (typeof overwolf === 'undefined' || !overwolf.settings?.hotkeys) return;

        overwolf.settings.hotkeys.get((result) => {
            if (!result?.success) return;
            HOTKEY_CONFIGS.forEach((config) => {
                const binding = findBindingByName(result as HotkeyGetResult, config.name);
                if (!binding) return;
                setBindings((prev) => ({ ...prev, [config.name]: binding }));
                localStorage.setItem(config.cacheKey, binding);
            });
        });

        const onChanged = (event: HotkeyBinding) => {
            const hotkeyName = event.name as HotkeyName;
            const config = HOTKEY_CONFIGS.find((item) => item.name === hotkeyName);
            if (!config || !event.binding) return;
            setBindings((prev) => ({ ...prev, [hotkeyName]: event.binding! }));
            localStorage.setItem(config.cacheKey, event.binding);
        };

        overwolf.settings.hotkeys.onChanged.addListener(onChanged);
        return () => overwolf.settings.hotkeys.onChanged.removeListener(onChanged);
    }, []);

    const assignHotkey = (hotkeyName: HotkeyName, hotkey: ParsedHotkey) => {
        const config = HOTKEY_CONFIGS.find((item) => item.name === hotkeyName);
        if (!config || typeof overwolf === 'undefined' || !overwolf.settings?.hotkeys) return;

        setFeedback({ hotkeyName, message: t('settings.hotkeys.saving', { defaultValue: 'Saving...' }) });

        const finish = (result: { success?: boolean; error?: string }) => {
            if (result?.success) {
                setBindings((prev) => ({ ...prev, [hotkeyName]: hotkey.binding }));
                localStorage.setItem(config.cacheKey, hotkey.binding);
                setFeedback({ hotkeyName, message: t('settings.hotkeys.savedShort', { defaultValue: 'Saved' }) });
                window.setTimeout(() => {
                    setFeedback((current) => current?.hotkeyName === hotkeyName ? null : current);
                }, 1600);
            } else {
                setFeedback({ hotkeyName, message: result?.error || t('settings.hotkeys.failedShort', { defaultValue: 'Failed' }) });
            }
            setListeningFor(null);
        };

        const hotkeysApi = overwolf.settings.hotkeys as unknown as {
            assign?: (...args: unknown[]) => void;
        };

        const payloads = [
            {
                name: hotkeyName,
                gameId: 21566,
                virtualKey: hotkey.virtualKey,
                modifiers: hotkey.modifiers,
            },
            {
                name: hotkeyName,
                gameid: 21566,
                virtualKey: hotkey.virtualKey,
                modifiers: hotkey.modifiers,
            },
        ];

        const tryAssign = (index = 0) => {
            const payload = payloads[index];
            if (!payload || !hotkeysApi.assign) {
                finish({ success: false });
                return;
            }

            hotkeysApi.assign(payload, (result: { success?: boolean; status?: string; error?: string }) => {
                const success = result?.success || result?.status === 'success';
                const canRetry = !success && /find hotkey/i.test(result?.error || '') && index < payloads.length - 1;
                if (canRetry) {
                    tryAssign(index + 1);
                    return;
                }
                finish({ success, error: result?.error });
            });
        };

        try {
            tryAssign();
        } catch {
            finish({ success: false });
        }
    };
    // Latest assignHotkey for the key listener, without re-binding it on every render.
    const assignHotkeyRef = useRef(assignHotkey);
    useEffect(() => {
        assignHotkeyRef.current = assignHotkey;
    });

    useEffect(() => {
        if (!listeningFor) return;

        const handleKeyDown = (event: KeyboardEvent) => {
            event.preventDefault();
            event.stopPropagation();

            if (event.key === 'Escape') {
                setListeningFor(null);
                setFeedback(null);
                return;
            }

            const hotkey = parseHotkeyEvent(event);
            if (!hotkey) return;

            assignHotkeyRef.current(listeningFor, hotkey);
        };

        window.addEventListener('keydown', handleKeyDown, true);
        return () => window.removeEventListener('keydown', handleKeyDown, true);
    }, [listeningFor, t]);

    return (
        <>
            <div>
                {HOTKEY_CONFIGS.map((config) => (
                    <div key={config.name} style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: space[8],
                        padding: '20px',
                        borderBottom: `1px solid ${c.border}`,
                    }}>
                        <div style={{ display: 'flex', alignItems: 'center', minWidth: 0 }}>
                            <div style={styles.iconBox}>
                                <FaKeyboard color="var(--color-warning)" />
                            </div>
                            <div style={{ minWidth: 0 }}>
                                <div style={{ color: c.textSecondary, fontWeight: 'bold', fontSize: fs.titleSm }}>
                                    {t(config.titleKey)}
                                </div>
                                <div style={{ color: c.textMuted, fontSize: fs.bodySm, lineHeight: 1.35 }}>
                                    {t(config.descKey)}
                                </div>
                            </div>
                        </div>
                        <div style={{ display: 'flex', gap: space[4], justifyContent: 'flex-end', alignItems: 'center', flexWrap: 'wrap', minWidth: 'fit-content' }}>
                            <kbd style={{
                                background: 'var(--color-bg-main)',
                                color: 'var(--color-text-primary)',
                                border: `1px solid ${c.borderLight}`,
                                borderRadius: radius.sm,
                                padding: '6px 10px',
                                fontFamily: 'monospace',
                                fontWeight: 800,
                                minWidth: '96px',
                                maxWidth: '150px',
                                textAlign: 'center',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                            }}>
                                {listeningFor === config.name
                                    ? t('settings.hotkeys.listening', { defaultValue: 'Press keys...' })
                                    : bindings[config.name]}
                            </kbd>
                            <button
                                type="button"
                                onClick={() => {
                                    setListeningFor(config.name);
                                    setFeedback(null);
                                }}
                                style={{
                                    background: listeningFor === config.name ? 'var(--color-warning)' : 'var(--color-bg-sub-header)',
                                    color: 'var(--color-text-primary)',
                                    border: `1px solid ${c.borderLight}`,
                                    borderRadius: radius.sm,
                                    padding: '7px 10px',
                                    fontSize: fs.bodySm,
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                    whiteSpace: 'nowrap',
                                }}
                            >
                                {feedback?.hotkeyName === config.name
                                    ? feedback.message
                                    : t('settings.hotkeys.change', { defaultValue: 'Change' })}
                            </button>
                        </div>
                    </div>
                ))}
            </div>
        </>
    );
};

type SettingsDialog = {
    mode: AppDialogMode;
    title?: string;
    message: string;
    detail?: string;
    danger?: boolean;
    onConfirm?: () => void;
};

const SettingsTab = () => {
    const { t } = useTranslation();
    const [appVersion, setAppVersion] = useState('...');
    const [isResetting, setIsResetting] = useState(false);
    const [dialog, setDialog] = useState<SettingsDialog | null>(null);
    const [showLicenses, setShowLicenses] = useState(false);

    useEffect(() => {
        overwolf.extensions.current.getManifest((manifest: { meta?: { version?: string } }) => {
            setAppVersion(manifest.meta?.version || 'Unknown');
        });
    }, []);

    /** Settings also renders in the in-game overlay window. */
    const [inGameWindow, setInGameWindow] = useState(false);
    useEffect(() => {
        overwolf.windows.getCurrentWindow((res) => {
            if (res.success && res.window) setInGameWindow(res.window.name === 'in_game');
        });
    }, []);

    /**
     * OW QA: links in the in-game window open in Overwolf's browser unless the user agrees to the
     * default browser — so ask first there. Desktop opens straight away (force_browser: user).
     */
    const openExternal = (url: string) => {
        // OW runtime: 1-arg only (STORE-QA #5 — 2-arg throws in desktop.html.2.log)
        const open = () => overwolf.utils.openUrlInDefaultBrowser(url);
        if (!inGameWindow) {
            open();
            return;
        }
        setDialog({
            mode: 'confirm',
            title: t('settings.externalLink.title', { defaultValue: 'Open in your browser?' }),
            message: t('settings.externalLink.message', { defaultValue: 'This opens your web browser outside the game.' }),
            detail: url.startsWith('file:') ? undefined : url,
            onConfirm: () => {
                setDialog(null);
                open();
            },
        });
    };

    const openDiscord = () => openExternal('https://discord.gg/vwGVAFEYyj');

    const showAlert = (message: string, detail?: string, title?: string) => {
        setDialog({ mode: 'alert', message, detail, title });
    };

    const handleOpenLogs = () => {
        if (typeof overwolf.io === 'undefined' || !overwolf.io.paths) {
            showAlert(t('settings.alerts.fsMissing'));
            return;
        }
        const localAppData = overwolf.io.paths.localAppData;
        const logPath = `${localAppData}\\Overwolf\\Log\\Apps\\ApexTrace`;

        overwolf.utils.openWindowsExplorer(logPath, (result: { success?: boolean }) => {
            if (result?.success) return;

            const fileUrl = `file:///${String(logPath).replace(/\\/g, '/')}`;
            if (typeof overwolf.utils.openUrlInDefaultBrowser === 'function') {
                openExternal(fileUrl);
                return;
            }
            showAlert(t('settings.alerts.openFolderFailed'), logPath);
        });
    };

    const runResetApp = async () => {
        if (isResetting) return;
        setIsResetting(true);
        try {
            await resetAppCache();
        } catch (error) {
            console.error('[Settings] App reset failed:', error);
            showAlert(t('settings.reset.failed'));
            setIsResetting(false);
        }
    };

    const handleResetApp = () => {
        if (isResetting) return;
        setDialog({
            mode: 'confirm',
            title: t('settings.items.resetTitle'),
            message: t('settings.reset.confirmMessage'),
            danger: true,
            onConfirm: () => {
                setDialog(null);
                void runResetApp();
            },
        });
    };

    return (
        <div style={styles.container}>
            <AppDialog
                open={Boolean(dialog)}
                mode={dialog?.mode}
                title={dialog?.title}
                message={dialog?.message || ''}
                detail={dialog?.detail}
                danger={dialog?.danger}
                onCancel={() => setDialog(null)}
                onConfirm={() => {
                    if (dialog?.mode === 'confirm' && dialog.onConfirm) {
                        dialog.onConfirm();
                        return;
                    }
                    setDialog(null);
                }}
            />

            {/* 1. 커뮤니티 섹션 */}
            <div style={{ marginBottom: '40px' }}>
                <h3 style={styles.sectionTitle}>{t('settings.sections.community')}</h3>
                <div style={styles.discordCard}>
                    <div style={{ flex: 1 }}>
                        <div style={{ fontSize: '20px', fontWeight: 'bold', color: 'white', marginBottom: '8px', display: 'flex', alignItems: 'center' }}>
                            <FaDiscord size={24} style={{ marginRight: '10px' }} />
                            {t('settings.discord.title')}
                        </div>
                        <div style={{ color: 'rgba(255,255,255,0.8)', fontSize: fs.bodyLg, lineHeight: '1.4' }}>
                            {t('settings.discord.desc1')}<br />
                            {t('settings.discord.desc2')}
                        </div>
                    </div>
                    <button
                        onClick={openDiscord}
                        style={{
                            background: 'white', color: '#5865F2', border: 'none', padding: '12px 25px',
                            borderRadius: radius.md, fontWeight: 'bold', fontSize: fs.titleSm, cursor: 'pointer',
                            boxShadow: '0 2px 5px rgba(0,0,0,0.2)', marginLeft: '20px'
                        }}
                    >
                        {t('settings.discord.button')}
                    </button>
                </div>
            </div>

            {/* 2. 테마 섹션 */}
            <div style={{ marginBottom: '40px' }}>
                <h3 style={styles.sectionTitle}>{t('settings.sections.theme')}</h3>
                <div style={styles.card}>
                    <div style={{ padding: '20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: space[8] }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: space[6] }}>
                            <div style={styles.iconBox}>
                                <FaPalette color={c.accent} size={18} />
                            </div>
                            <div>
                                <div style={{ fontWeight: 'bold', fontSize: fs.titleSm, color: c.textSecondary }}>{t('settings.theme.modeTitle')}</div>
                                <div style={{ fontSize: fs.bodySm, color: c.textMuted }}>{t('settings.theme.modeDesc')}</div>
                            </div>
                        </div>
                        <div style={{ minWidth: '200px' }}>
                            <ThemeToggle />
                        </div>
                    </div>
                </div>
            </div>

            {/* 3. 유틸리티 섹션 */}
            <div style={{ marginBottom: '30px' }}>
                <h3 style={styles.sectionTitle}>{t('settings.sections.tools')}</h3>
                <div style={styles.card}>
                    <ActionRow
                        icon={<FaQuestionCircle color="var(--color-warning)" />}
                        title={t('settings.items.tutorialTitle')}
                        desc={t('settings.items.tutorialDesc')}
                        onClick={startTutorial}
                        showArrow
                    />
                    <HotkeySettingsRows />
                    <ActionRow
                        icon={<FaFolderOpen color="var(--color-warning)" />}
                        title={t('settings.items.logsTitle')}
                        desc={t('settings.items.logsDesc')}
                        onClick={handleOpenLogs}
                        showArrow
                        isLast
                    />
                </div>
            </div>

            {/* 4. 데이터 섹션 */}
            <div style={{ marginBottom: '30px' }}>
                <h3 style={styles.sectionTitle}>{t('settings.sections.data')}</h3>
                <div style={styles.card}>
                    <ActionRow
                        icon={<FaRedo color="var(--color-danger)" />}
                        title={t('settings.items.resetTitle')}
                        desc={t('settings.items.resetDesc')}
                        isLast
                        actionElement={
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    handleResetApp();
                                }}
                                disabled={isResetting}
                                style={{
                                    background: isResetting ? 'var(--color-bg-card-hover)' : 'var(--color-danger)',
                                    color: c.textOnColor,
                                    border: 'none',
                                    borderRadius: radius.sm,
                                    padding: '8px 14px',
                                    fontSize: fs.bodySm,
                                    fontWeight: 800,
                                    cursor: isResetting ? 'wait' : 'pointer',
                                    whiteSpace: 'nowrap',
                                    opacity: isResetting ? 0.7 : 1,
                                }}
                            >
                                {isResetting ? t('settings.reset.inProgress') : t('settings.reset.button')}
                            </button>
                        }
                    />
                </div>
            </div>

            {/* 5. 앱 정보 섹션 */}
            <div style={{ marginBottom: '30px' }}>
                <h3 style={styles.sectionTitle}>{t('settings.sections.appInfo')}</h3>
                <div style={styles.card}>
                    <ActionRow
                        icon={<FaInfoCircle color="var(--color-text-muted)" />}
                        title={t('settings.items.versionTitle')}
                        desc={t('settings.items.versionDesc')}
                        actionElement={
                            <div style={{ color: c.textMuted, fontWeight: 'bold', fontSize: fs.body }}>
                                v{appVersion} Beta
                            </div>
                        }
                    />
                    <ActionRow
                        icon={<FaFileAlt color="var(--color-text-muted)" />}
                        title={t('settings.items.licensesTitle', { defaultValue: 'Open-source licenses' })}
                        desc={t('settings.items.licensesDesc', { defaultValue: 'Icons and libraries used in this app' })}
                        onClick={() => setShowLicenses((v) => !v)}
                        isLast={!showLicenses}
                        actionElement={<FaChevronRight color={c.textFaint} style={{ transform: showLicenses ? 'rotate(90deg)' : 'none', transition: 'transform 0.2s' }} />}
                    />
                    {showLicenses && <LicenseList onOpen={openExternal} />}
                </div>
            </div>

            <div style={{ textAlign: 'center', marginTop: '50px', color: c.textFaint, fontSize: fs.bodySm }}>
                {t('settings.footer.copyright')}<br />
                {t('settings.footer.poweredBy')}
            </div>
        </div>
    );
};

export default SettingsTab;
