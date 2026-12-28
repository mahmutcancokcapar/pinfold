import { useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Check, Copy, KeyRound, Minus, ShieldCheck, Square, UserPlus, X } from 'lucide-react';

import { pinfoldApi } from '@/shared/api/pinfold';
import type { Account } from '@/shared/types/note';

interface AuthScreenProps {
  onAuthenticated: (account: Account) => void;
}

type AuthMode = 'login' | 'register' | 'recover';

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const appWindow = getCurrentWindow();
  const [mode, setMode] = useState<AuthMode>('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [recoveryCodeInput, setRecoveryCodeInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingRecovery, setPendingRecovery] = useState<{
    account: Account;
    code: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const resetMessages = () => setError(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);

    if (mode === 'register' && password !== confirmPassword) {
      setError('Şifreler birbiriyle eşleşmiyor.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        const res = await pinfoldApi.loginAccount(username, password);
        onAuthenticated(res.account);
      } else if (mode === 'register') {
        const res = await pinfoldApi.registerAccount(username, displayName, password);
        if (res.recoveryCode) {
          setPendingRecovery({ account: res.account, code: res.recoveryCode });
        } else {
          onAuthenticated(res.account);
        }
      } else {
        const res = await pinfoldApi.resetAccountPassword(username, recoveryCodeInput, password);
        if (res.recoveryCode) {
          setPendingRecovery({ account: res.account, code: res.recoveryCode });
        } else {
          onAuthenticated(res.account);
        }
      }
    } catch (err: unknown) {
      setError(String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyCode = async () => {
    if (!pendingRecovery) return;
    await navigator.clipboard.writeText(pendingRecovery.code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className="flex h-full flex-col overflow-hidden border"
      style={{
        backgroundColor: 'var(--hub-bg)',
        borderColor: 'var(--hub-border)',
        color: 'var(--hub-ink)',
      }}
    >
      <header
        data-tauri-drag-region
        className="flex h-11 shrink-0 items-center justify-between border-b px-3"
        style={{
          backgroundColor: 'var(--hub-sidebar)',
          borderColor: 'var(--hub-border)',
        }}
      >
        <div data-tauri-drag-region className="flex items-center gap-2.5 pl-1">
          <div
            className="flex h-6 w-6 items-center justify-center rounded-md text-xs font-bold shadow-xs"
            style={{
              background: 'linear-gradient(135deg, #fae8a5 0%, #ecc25e 100%)',
              color: '#4a3a18',
            }}
          >
            P
          </div>
          <span data-tauri-drag-region className="text-[13.5px] font-semibold tracking-tight">
            Pinfold
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Simge Durumuna Küçült"
            onClick={() => void appWindow.minimize()}
            className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-black/5 dark:hover:bg-white/10"
            style={{ color: 'var(--hub-ink-muted)' }}
          >
            <Minus size={14} />
          </button>
          <button
            type="button"
            aria-label="Ekranı Kapla"
            onClick={() => void appWindow.toggleMaximize()}
            className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-black/5 dark:hover:bg-white/10"
            style={{ color: 'var(--hub-ink-muted)' }}
          >
            <Square size={12} />
          </button>
          <button
            type="button"
            aria-label="Kapat"
            onClick={() => void appWindow.close()}
            className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-red-500/15 hover:text-red-600 dark:hover:text-red-400"
            style={{ color: 'var(--hub-ink-muted)' }}
          >
            <X size={15} />
          </button>
        </div>
      </header>

      <main className="paper-surface flex flex-1 items-center justify-center p-6">
        {pendingRecovery ? (
          <div
            className="w-full max-w-md rounded-2xl border p-6"
            style={{
              backgroundColor: 'var(--hub-surface)',
              borderColor: 'var(--hub-border)',
              boxShadow: 'var(--shadow-card-hover)',
            }}
          >
            <div className="flex items-center gap-2.5">
              <div
                className="flex h-10 w-10 items-center justify-center rounded-xl"
                style={{ backgroundColor: 'var(--hub-accent-soft)', color: 'var(--hub-accent)' }}
              >
                <KeyRound size={20} />
              </div>
              <div>
                <h1 className="text-base font-semibold">Kurtarma Kodunu Sakla</h1>
                <p className="text-xs" style={{ color: 'var(--hub-ink-muted)' }}>
                  Şifreni unutursan şifreli notlarını yalnızca bu kodla kurtarabilirsin.
                </p>
              </div>
            </div>

            <div
              className="mt-5 flex items-center justify-between rounded-xl border px-4 py-3"
              style={{
                backgroundColor: 'var(--hub-sidebar)',
                borderColor: 'var(--hub-border-strong)',
              }}
            >
              <span className="font-mono text-base font-bold tracking-widest select-text">
                {pendingRecovery.code}
              </span>
              <button
                type="button"
                onClick={() => void handleCopyCode()}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10"
                style={{ color: 'var(--hub-accent)' }}
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
                <span>{copied ? 'Kopyalandı' : 'Kopyala'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => onAuthenticated(pendingRecovery.account)}
              className="mt-5 w-full rounded-xl py-2.5 text-sm font-semibold text-white transition-all hover:brightness-105"
              style={{ backgroundColor: 'var(--hub-accent)' }}
            >
              Güvenli Yere Kaydettim, Pinfold&apos;a Geç
            </button>
          </div>
        ) : (
          <div
            className="w-full max-w-sm rounded-2xl border p-6"
            style={{
              backgroundColor: 'var(--hub-surface)',
              borderColor: 'var(--hub-border)',
              boxShadow: 'var(--shadow-card-hover)',
            }}
          >
            <div className="mb-5 text-center">
              <div
                className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl text-base font-bold shadow-xs"
                style={{
                  background: 'linear-gradient(135deg, #fae8a5 0%, #ecc25e 100%)',
                  color: '#4a3a18',
                }}
              >
                P
              </div>
              <h1 className="text-lg font-semibold tracking-tight">Pinfold Yerel Kasa</h1>
              <p className="mt-1 text-xs" style={{ color: 'var(--hub-ink-muted)' }}>
                Her hesap bu cihazda ayrı ve şifreli olarak saklanır.
              </p>
            </div>

            {mode !== 'recover' && (
              <div
                className="mb-4 grid grid-cols-2 gap-1 rounded-xl p-1"
                style={{ backgroundColor: 'var(--hub-sidebar)' }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    resetMessages();
                  }}
                  className="rounded-lg py-1.5 text-xs font-semibold transition-colors"
                  style={{
                    backgroundColor: mode === 'login' ? 'var(--hub-surface)' : 'transparent',
                    color: mode === 'login' ? 'var(--hub-ink)' : 'var(--hub-ink-muted)',
                    boxShadow: mode === 'login' ? 'var(--shadow-card)' : 'none',
                  }}
                >
                  Giriş Yap
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    resetMessages();
                  }}
                  className="inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-semibold transition-colors"
                  style={{
                    backgroundColor: mode === 'register' ? 'var(--hub-surface)' : 'transparent',
                    color: mode === 'register' ? 'var(--hub-ink)' : 'var(--hub-ink-muted)',
                    boxShadow: mode === 'register' ? 'var(--shadow-card)' : 'none',
                  }}
                >
                  <UserPlus size={13} />
                  <span>Hesap Oluştur</span>
                </button>
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3">
              {mode === 'register' && (
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--hub-ink-muted)' }}>
                    Görünen Ad
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Örn. Ahmet"
                    maxLength={48}
                    className="w-full rounded-xl border bg-transparent px-3 py-2 text-sm outline-none select-text focus:border-[var(--hub-accent)]"
                    style={{ borderColor: 'var(--hub-border-strong)' }}
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--hub-ink-muted)' }}>
                  Kullanıcı Adı
                </label>
                <input
                  type="text"
                  autoFocus
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="ahmet"
                  autoComplete="username"
                  className="w-full rounded-xl border bg-transparent px-3 py-2 text-sm outline-none select-text focus:border-[var(--hub-accent)]"
                  style={{ borderColor: 'var(--hub-border-strong)' }}
                />
              </div>

              {mode === 'recover' && (
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--hub-ink-muted)' }}>
                    Kurtarma Kodu
                  </label>
                  <input
                    type="text"
                    required
                    value={recoveryCodeInput}
                    onChange={(e) => setRecoveryCodeInput(e.target.value)}
                    placeholder="PF-XXXX-XXXX-XXXX"
                    className="w-full rounded-xl border bg-transparent px-3 py-2 font-mono text-sm uppercase outline-none select-text focus:border-[var(--hub-accent)]"
                    style={{ borderColor: 'var(--hub-border-strong)' }}
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--hub-ink-muted)' }}>
                  {mode === 'recover' ? 'Yeni Şifre' : 'Şifre'}
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="En az 6 karakter"
                  className="w-full rounded-xl border bg-transparent px-3 py-2 text-sm outline-none select-text focus:border-[var(--hub-accent)]"
                  style={{ borderColor: 'var(--hub-border-strong)' }}
                />
              </div>

              {mode === 'register' && (
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--hub-ink-muted)' }}>
                    Şifre Tekrarı
                  </label>
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Şifreyi tekrar gir"
                    className="w-full rounded-xl border bg-transparent px-3 py-2 text-sm outline-none select-text focus:border-[var(--hub-accent)]"
                    style={{ borderColor: 'var(--hub-border-strong)' }}
                  />
                </div>
              )}

              {error && (
                <p className="rounded-lg px-2.5 py-1.5 text-xs font-medium" style={{ backgroundColor: 'var(--hub-danger-soft)', color: 'var(--hub-danger)' }}>
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="mt-1 w-full rounded-xl py-2.5 text-sm font-semibold text-white transition-all hover:brightness-105 disabled:opacity-50"
                style={{ backgroundColor: 'var(--hub-accent)' }}
              >
                {submitting
                  ? 'İşleniyor…'
                  : mode === 'login'
                    ? 'Giriş Yap'
                    : mode === 'register'
                      ? 'Hesap Oluştur'
                      : 'Şifreyi Sıfırla'}
              </button>
            </form>

            <div className="mt-4 text-center">
              {mode === 'login' ? (
                <button
                  type="button"
                  onClick={() => {
                    setMode('recover');
                    resetMessages();
                  }}
                  className="text-xs hover:underline"
                  style={{ color: 'var(--hub-ink-muted)' }}
                >
                  Şifremi unuttum (Kurtarma koduyla sıfırla)
                </button>
              ) : mode === 'recover' ? (
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    resetMessages();
                  }}
                  className="text-xs hover:underline"
                  style={{ color: 'var(--hub-ink-muted)' }}
                >
                  Giriş ekranına dön
                </button>
              ) : null}
            </div>

            <div
              className="mt-5 flex items-center justify-center gap-1.5 border-t pt-3 text-[11px]"
              style={{ borderColor: 'var(--hub-border)', color: 'var(--hub-ink-subtle)' }}
            >
              <ShieldCheck size={13} style={{ color: 'var(--hub-accent)' }} />
              <span>AES-256-GCM şifreli · Bulutsuz · Çıkış yapana kadar oturum açık</span>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
