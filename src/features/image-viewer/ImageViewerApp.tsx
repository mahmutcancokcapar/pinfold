import { useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { ArrowCounterClockwise, MagnifyingGlassMinus, MagnifyingGlassPlus, X } from '@phosphor-icons/react';

function getSrcFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.get('src');
}

export function ImageViewerApp() {
  const src = getSrcFromUrl();
  const [zoom, setZoom] = useState(1);

  const closeViewer = () => {
    void getCurrentWindow().close();
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeViewer();
      } else if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        setZoom((z) => Math.min(3, Math.round((z + 0.25) * 100) / 100));
      } else if (event.key === '-') {
        event.preventDefault();
        setZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100));
      } else if (event.key === '0') {
        event.preventDefault();
        setZoom(1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!src) {
    return null;
  }

  return (
    <div
      onClick={closeViewer}
      onWheel={(e) => {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.15 : -0.15;
        setZoom((z) => Math.min(3, Math.max(0.5, Math.round((z + delta) * 100) / 100)));
      }}
      className="relative flex h-full w-full items-center justify-center overflow-auto select-none"
      style={{ backgroundColor: 'rgba(13, 12, 10, 0.94)' }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="fixed top-4 right-4 z-20 flex items-center gap-1 rounded-md border px-2 py-1.5"
        style={{
          backgroundColor: 'rgba(28, 26, 23, 0.92)',
          borderColor: 'rgba(255, 255, 255, 0.14)',
          color: '#f5f2eb',
          boxShadow: '0 10px 28px rgba(0, 0, 0, 0.5)',
        }}
      >
        <button
          type="button"
          title="Uzaklaştır (-)"
          onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100))}
          className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-white/10"
        >
          <MagnifyingGlassMinus size={15} />
        </button>
        <span className="min-w-11 text-center font-mono text-xs font-medium">
          %{Math.round(zoom * 100)}
        </span>
        <button
          type="button"
          title="Yakınlaştır (+)"
          onClick={() => setZoom((z) => Math.min(3, Math.round((z + 0.25) * 100) / 100))}
          className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-white/10"
        >
          <MagnifyingGlassPlus size={15} />
        </button>
        <button
          type="button"
          title="Sıfırla (0)"
          onClick={() => setZoom(1)}
          className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-white/10"
        >
          <ArrowCounterClockwise size={14.5} />
        </button>
        <div className="mx-1 h-4 w-px bg-white/15" />
        <button
          type="button"
          title="Kapat (Esc)"
          onClick={closeViewer}
          className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-red-500/25 hover:text-red-300"
        >
          <X size={15} />
        </button>
      </div>

      <img
        src={src}
        alt="Tam ekran önizleme"
        draggable={false}
        onClick={(e) => e.stopPropagation()}
        style={{
          transform: `scale(${zoom})`,
          transition: 'transform 120ms ease-out',
        }}
        className="max-h-[90vh] max-w-[92vw] rounded-md object-contain shadow-2xl"
      />
    </div>
  );
}
