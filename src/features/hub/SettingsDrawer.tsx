import { useEffect, useState, type KeyboardEvent } from 'react';
import { getVersion } from '@tauri-apps/api/app';
import { open, save } from '@tauri-apps/plugin-dialog';
import { relaunch } from '@tauri-apps/plugin-process';
import { check } from '@tauri-apps/plugin-updater';
import {
  AppWindow,
  ArrowsClockwise,
  Camera,
  ClipboardText,
  DownloadSimple,
  Keyboard,
  Lock,
  SignOut,
  Sparkle,
  Stack,
  Trash,
  UploadSimple,
  User,
  X,
} from '@phosphor-icons/react';

import { ReleaseNotesModal } from '@/features/hub/ReleaseNotesModal';
import { pinfoldApi } from '@/shared/api/pinfold';
import { NOTE_PALETTE } from '@/shared/theme/palette';
import { formatShortcutLabel, IS_WINDOWS } from '@/shared/utils/platform';
import type {
  Account,
  AppSettings,
  GlobalShortcutAction,
  NoteColor,
  ThemeMode,
} from '@/shared/types/note';

interface SettingsDrawerProps {
  account: Account;
  settings: AppSettings;
  onUpdate: (patch: Partial<AppSettings>) => Promise<void>;
  onSettingsReplaced: (next: AppSettings) => void;
  onLogout: () => Promise<void>;
  onClose: () => void;
}

const THEME_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: 'system', label: 'Sistem' },
  { value: 'light', label: 'Açık' },
  { value: 'dark', label: 'Koyu' },
];

const AUTO_LOCK_OPTIONS = [1, 5, 15, 30];

const SINGLE_KEY_SHORTCUTS = new Set([
  'Pause',
  'PrintScreen',
  'F1',
  'F2',
  'F3',
  'F4',
  'F5',
  'F6',
  'F7',
  'F8',
  'F9',
  'F10',
  'F11',
  'F12',
]);

function codeToShortcutKey(code: string, key: string): string | null {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^F([1-9]|1[0-2])$/.test(code)) return code;
  if (code === 'Space') return 'Space';
  if (code === 'Pause' || code === 'PrintScreen') return code;
  if (key.length === 1 && /^[a-z0-9]$/i.test(key)) return key.toUpperCase();
  if (SINGLE_KEY_SHORTCUTS.has(key)) return key;
  return null;
}

function formatShortcutEvent(
  event: KeyboardEvent<HTMLButtonElement>,
  allowSingleKey = false,
): string | null {
  const key = event.key;
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(key)) {
    return null;
  }

  const normalizedKey = codeToShortcutKey(event.code, key);
  if (!normalizedKey) return null;

  const parts: string[] = [];
  if (event.ctrlKey) parts.push('Ctrl');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');
  if (event.metaKey) parts.push('Super');

  if (parts.length === 0) {
    if (allowSingleKey && SINGLE_KEY_SHORTCUTS.has(normalizedKey)) {
      return normalizedKey;
    }
    return null;
  }

  parts.push(normalizedKey);
  return parts.join('+');
}

