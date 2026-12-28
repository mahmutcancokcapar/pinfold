import { useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  ArrowRight,
  Check,
  CheckCircle,
  Copy,
  Eye,
  EyeSlash,
  Key,
  Minus,
  PushPin,
  Square,
  X,
} from '@phosphor-icons/react';

import pinfoldLogo from '@/assets/pinfold-logo.png';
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
  const [showPassword, setShowPassword] = useState(false);
  const [recoveryCodeInput, setRecoveryCodeInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingRecovery, setPendingRecovery] = useState<{
    account: Account;
    code: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
  };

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

  const heading =
    mode === 'login'
      ? 'Tekrar hoş geldin'
      : mode === 'register'
        ? 'Yerel hesabını oluştur'
        : 'Şifreni sıfırla';

  const subtitle =
    mode === 'login'
      ? 'Notlarına ve açık pencerelerine kaldığın yerden devam et.'
      : mode === 'register'
        ? 'Bu cihazda yalnızca sana özel, şifreli bir çalışma alanı açılır.'
        : 'Kayıt sırasında aldığın tek seferlik kurtarma kodunu gir.';

  return (
    <div
      className="relative flex h-full flex-col overflow-hidden border"
      style={{
        backgroundColor: 'var(--hub-bg)',
        borderColor: 'var(--hub-border)',
        color: 'var(--hub-ink)',
      }}
    >
      <div
        data-tauri-drag-region
        className="absolute inset-x-0 top-0 z-20 flex h-11 items-center justify-end px-3"
      >
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            aria-label="Simge Durumuna Küçült"
            onClick={() => void appWindow.minimize()}
            className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/8 dark:hover:bg-white/10"
            style={{ color: 'var(--hub-ink-muted)' }}
          >
            <Minus size={14} />
          </button>
          <button
            type="button"
            aria-label="Ekranı Kapla"
            onClick={() => void appWindow.toggleMaximize()}
            className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/8 dark:hover:bg-white/10"
            style={{ color: 'var(--hub-ink-muted)' }}
          >
            <Square size={11.5} />
          </button>
          <button
            type="button"
            aria-label="Kapat"
            onClick={() => void appWindow.close()}
            className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-red-500/15 hover:text-red-500"
            style={{ color: 'var(--hub-ink-muted)' }}
          >
            <X size={15} />
          </button>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-12">
        <aside
          data-tauri-drag-region
          className="paper-surface relative hidden flex-col justify-between overflow-hidden border-r p-10 md:col-span-5 md:flex"
          style={{
            backgroundColor: 'var(--hub-sidebar)',
            borderColor: 'var(--hub-border)',
          }}
        >
          <div
            className="pointer-events-none absolute -top-24 -left-24 h-72 w-72 rounded-full opacity-25 blur-3xl dark:opacity-15"
            style={{
              background: 'radial-gradient(circle, #f59e0b 0%, #ef5a4f 60%, transparent 100%)',
            }}
          />

          <div data-tauri-drag-region className="relative z-10 flex items-center gap-2.5">
            <img
              src={pinfoldLogo}
              alt="Pinfold"
              draggable={false}
              className="h-8 w-8 object-contain"
            />
            <span className="text-[16px] font-semibold tracking-tight">Pinfold</span>
          </div>

          <div className="relative z-10 my-auto py-8">
            <div className="relative mx-auto h-56 w-full max-w-[280px]">
              <div
                data-note-color="sage"
                className="paper-surface absolute top-6 right-0 w-48 rotate-[4deg] rounded-2xl border p-3.5 transition-transform duration-500 hover:rotate-[2deg]"
                style={{
                  backgroundColor: 'var(--note-bg)',
                  borderColor: 'var(--note-border)',
                  color: 'var(--note-ink)',
                  boxShadow: 'var(--shadow-card-hover)',
                }}
              >
                <div className="flex items-center justify-between text-[11px] font-semibold opacity-70">
                  <span>#fikirler</span>
                  <PushPin size={12} weight="fill" style={{ color: 'var(--note-accent)' }} />
                </div>
                <p className="mt-2 text-[12px] leading-relaxed" style={{ color: 'var(--note-muted)' }}>
                  Sunum akışını sadeleştir, açılış ekranına canlı önizleme ekle.
                </p>
              </div>

              <div
                data-note-color="butter"
                className="paper-surface absolute top-0 left-0 w-52 -rotate-[3deg] rounded-2xl border p-4 transition-transform duration-500 hover:-rotate-[1deg]"
                style={{
                  backgroundColor: 'var(--note-bg)',
                  borderColor: 'var(--note-border)',
                  color: 'var(--note-ink)',
                  boxShadow: 'var(--shadow-popover)',
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[12.5px] font-semibold tracking-tight">Bugün</span>
                  <span
                    className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
                    style={{ backgroundColor: 'rgba(128,120,108,0.14)', color: 'var(--note-accent)' }}
                  >
                    <CheckCircle size={11} weight="duotone" />
                    2/3
                  </span>
                </div>
                <div className="mt-2.5 flex flex-col gap-1.5 text-[11.5px]">
                  <div className="flex items-center gap-2 opacity-55 line-through">
                    <span className="h-3 w-3 rounded-[3px] bg-amber-600/80" />
                    <span>Arayüz taslağını çiz</span>
                  </div>
                  <div className="flex items-center gap-2 opacity-55 line-through">
                    <span className="h-3 w-3 rounded-[3px] bg-amber-600/80" />
                    <span>Kısayolları test et</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded-[3px] border border-amber-700/40" />
                    <span>v1.0 notlarını topla</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6">
              <h2 className="text-[21px] leading-snug font-semibold tracking-tight">
                Düşüncelerin masanda,
                <br />
                verilerin yalnızca sende.
              </h2>
              <p className="mt-2.5 text-[13px] leading-relaxed" style={{ color: 'var(--hub-ink-muted)' }}>
                Bulut yok, izleme yok. Her hesap cihazında kendi şifreli klasöründe yaşar.
              </p>
            </div>
          </div>

          <div className="relative z-10 text-[11.5px]" style={{ color: 'var(--hub-ink-subtle)' }}>
            Pinfold · Yerel ve şifreli masaüstü çalışma alanı
          </div>
        </aside>

        <main className="flex flex-col justify-center px-8 py-12 sm:px-14 md:col-span-7 lg:px-20">
          {pendingRecovery ? (
            <div className="mx-auto w-full max-w-md">
              <div
                className="mb-5 inline-flex h-11 w-11 items-center justify-center rounded-2xl"
                style={{ backgroundColor: 'var(--hub-accent-soft)', color: 'var(--hub-accent)' }}
              >
                <Key size={22} weight="duotone" />
              </div>
              <h1 className="text-2xl font-semibold tracking-tight">Kurtarma kodunu sakla</h1>
              <p className="mt-2 text-[13.5px] leading-relaxed" style={{ color: 'var(--hub-ink-muted)' }}>
                Hesabın şifreli olarak oluşturuldu. Şifreni unutursan notlarını yalnızca bu tek
                seferlik kodla geri açabilirsin.
              </p>

              <div
                className="mt-6 flex items-center justify-between rounded-2xl border px-4 py-3.5"
                style={{
                  backgroundColor: 'var(--hub-surface)',
                  borderColor: 'var(--hub-border-strong)',
                }}
              >
                <span className="font-mono text-base font-bold tracking-[0.14em] select-text">
                  {pendingRecovery.code}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyCode()}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                  style={{ color: 'var(--hub-accent)' }}
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copied ? 'Kopyalandı' : 'Kopyala'}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => onAuthenticated(pendingRecovery.account)}
                className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-white transition-all hover:brightness-105 active:scale-[0.99]"
                style={{
                  background: 'linear-gradient(135deg, #e58e3c 0%, #d95b43 100%)',
                }}
              >
                <span>Güvenli yere kaydettim, devam et</span>
                <ArrowRight size={16} />
              </button>
            </div>
          ) : (
            <div className="mx-auto w-full max-w-[360px]">
              <div className="mb-8">
                <div className="mb-4 flex items-center gap-2 md:hidden">
                  <img src={pinfoldLogo} alt="Pinfold" className="h-7 w-7 object-contain" />
                  <span className="text-sm font-semibold">Pinfold</span>
                </div>
                <h1 className="text-[26px] font-semibold tracking-tight">{heading}</h1>
                <p className="mt-1.5 text-[13.5px] leading-relaxed" style={{ color: 'var(--hub-ink-muted)' }}>
                  {subtitle}
                </p>
              </div>

              <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
                {mode === 'register' && (
                  <div>
                    <label
                      className="mb-1.5 block text-[12px] font-medium"
                      style={{ color: 'var(--hub-ink-muted)' }}
                    >
                      Adın
                    </label>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Örn. Kurtuluş"
                      maxLength={48}
                      className="w-full rounded-xl border px-3.5 py-2.5 text-[14px] transition-colors outline-none select-text focus:border-[#e58e3c]"
                      style={{
                        backgroundColor: 'var(--hub-surface)',
                        borderColor: 'var(--hub-border)',
                      }}
                    />
                  </div>
                )}

                <div>
                  <label
                    className="mb-1.5 block text-[12px] font-medium"
                    style={{ color: 'var(--hub-ink-muted)' }}
                  >
                    Kullanıcı adı
                  </label>
                  <input
                    type="text"
                    autoFocus
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="kullaniciadi"
                    autoComplete="username"
                    className="w-full rounded-xl border px-3.5 py-2.5 text-[14px] transition-colors outline-none select-text focus:border-[#e58e3c]"
                    style={{
                      backgroundColor: 'var(--hub-surface)',
                      borderColor: 'var(--hub-border)',
                    }}
                  />
                </div>

                {mode === 'recover' && (
                  <div>
                    <label
                      className="mb-1.5 block text-[12px] font-medium"
                      style={{ color: 'var(--hub-ink-muted)' }}
                    >
                      Kurtarma kodu
                    </label>
                    <input
                      type="text"
                      required
                      value={recoveryCodeInput}
                      onChange={(e) => setRecoveryCodeInput(e.target.value)}
                      placeholder="PF-XXXX-XXXX-XXXX"
                      className="w-full rounded-xl border px-3.5 py-2.5 font-mono text-[14px] uppercase transition-colors outline-none select-text focus:border-[#e58e3c]"
                      style={{
                        backgroundColor: 'var(--hub-surface)',
                        borderColor: 'var(--hub-border)',
                      }}
                    />
                  </div>
                )}

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label
                      className="text-[12px] font-medium"
                      style={{ color: 'var(--hub-ink-muted)' }}
                    >
                      {mode === 'recover' ? 'Yeni şifre' : 'Şifre'}
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => switchMode('recover')}
                        className="text-[11.5px] font-medium transition-opacity hover:opacity-80"
                        style={{ color: 'var(--hub-accent)' }}
                      >
                        Şifremi unuttum
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-xl border py-2.5 pr-10 pl-3.5 text-[14px] transition-colors outline-none select-text focus:border-[#e58e3c]"
                      style={{
                        backgroundColor: 'var(--hub-surface)',
                        borderColor: 'var(--hub-border)',
                      }}
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-label={showPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 opacity-60 transition-opacity hover:opacity-100"
                      style={{ color: 'var(--hub-ink-muted)' }}
                    >
                      {showPassword ? <EyeSlash size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                {mode === 'register' && (
                  <div>
                    <label
                      className="mb-1.5 block text-[12px] font-medium"
                      style={{ color: 'var(--hub-ink-muted)' }}
                    >
                      Şifre tekrarı
                    </label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-xl border px-3.5 py-2.5 text-[14px] transition-colors outline-none select-text focus:border-[#e58e3c]"
                      style={{
                        backgroundColor: 'var(--hub-surface)',
                        borderColor: 'var(--hub-border)',
                      }}
                    />
                  </div>
                )}

                {error && (
                  <p
                    className="rounded-xl px-3 py-2 text-xs font-medium"
                    style={{ backgroundColor: 'var(--hub-danger-soft)', color: 'var(--hub-danger)' }}
                  >
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-[14px] font-semibold text-white shadow-sm transition-all hover:brightness-105 active:scale-[0.99] disabled:opacity-50"
                  style={{
                    background: 'linear-gradient(135deg, #e58e3c 0%, #d95b43 100%)',
                  }}
                >
                  <span>
                    {submitting
                      ? 'İşleniyor…'
                      : mode === 'login'
                        ? 'Giriş Yap'
                        : mode === 'register'
                          ? 'Hesabı Oluştur'
                          : 'Şifreyi Sıfırla'}
                  </span>
                  {!submitting && <ArrowRight size={15} />}
                </button>
              </form>

              <div className="mt-7 text-[13px]" style={{ color: 'var(--hub-ink-muted)' }}>
                {mode === 'login' ? (
                  <>
                    Henüz yerel hesabın yok mu?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('register')}
                      className="font-semibold hover:underline"
                      style={{ color: 'var(--hub-ink)' }}
                    >
                      Hesap oluştur
                    </button>
                  </>
                ) : (
                  <>
                    Zaten hesabın var mı?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="font-semibold hover:underline"
                      style={{ color: 'var(--hub-ink)' }}
                    >
                      Giriş yap
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
