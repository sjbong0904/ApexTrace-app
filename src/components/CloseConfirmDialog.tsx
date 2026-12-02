import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { CloseAction } from '../utils/closePreference';
import { fs, space, radius } from '../theme';

const ADS_COVER_EVENT = 'apex-ads-cover';

interface CloseConfirmDialogProps {
    onConfirm: (action: CloseAction, dontAskAgain: boolean) => void;
    onCancel: () => void;
}

const CloseConfirmDialog: React.FC<CloseConfirmDialogProps> = ({ onConfirm, onCancel }) => {
    const { t } = useTranslation();
    const [action, setAction] = useState<CloseAction>('hide');
    const [dontAskAgain, setDontAskAgain] = useState(false);

    // Full-screen overlay covers ad rail — OW: pause ads via display:none while covered.
    useEffect(() => {
        window.dispatchEvent(new CustomEvent(ADS_COVER_EVENT, { detail: true }));
        return () => {
            window.dispatchEvent(new CustomEvent(ADS_COVER_EVENT, { detail: false }));
        };
    }, []);

    const optionStyle = (selected: boolean): React.CSSProperties => ({
        display: 'flex',
        gap: space[6],
        padding: '12px 14px',
        borderRadius: radius.md,
        border: `1px solid ${selected ? 'var(--color-warning)' : 'var(--color-border)'}`,
        background: selected ? 'color-mix(in srgb, var(--color-warning) 10%, var(--color-bg-card))' : 'var(--color-bg-card)',
        cursor: 'pointer',
        textAlign: 'left',
    });

    return (
        <div
            style={{
                position: 'fixed',
                inset: 0,
                zIndex: 10000,
                backgroundColor: 'rgba(0, 0, 0, 0.78)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                backdropFilter: 'blur(4px)',
            }}
            onMouseDown={(e) => {
                if (e.target === e.currentTarget) onCancel();
            }}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="close-dialog-title"
                style={{
                    width: 'min(440px, calc(100vw - 32px))',
                    background: 'var(--color-bg-sub-header)',
                    borderRadius: radius.xl,
                    border: '1px solid var(--color-border-light)',
                    boxShadow: '0 16px 40px rgba(0,0,0,0.55)',
                    display: 'flex',
                    flexDirection: 'column',
                }}
            >
                <div style={{ padding: '20px 22px 0' }}>
                    <h3 id="close-dialog-title" style={{ margin: 0, color: 'var(--color-text-primary)', fontSize: fs.titleLg, fontWeight: 800 }}>
                        {t('controls.closeDialog.title', { defaultValue: 'Close ApexTrace?' })}
                    </h3>
                    <p style={{ margin: '10px 0 0', color: 'var(--color-text-muted)', fontSize: fs.body, lineHeight: 1.5 }}>
                        {t('controls.closeDialog.description', { defaultValue: 'Choose whether to hide the window or quit the app completely.' })}
                    </p>
                </div>

                <div style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: space[5] }}>
                    <label style={optionStyle(action === 'hide')}>
                        <input
                            type="radio"
                            name="close-action"
                            checked={action === 'hide'}
                            onChange={() => setAction('hide')}
                            style={{ marginTop: '3px', accentColor: 'var(--color-warning)' }}
                        />
                        <span>
                            <div style={{ color: 'var(--color-text-primary)', fontSize: fs.body, fontWeight: 700 }}>
                                {t('controls.closeDialog.hideOption', { defaultValue: 'Hide window (keep background running)' })}
                            </div>
                            <div style={{ color: 'var(--color-text-faint)', fontSize: fs.label, marginTop: '4px', lineHeight: 1.45 }}>
                                {t('controls.closeDialog.hideHint', { defaultValue: 'Match tracking continues. Right-click the ApexTrace icon in the notification area (hidden icons) to reopen.' })}
                            </div>
                        </span>
                    </label>

                    <label style={optionStyle(action === 'quit')}>
                        <input
                            type="radio"
                            name="close-action"
                            checked={action === 'quit'}
                            onChange={() => setAction('quit')}
                            style={{ marginTop: '3px', accentColor: 'var(--color-warning)' }}
                        />
                        <span>
                            <div style={{ color: 'var(--color-text-primary)', fontSize: fs.body, fontWeight: 700 }}>
                                {t('controls.closeDialog.quitOption', { defaultValue: 'Quit completely' })}
                            </div>
                            <div style={{ color: 'var(--color-text-faint)', fontSize: fs.label, marginTop: '4px', lineHeight: 1.45 }}>
                                {t('controls.closeDialog.quitHint', { defaultValue: 'Stops the background process and match tracking.' })}
                            </div>
                        </span>
                    </label>

                    <label
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: space[4],
                            marginTop: '4px',
                            color: 'var(--color-text-dim)',
                            fontSize: fs.bodySm,
                            cursor: 'pointer',
                            userSelect: 'none',
                        }}
                    >
                        <input
                            type="checkbox"
                            checked={dontAskAgain}
                            onChange={(e) => setDontAskAgain(e.target.checked)}
                            style={{ accentColor: 'var(--color-warning)' }}
                        />
                        {t('controls.closeDialog.dontAskAgain', { defaultValue: "Don't ask again" })}
                    </label>
                </div>

                <div
                    style={{
                        display: 'flex',
                        justifyContent: 'flex-end',
                        gap: space[5],
                        padding: '0 22px 20px',
                    }}
                >
                    <button type="button" className="apex-btn" onClick={onCancel}>
                        {t('controls.closeDialog.cancel', { defaultValue: 'Cancel' })}
                    </button>
                    <button
                        type="button"
                        className="apex-btn apex-btn-primary"
                        onClick={() => onConfirm(action, dontAskAgain)}
                    >
                        {t('controls.closeDialog.confirm', { defaultValue: 'Confirm' })}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default CloseConfirmDialog;
