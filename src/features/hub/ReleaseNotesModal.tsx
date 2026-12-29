import { useEffect, useState } from 'react';
import { getVersion } from '@tauri-apps/api/app';
import { Sparkle, X } from '@phosphor-icons/react';

interface ReleaseEntry {
  id: number;
  tag_name: string;
  name: string;
  body: string;
  published_at: string;
}

interface ReleaseNotesModalProps {
  onClose: () => void;
}

const RELEASES_API_URL =
  'https://api.github.com/repos/mahmutcancokcapar/pinfold/releases?per_page=15';

function formatReleaseDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function cleanReleaseBody(raw: string): string[] {
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('###'));
}

export function ReleaseNotesModal({ onClose }: ReleaseNotesModalProps) {
  const [releases, setReleases] = useState<ReleaseEntry[]>([]);
  const [currentVersion, setCurrentVersion] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void getVersion()
      .then((ver) => {
        if (active) setCurrentVersion(ver);
      })
      .catch(() => undefined);

    fetch(RELEASES_API_URL, {
      headers: { Accept: 'application/vnd.github+json' },
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as ReleaseEntry[];
        if (active) {
          setReleases(data);
        }
      })
      .catch(() => {
        if (active) {
          setError('Sürüm notları yüklenemedi. İnternet bağlantını kontrol edip tekrar dene.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[82vh] w-full max-w-lg flex-col overflow-hidden rounded-md border"
        style={{
          backgroundColor: 'var(--hub-surface)',
          borderColor: 'var(--hub-border)',
          color: 'var(--hub-ink)',
          boxShadow: 'var(--shadow-popover)',
        }}
      >
        <header
          className="flex items-center justify-between border-b px-5 py-3.5"
          style={{
            borderColor: 'var(--hub-border)',
            backgroundColor: 'var(--hub-sidebar)',
          }}
        >
          <div className="flex items-center gap-2">
            <Sparkle size={16} weight="duotone" style={{ color: 'var(--hub-accent)' }} />
            <h2 className="text-sm font-semibold">Sürüm Notları</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-black/5 dark:hover:bg-white/10"
            style={{ color: 'var(--hub-ink-muted)' }}
          >
            <X size={15} />
          </button>
        </header>

        <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-5">
          {loading ? (
            <div className="py-10 text-center text-xs" style={{ color: 'var(--hub-ink-subtle)' }}>
              Sürüm notları yükleniyor…
            </div>
          ) : error ? (
            <div className="py-10 text-center text-xs" style={{ color: 'var(--hub-ink-muted)' }}>
              {error}
            </div>
          ) : releases.length === 0 ? (
            <div className="py-10 text-center text-xs" style={{ color: 'var(--hub-ink-subtle)' }}>
              Henüz yayınlanmış sürüm notu yok.
            </div>
          ) : (
            releases.map((rel) => {
              const normalizedTag = rel.tag_name.replace(/^v/i, '');
              const isCurrent = currentVersion && normalizedTag === currentVersion;
              const lines = cleanReleaseBody(rel.body || '');

              return (
                <article
                  key={rel.id}
                  className="flex flex-col gap-2 rounded-md border p-3.5"
                  style={{
                    backgroundColor: 'var(--hub-sidebar)',
                    borderColor: isCurrent ? 'var(--hub-accent)' : 'var(--hub-border)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold">
                        {rel.name || rel.tag_name}
                      </span>
                      {isCurrent && (
                        <span
                          className="rounded-sm px-1.5 py-0.5 text-[10px] font-semibold"
                          style={{
                            backgroundColor: 'var(--hub-accent-soft)',
                            color: 'var(--hub-accent)',
                          }}
                        >
                          Kurulu
                        </span>
                      )}
                    </div>
                    <span className="text-[11px]" style={{ color: 'var(--hub-ink-subtle)' }}>
                      {formatReleaseDate(rel.published_at)}
                    </span>
                  </div>

                  {lines.length > 0 ? (
                    <ul
                      className="flex flex-col gap-1 text-xs leading-relaxed"
                      style={{ color: 'var(--hub-ink-muted)' }}
                    >
                      {lines.map((line, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <span style={{ color: 'var(--hub-accent)' }}>•</span>
                          <span>{line.replace(/^[-*]\s*/, '')}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs" style={{ color: 'var(--hub-ink-subtle)' }}>
                      Bu sürüm için açıklama eklenmemiş.
                    </p>
                  )}
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
