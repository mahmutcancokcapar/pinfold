import { useState } from 'react';
import { Lock } from '@phosphor-icons/react';

interface PinLockScreenProps {
  onVerify: (pin: string) => Promise<boolean>;
}

export function PinLockScreen({ onVerify }: PinLockScreenProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!pin.trim() || checking) return;
    setChecking(true);
    setError(null);
    try {
      const ok = await onVerify(pin);
      if (!ok) {
        setError('PIN hatalı. Tekrar dene.');
        setPin('');
      }
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
      <div
        className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl"
        style={{ backgroundColor: 'rgba(128, 120, 108, 0.14)', color: 'var(--note-accent)' }}
      >
        <Lock size={22} weight="duotone" />
      </div>
      <h2 className="text-sm font-semibold">Bu not kilitli</h2>
      <p className="mt-1 text-xs" style={{ color: 'var(--note-muted)' }}>
        İçeriği görüntülemek için PIN kodunu gir.
      </p>

      <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 flex w-full max-w-[200px] flex-col gap-2">
        <input
          type="password"
          autoFocus
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          placeholder="PIN"
          maxLength={12}
          className="w-full rounded-xl border bg-transparent px-3 py-2 text-center text-sm tracking-widest outline-none select-text"
          style={{ borderColor: 'var(--note-border)', color: 'var(--note-ink)' }}
        />
        {error && (
          <p className="text-[11px] font-medium" style={{ color: '#c2413b' }}>
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={!pin.trim() || checking}
          className="rounded-xl py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-45"
          style={{ backgroundColor: 'var(--note-accent)' }}
        >
          {checking ? 'Doğrulanıyor…' : 'Kilidi Aç'}
        </button>
      </form>
    </div>
  );
}