export function SettingsDrawer({
  account,
  settings,
  onUpdate,
  onSettingsReplaced,
  onLogout,
  onClose,
}: SettingsDrawerProps) {
  const [accountAction, setAccountAction] = useState<'idle' | 'password' | 'delete'>('idle');
  const [accountCurrentPass, setAccountCurrentPass] = useState('');
  const [accountNewPass, setAccountNewPass] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const [accountFeedback, setAccountFeedback] = useState<string | null>(null);
  const [recordingAction, setRecordingAction] = useState<GlobalShortcutAction | null>(null);
  const [shortcutFeedback, setShortcutFeedback] = useState<string | null>(null);
  const [pinMode, setPinMode] = useState<'idle' | 'setup' | 'change' | 'recover'>('idle');
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [recoveryInput, setRecoveryInput] = useState('');
  const [generatedRecovery, setGeneratedRecovery] = useState<string | null>(null);
  const [pinFeedback, setPinFeedback] = useState<string | null>(null);
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const [updateMessage, setUpdateMessage] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [appVersion, setAppVersion] = useState<string>('');
  const [releaseNotesOpen, setReleaseNotesOpen] = useState(false);
  const [confirmUninstall, setConfirmUninstall] = useState(false);
  const [uninstallError, setUninstallError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void getVersion()
      .then((ver) => {
        if (active) setAppVersion(ver);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const handleShortcutKeyDown = async (
    action: GlobalShortcutAction,
    event: KeyboardEvent<HTMLButtonElement>,
  ) => {
    if (recordingAction !== action) return;
    event.preventDefault();
    event.stopPropagation();

    if (event.key === 'Escape') {
      setRecordingAction(null);
      return;
    }

    const combo = formatShortcutEvent(event, true);
    if (!combo) return;

    setRecordingAction(null);
    setShortcutFeedback(null);
    try {
      const updated = await pinfoldApi.setGlobalShortcut(action, combo);
      onSettingsReplaced(updated);
      setShortcutFeedback(`Kısayol güncellendi: ${combo}`);
    } catch (err: unknown) {
      setShortcutFeedback(`${String(err)} Başka bir tuş birleşimi seçebilirsin.`);
    }
  };

  const handleChangeAccountPassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setAccountFeedback(null);
    try {
      await pinfoldApi.changeAccountPassword(accountCurrentPass, accountNewPass);
      setAccountCurrentPass('');
      setAccountNewPass('');
      setAccountAction('idle');
      setAccountFeedback('Hesap şifresi güncellendi.');
    } catch (err: unknown) {
      setAccountFeedback(String(err));
    }
  };

  const handleDeleteAccount = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!deleteConfirmed) return;
    setAccountFeedback(null);
    try {
      await pinfoldApi.deleteCurrentAccount(deletePassword);
      onClose();
    } catch (err: unknown) {
      setAccountFeedback(String(err));
    }
  };

  const handleToggleAutostart = async (enabled: boolean) => {
    try {
      const updated = await pinfoldApi.setLaunchOnStartup(enabled);
      onSettingsReplaced(updated);
    } catch {
      await onUpdate({ launchOnStartup: enabled });
    }
  };

  const handlePinSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setPinFeedback(null);
    try {
      let result;
      if (pinMode === 'setup') {
        result = await pinfoldApi.setupPin(newPin);
      } else if (pinMode === 'change') {
        result = await pinfoldApi.changePin(currentPin, newPin);
      } else {
        result = await pinfoldApi.resetPinWithRecovery(recoveryInput, newPin);
      }
      setGeneratedRecovery(result.recoveryCode);
      setCurrentPin('');
      setNewPin('');
      setRecoveryInput('');
      setPinMode('idle');
      setPinFeedback('PIN kaydedildi. Aşağıdaki kurtarma kodunu güvenli bir yere not al.');
    } catch (err: unknown) {
      setPinFeedback(String(err));
    }
  };

  const handleExportBackup = async () => {
    setBackupMessage(null);
    const dest = await save({
      title: 'Pinfold Yedeğini Kaydet',
      defaultPath: `pinfold-yedek-${new Date().toISOString().slice(0, 10)}.zip`,
      filters: [{ name: 'Pinfold Yedeği', extensions: ['zip'] }],
    });
    if (!dest) return;
    try {
      await pinfoldApi.exportBackup(dest);
      setBackupMessage('Yerel yedek başarıyla kaydedildi.');
    } catch (err: unknown) {
      setBackupMessage(String(err));
    }
  };

  const handleImportBackup = async () => {
    setBackupMessage(null);
    const selected = await open({
      title: 'Pinfold Yedeği Seç',
      multiple: false,
      filters: [{ name: 'Pinfold Yedeği', extensions: ['zip'] }],
    });
    if (!selected || typeof selected !== 'string') return;
    try {
      const result = await pinfoldApi.importBackup(selected);
      setBackupMessage(
        `Yedek geri yüklendi (${result.restoredAttachments} ek). Mevcut verilerin güvenlik yedeği alındı.`,
      );
    } catch (err: unknown) {
      setBackupMessage(String(err));
    }
  };

  const handleCheckUpdate = async () => {
    setChecking(true);
    setUpdateMessage(null);
    try {
      const currentVersion = await getVersion().catch(() => '0.3.0');
      const update = await check();
      if (!update) {
        setUpdateMessage(`Pinfold güncel (v${currentVersion}).`);
        return;
      }
      setUpdateMessage(`Yeni sürüm bulundu: v${update.version}. Yedek alınıp indiriliyor…`);
      await pinfoldApi.prepareForUpdate();
      let downloaded = 0;
      let total = 0;
      await update.downloadAndInstall((event) => {
        if (event.event === 'Started') {
          total = event.data.contentLength ?? 0;
          downloaded = 0;
        } else if (event.event === 'Progress') {
          downloaded += event.data.chunkLength;
          if (total > 0) {
            const pct = Math.min(100, Math.round((downloaded / total) * 100));
            setUpdateMessage(`v${update.version} indiriliyor… %${pct}`);
          }
        } else if (event.event === 'Finished') {
          setUpdateMessage(`v${update.version} kuruluyor, uygulama yeniden başlatılacak…`);
        }
      });
      await relaunch();
    } catch {
      setUpdateMessage('Güncelleme kontrolü yapılamadı. İnternet bağlantını veya GitHub sürümünü kontrol et.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/25 backdrop-blur-[1px]" onClick={onClose}>
      <aside
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-92 flex-col border-l p-5"
        style={{
          backgroundColor: 'var(--hub-surface)',
          borderColor: 'var(--hub-border)',
          color: 'var(--hub-ink)',
          boxShadow: 'var(--shadow-popover)',
        }}
      >
        <div className="flex items-center justify-between border-b pb-4" style={{ borderColor: 'var(--hub-border)' }}>
          <h2 className="text-[15px] font-semibold">Ayarlar</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-black/5 dark:hover:bg-white/10"
            style={{ color: 'var(--hub-ink-muted)' }}
          >
            <X size={15} />
          </button>
        </div>

        <div className="mt-5 flex flex-1 flex-col gap-6 overflow-y-auto pr-1">
          <section className="flex flex-col gap-2.5 border-b pb-4" style={{ borderColor: 'var(--hub-border)' }}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div
                  className="flex h-8 w-8 items-center justify-center rounded-md text-xs font-bold"
                  style={{ backgroundColor: 'var(--hub-accent-soft)', color: 'var(--hub-accent)' }}
                >
                  <User size={15} />
                </div>
                <div>
                  <div className="text-xs font-semibold">{account.displayName}</div>
                  <div className="text-[11px]" style={{ color: 'var(--hub-ink-muted)' }}>
                    @{account.username}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void onLogout()}
                className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11.5px] font-medium hover:opacity-90"
                style={{ borderColor: 'var(--hub-border-strong)', backgroundColor: 'var(--hub-sidebar)' }}
              >
                <SignOut size={13.5} />
                <span>Çıkış Yap</span>
              </button>
            </div>

            {accountAction === 'idle' && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAccountAction('password');
                    setAccountFeedback(null);
                  }}
                  className="rounded-md border px-2.5 py-1 text-[11.5px] font-medium"
                  style={{ borderColor: 'var(--hub-border-strong)', backgroundColor: 'var(--hub-sidebar)' }}
                >
                  Şifre Değiştir
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAccountAction('delete');
                    setDeletePassword('');
                    setDeleteConfirmed(false);
                    setAccountFeedback(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11.5px] font-medium"
                  style={{ backgroundColor: 'var(--hub-danger-soft)', color: 'var(--hub-danger)' }}
                >
                  <Trash size={13} />
                  <span>Hesabı Kalıcı Sil</span>
                </button>
              </div>
            )}

            {accountAction === 'password' && (
              <form onSubmit={(e) => void handleChangeAccountPassword(e)} className="flex flex-col gap-2">
                <input
                  type="password"
                  required
                  value={accountCurrentPass}
                  onChange={(e) => setAccountCurrentPass(e.target.value)}
                  placeholder="Mevcut şifre"
                  className="rounded-md border bg-transparent px-2.5 py-1.5 text-xs outline-none select-text"
                  style={{ borderColor: 'var(--hub-border-strong)' }}
                />
                <input
                  type="password"
                  required
                  value={accountNewPass}
                  onChange={(e) => setAccountNewPass(e.target.value)}
                  placeholder="Yeni şifre (en az 6 karakter)"
                  className="rounded-md border bg-transparent px-2.5 py-1.5 text-xs outline-none select-text"
                  style={{ borderColor: 'var(--hub-border-strong)' }}
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="rounded-md px-3 py-1.5 text-xs font-semibold text-white"
                    style={{ backgroundColor: 'var(--hub-accent)' }}
                  >
                    Güncelle
                  </button>
                  <button
                    type="button"
                    onClick={() => setAccountAction('idle')}
                    className="rounded-md px-2 py-1.5 text-xs"
                    style={{ color: 'var(--hub-ink-muted)' }}
                  >
                    İptal
                  </button>
                </div>
              </form>
            )}

            {accountAction === 'delete' && (
              <form
                onSubmit={(e) => void handleDeleteAccount(e)}
                className="flex flex-col gap-2 rounded-md border p-3"
                style={{ borderColor: 'var(--hub-danger)', backgroundColor: 'var(--hub-danger-soft)' }}
              >
                <p className="text-[11.5px] font-medium" style={{ color: 'var(--hub-danger)' }}>
                  Bu işlem profil klasörünü, tüm şifreli notlarını, eklerini ve yedeklerini kalıcı olarak siler.
                </p>
                <input
                  type="password"
                  required
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  placeholder="Onaylamak için şifreni gir"
                  className="rounded-md border bg-white/70 px-2.5 py-1.5 text-xs outline-none select-text dark:bg-black/30"
                  style={{ borderColor: 'var(--hub-danger)', color: 'var(--hub-ink)' }}
                />
                <label className="flex cursor-pointer items-start gap-2 text-[11px]" style={{ color: 'var(--hub-ink)' }}>
                  <input
                    type="checkbox"
                    checked={deleteConfirmed}
                    onChange={(e) => setDeleteConfirmed(e.target.checked)}
                    className="mt-0.5 h-3.5 w-3.5 accent-[var(--hub-danger)]"
                  />
                  <span>Hesabımın ve tüm verilerimin geri döndürülemez biçimde silineceğini onaylıyorum.</span>
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={!deleteConfirmed || !deletePassword}
                    className="rounded-md px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-45"
                    style={{ backgroundColor: 'var(--hub-danger)' }}
                  >
                    Kalıcı Olarak Sil
                  </button>
                  <button
                    type="button"
                    onClick={() => setAccountAction('idle')}
                    className="rounded-md px-2 py-1.5 text-xs"
                    style={{ color: 'var(--hub-ink)' }}
                  >
                    İptal
                  </button>
                </div>
              </form>
            )}

            {accountFeedback && (
              <p className="text-[11.5px]" style={{ color: 'var(--hub-ink-muted)' }}>
                {accountFeedback}
              </p>
            )}
          </section>

          <section>
            <label className="text-xs font-semibold tracking-wide uppercase" style={{ color: 'var(--hub-ink-muted)' }}>
              Tema
            </label>
            <div
              className="mt-2 grid grid-cols-3 gap-1 rounded-md p-1"
              style={{ backgroundColor: 'var(--hub-sidebar)' }}
            >
              {THEME_OPTIONS.map((option) => {
                const active = settings.theme === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => void onUpdate({ theme: option.value })}
                    className="rounded-md py-1.5 text-xs font-medium transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--hub-surface)' : 'transparent',
                      color: active ? 'var(--hub-ink)' : 'var(--hub-ink-muted)',
                      boxShadow: active ? 'var(--shadow-card)' : 'none',
                    }}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </section>

          <section>
            <label className="text-xs font-semibold tracking-wide uppercase" style={{ color: 'var(--hub-ink-muted)' }}>
              Varsayılan Not Rengi ve Opaklık
            </label>
            <div className="mt-2.5 flex items-center gap-2">
              {NOTE_PALETTE.map((item) => {
                const selected = settings.defaultColor === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={item.label}
                    onClick={() => void onUpdate({ defaultColor: item.id as NoteColor })}
                    className="h-6 w-6 rounded-full transition-transform hover:scale-110"
                    style={{
                      backgroundColor: item.swatch,
                      border: `1.5px solid ${item.swatchBorder}`,
                      boxShadow: selected
                        ? '0 0 0 2px var(--hub-surface), 0 0 0 3.5px var(--hub-accent)'
                        : 'none',
                    }}
                  />
                );
              })}
            </div>
            <div className="mt-3 flex items-center justify-between text-xs">
              <span style={{ color: 'var(--hub-ink-muted)' }}>Varsayılan opaklık</span>
              <span className="font-medium">%{Math.round(settings.defaultOpacity * 100)}</span>
            </div>
            <input
              type="range"
              min={45}
              max={100}
              step={5}
              value={Math.round(settings.defaultOpacity * 100)}
              onChange={(e) => void onUpdate({ defaultOpacity: Number(e.target.value) / 100 })}
              className="mt-1 w-full accent-[var(--hub-accent)]"
            />
          </section>

          <section className="flex flex-col gap-2">
            <label
              className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase"
              style={{ color: 'var(--hub-ink-muted)' }}
            >
              <Keyboard size={13} />
              <span>Genel Kısayollar</span>
            </label>
            <div className="flex flex-col gap-1.5">
              {(
                [
                  {
                    action: 'quickCapture',
                    label: 'Hızlı Not',
                    value: settings.quickCaptureShortcut,
                    icon: Sparkle,
                  },
                  {
                    action: 'screenshot',
                    label: 'Ekran Görüntüsü',
                    value: settings.screenshotShortcut,
                    icon: Camera,
                  },
                  {
                    action: 'clipboard',
                    label: 'Pano Geçmişi',
                    value: settings.clipboardShortcut,
                    icon: ClipboardText,
                  },
                  {
                    action: 'hub',
                    label: "Hub'ı Öne Getir",
                    value: settings.hubShortcut,
                    icon: AppWindow,
                  },
                  {
                    action: 'gather',
                    label: 'Pencereleri Topla',
                    value: settings.gatherShortcut,
                    icon: Stack,
                  },
                ] as const
              ).map((entry) => {
                const Icon = entry.icon;
                const recording = recordingAction === entry.action;
                return (
                  <button
                    key={entry.action}
                    type="button"
                    onClick={() => {
                      setRecordingAction(entry.action);
                      setShortcutFeedback(null);
                    }}
                    onKeyDown={(e) => void handleShortcutKeyDown(entry.action, e)}
                    onBlur={() => {
                      if (recordingAction === entry.action) {
                        setRecordingAction(null);
                      }
                    }}
                    className="flex w-full items-center justify-between rounded-md border px-2.5 py-2 text-xs transition-colors"
                    style={{
                      borderColor: recording ? 'var(--hub-accent)' : 'var(--hub-border-strong)',
                      backgroundColor: 'var(--hub-sidebar)',
                      color: 'var(--hub-ink)',
                    }}
                  >
                    <span className="inline-flex items-center gap-2 font-medium">
                      <Icon size={14} style={{ color: 'var(--hub-accent)' }} />
                      <span>{entry.label}</span>
                    </span>
                    <kbd
                      className="rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold"
                      style={{
                        backgroundColor: recording ? 'var(--hub-accent-soft)' : 'var(--hub-surface)',
                        borderColor: recording ? 'var(--hub-accent)' : 'var(--hub-border)',
                        color: recording ? 'var(--hub-accent)' : 'var(--hub-ink-muted)',
                      }}
                    >
                      {recording ? 'Tuşa bas…' : formatShortcutLabel(entry.value)}
                    </kbd>
                  </button>
                );
              })}
            </div>
            {shortcutFeedback && (
              <p className="text-[11.5px] leading-relaxed" style={{ color: 'var(--hub-ink-muted)' }}>
                {shortcutFeedback}
              </p>
            )}
          </section>

          <section className="flex flex-col gap-2.5 border-t pt-4" style={{ borderColor: 'var(--hub-border)' }}>
            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase" style={{ color: 'var(--hub-ink-muted)' }}>
                <Lock size={13} />
                <span>PIN Kilidi</span>
              </label>
              <span
                className="rounded-sm px-1.5 py-0.5 text-[10.5px] font-medium"
                style={{
                  backgroundColor: settings.hasPin ? 'var(--hub-accent-soft)' : 'var(--hub-sidebar)',
                  color: settings.hasPin ? 'var(--hub-accent)' : 'var(--hub-ink-subtle)',
                }}
              >
                {settings.hasPin ? 'Aktif' : 'Ayarlanmadı'}
              </span>
            </div>

            <div
              className="flex flex-col gap-3 rounded-md border p-3"
              style={{
                backgroundColor: 'var(--hub-sidebar)',
                borderColor: 'var(--hub-border)',
              }}
            >
              {pinMode === 'idle' ? (
                !settings.hasPin ? (
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-[11.5px] leading-snug" style={{ color: 'var(--hub-ink-muted)' }}>
                      Hassas notlarını tek tıkla kilitlemek için PIN belirle.
                    </p>
                    <button
                      type="button"
                      onClick={() => setPinMode('setup')}
                      className="shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold text-white transition-all hover:brightness-105"
                      style={{ backgroundColor: 'var(--hub-accent)' }}
                    >
                      PIN Oluştur
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPinMode('change')}
                      className="rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors hover:opacity-90"
                      style={{ borderColor: 'var(--hub-border-strong)', backgroundColor: 'var(--hub-surface)' }}
                    >
                      PIN Değiştir
                    </button>
                    <button
                      type="button"
                      onClick={() => setPinMode('recover')}
                      className="rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors hover:opacity-90"
                      style={{ borderColor: 'var(--hub-border-strong)', backgroundColor: 'var(--hub-surface)' }}
                    >
                      Kodla Sıfırla
                    </button>
                  </div>
                )
              ) : (
                <form onSubmit={(e) => void handlePinSubmit(e)} className="flex flex-col gap-2">
                  {pinMode === 'change' && (
                    <input
                      type="password"
                      value={currentPin}
                      onChange={(e) => setCurrentPin(e.target.value)}
                      placeholder="Mevcut PIN"
                      className="rounded-md border px-2.5 py-1.5 text-xs outline-none select-text"
                      style={{
                        borderColor: 'var(--hub-border-strong)',
                        backgroundColor: 'var(--hub-surface)',
                      }}
                    />
                  )}
                  {pinMode === 'recover' && (
                    <input
                      type="text"
                      value={recoveryInput}
                      onChange={(e) => setRecoveryInput(e.target.value)}
                      placeholder="Kurtarma kodu (PF-XXXX-XXXX-XXXX)"
                      className="rounded-md border px-2.5 py-1.5 font-mono text-xs uppercase outline-none select-text"
                      style={{
                        borderColor: 'var(--hub-border-strong)',
                        backgroundColor: 'var(--hub-surface)',
                      }}
                    />
                  )}
                  <input
                    type="password"
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value)}
                    placeholder="Yeni PIN (4–12 karakter)"
                    className="rounded-md border px-2.5 py-1.5 text-xs outline-none select-text"
                    style={{
                      borderColor: 'var(--hub-border-strong)',
                      backgroundColor: 'var(--hub-surface)',
                    }}
                  />
                  <div className="flex items-center justify-end gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => setPinMode('idle')}
                      className="rounded-md px-2.5 py-1 text-xs"
                      style={{ color: 'var(--hub-ink-muted)' }}
                    >
                      İptal
                    </button>
                    <button
                      type="submit"
                      className="rounded-md px-3 py-1 text-xs font-semibold text-white"
                      style={{ backgroundColor: 'var(--hub-accent)' }}
                    >
                      Kaydet
                    </button>
                  </div>
                </form>
              )}

              {generatedRecovery && (
                <div
                  className="rounded-md border p-2.5 text-xs"
                  style={{ backgroundColor: 'var(--hub-accent-soft)', borderColor: 'var(--hub-border)' }}
                >
                  <div className="text-[11px] font-medium">Tek seferlik kurtarma kodun:</div>
                  <div className="mt-1 font-mono text-sm font-bold tracking-wider select-text">
                    {generatedRecovery}
                  </div>
                </div>
              )}

              {pinFeedback && (
                <p className="text-[11.5px] leading-relaxed" style={{ color: 'var(--hub-ink-muted)' }}>
                  {pinFeedback}
                </p>
              )}

              <div className="border-t pt-2.5" style={{ borderColor: 'var(--hub-border)' }}>
                <div className="mb-1.5 text-[11.5px]" style={{ color: 'var(--hub-ink-muted)' }}>
                  Hareketsizlikte otomatik kilitle
                </div>
                <div
                  className="grid grid-cols-4 gap-1 rounded-md p-0.5"
                  style={{ backgroundColor: 'var(--hub-surface)' }}
                >
                  {AUTO_LOCK_OPTIONS.map((mins) => {
                    const active = settings.autoLockMinutes === mins;
                    return (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => void onUpdate({ autoLockMinutes: mins })}
                        className="rounded-[4px] py-1 text-[11px] font-medium transition-colors"
                        style={{
                          backgroundColor: active ? 'var(--hub-sidebar)' : 'transparent',
                          color: active ? 'var(--hub-ink)' : 'var(--hub-ink-muted)',
                        }}
                      >
                        {mins} dk
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          <section className="flex flex-col gap-3 border-t pt-4" style={{ borderColor: 'var(--hub-border)' }}>
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span className="text-[13px]" style={{ color: 'var(--hub-ink)' }}>
                Hatırlatıcılarda uyarı sesi çal
              </span>
              <input
                type="checkbox"
                checked={settings.reminderSoundEnabled}
                onChange={(e) => void onUpdate({ reminderSoundEnabled: e.target.checked })}
                className="h-4 w-4 accent-[var(--hub-accent)]"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span className="text-[13px]" style={{ color: 'var(--hub-ink)' }}>
                Sistemle birlikte tepside başlat
              </span>
              <input
                type="checkbox"
                checked={settings.launchOnStartup}
                onChange={(e) => void handleToggleAutostart(e.target.checked)}
                className="h-4 w-4 accent-[var(--hub-accent)]"
              />
            </label>
            {!settings.launchOnStartup && (
              <p className="-mt-1.5 text-[11.5px] leading-relaxed" style={{ color: 'var(--hub-accent)' }}>
                Kapatıldığında yeniden başlatma sonrası Quick Capture ve hatırlatıcılar Pinfold elle açılana kadar çalışmaz.
              </p>
            )}

            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span className="text-[13px]" style={{ color: 'var(--hub-ink)' }}>
                Kapatınca sistem tepsisinde çalış
              </span>
              <input
                type="checkbox"
                checked={settings.minimizeToTray}
                onChange={(e) => void onUpdate({ minimizeToTray: e.target.checked })}
                className="h-4 w-4 accent-[var(--hub-accent)]"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span className="text-[13px]" style={{ color: 'var(--hub-ink)' }}>
                Açılışta açık notları geri yükle
              </span>
              <input
                type="checkbox"
                checked={settings.restoreOpenNotes}
                onChange={(e) => void onUpdate({ restoreOpenNotes: e.target.checked })}
                className="h-4 w-4 accent-[var(--hub-accent)]"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span className="text-[13px]" style={{ color: 'var(--hub-ink)' }}>
                Güncellemeleri otomatik kontrol et
              </span>
              <input
                type="checkbox"
                checked={settings.autoCheckUpdates}
                onChange={(e) => void onUpdate({ autoCheckUpdates: e.target.checked })}
                className="h-4 w-4 accent-[var(--hub-accent)]"
              />
            </label>
          </section>

          <section className="flex flex-col gap-2 border-t pt-4" style={{ borderColor: 'var(--hub-border)' }}>
            <label className="text-xs font-semibold tracking-wide uppercase" style={{ color: 'var(--hub-ink-muted)' }}>
              Yerel Yedekleme
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleExportBackup()}
                className="flex items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium transition-colors hover:opacity-90"
                style={{
                  borderColor: 'var(--hub-border-strong)',
                  backgroundColor: 'var(--hub-sidebar)',
                  color: 'var(--hub-ink)',
                }}
              >
                <DownloadSimple size={14.5} />
                <span>Yedek Al</span>
              </button>
              <button
                type="button"
                onClick={() => void handleImportBackup()}
                className="flex items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium transition-colors hover:opacity-90"
                style={{
                  borderColor: 'var(--hub-border-strong)',
                  backgroundColor: 'var(--hub-sidebar)',
                  color: 'var(--hub-ink)',
                }}
              >
                <UploadSimple size={14.5} />
                <span>Geri Yükle</span>
              </button>
            </div>
            {backupMessage && (
              <p className="text-[11.5px] leading-relaxed" style={{ color: 'var(--hub-ink-muted)' }}>
                {backupMessage}
              </p>
            )}

            <button
              type="button"
              disabled={checking}
              onClick={() => void handleCheckUpdate()}
              className="flex w-full items-center justify-center gap-2 rounded-md border px-3 py-2 text-xs font-medium transition-colors hover:opacity-90 disabled:opacity-50"
              style={{
                borderColor: 'var(--hub-border-strong)',
                backgroundColor: 'var(--hub-sidebar)',
                color: 'var(--hub-ink)',
              }}
            >
              <ArrowsClockwise size={14.5} className={checking ? 'animate-spin' : ''} />
              <span>{checking ? 'Kontrol ediliyor…' : 'Güncellemeleri Kontrol Et'}</span>
            </button>
            {updateMessage && (
              <p className="text-xs leading-relaxed" style={{ color: 'var(--hub-ink-muted)' }}>
                {updateMessage}
              </p>
            )}

            {IS_WINDOWS &&
              (confirmUninstall ? (
                <div
                  className="flex flex-col gap-2.5 rounded-md border p-3"
                  style={{
                    borderColor: 'var(--hub-danger)',
                    backgroundColor: 'var(--hub-sidebar)',
                  }}
                >
                  <p className="text-[11.5px] leading-relaxed" style={{ color: 'var(--hub-ink-muted)' }}>
                    Pinfold kapatılacak ve Windows kaldırma sihirbazı başlatılacak. Devam etmek istiyor musun?
                  </p>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmUninstall(false);
                        setUninstallError(null);
                      }}
                      className="rounded-md border px-2.5 py-1 text-[11.5px] font-medium"
                      style={{ borderColor: 'var(--hub-border-strong)' }}
                    >
                      İptal
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setUninstallError(null);
                        try {
                          await pinfoldApi.launchUninstaller();
                        } catch (err: unknown) {
                          setUninstallError(String(err));
                        }
                      }}
                      className="rounded-md px-2.5 py-1 text-[11.5px] font-semibold text-white"
                      style={{ backgroundColor: 'var(--hub-danger)' }}
                    >
                      Kaldırmayı Başlat
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmUninstall(true);
                    setUninstallError(null);
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-md border px-3 py-2 text-xs font-medium transition-colors hover:bg-red-500/10"
                  style={{
                    borderColor: 'var(--hub-border-strong)',
                    color: 'var(--hub-danger)',
                  }}
                >
                  <Trash size={14.5} />
                  <span>Uygulamayı Kaldır</span>
                </button>
              ))}
            {uninstallError && (
              <p className="mt-2 text-[11.5px] leading-relaxed" style={{ color: 'var(--hub-danger)' }}>
                {uninstallError}
              </p>
            )}
          </section>
        </div>

        <footer
          className="flex items-center justify-between border-t pt-3 text-[11.5px]"
          style={{ borderColor: 'var(--hub-border)', color: 'var(--hub-ink-subtle)' }}
        >
          <span>Pinfold {appVersion ? `v${appVersion}` : ''} · Yerel & şifreli</span>
          <button
            type="button"
            onClick={() => setReleaseNotesOpen(true)}
            className="font-medium hover:underline"
            style={{ color: 'var(--hub-accent)' }}
          >
            Sürüm Notları
          </button>
        </footer>
      </aside>

      {releaseNotesOpen && <ReleaseNotesModal onClose={() => setReleaseNotesOpen(false)} />}
    </div>
  );
}
