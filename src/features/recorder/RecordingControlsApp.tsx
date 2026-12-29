import { useEffect, useState } from 'react';
import {
  ArrowCounterClockwise,
  ArrowUpRight,
  Broom,
  Circle,
  EyeSlash,
  Highlighter,
  Microphone,
  MicrophoneSlash,
  Pause,
  PencilSimple,
  Play,
  Sparkle,
  Square,
  Stop,
  X,
} from '@phosphor-icons/react';

import { pinfoldApi } from '@/shared/api/pinfold';
import type { RecordingStatusPayload } from '@/shared/types/note';

type LiveTool = 'laser' | 'arrow' | 'rect' | 'circle' | 'pen' | 'highlighter' | 'censor';

function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function RecordingControlsApp() {
  const [status, setStatus] = useState<RecordingStatusPayload | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [activeTool, setActiveTool] = useState<LiveTool>('laser');
  const [stopping, setStopping] = useState(false);

  useEffect(() => {
    let active = true;
    void pinfoldApi.getRecordingStatus().then((initial) => {
      if (active && initial) setStatus(initial);
    });
    const unlisten = pinfoldApi.onRecordingState((next) => {
      if (active) setStatus(next);
    });
    return () => {
      active = false;
      void unlisten.then((f) => f());
    };
  }, []);

  useEffect(() => {
    if (status?.paused) return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [status?.paused]);

  const paused = status?.paused ?? false;
  const drawMode = status?.drawMode ?? false;
  const micMuted = status?.micMuted ?? false;

  const selectTool = (next: LiveTool) => {
    setActiveTool(next);
    void pinfoldApi.emitRecordingDrawCommand(`tool:${next}`);
    if (!drawMode) {
      void pinfoldApi.setRecordingDrawMode(true);
    }
  };

  const handleStop = async () => {
    if (stopping) return;
    setStopping(true);
    try {
      await pinfoldApi.stopScreenRecording();
    } catch {
      setStopping(false);
    }
  };

  return (
    <div className="flex h-full w-full items-center justify-center bg-transparent px-1 select-none">
      <div
        data-tauri-drag-region
        className="flex h-11 items-center gap-1.5 rounded-md border px-2.5 text-xs"
        style={{
          backgroundColor: 'rgba(24, 22, 19, 0.94)',
          borderColor: 'rgba(255, 255, 255, 0.16)',
          color: '#f5f2eb',
          boxShadow: '0 10px 28px rgba(0, 0, 0, 0.5)',
        }}
      >
        <div data-tauri-drag-region className="flex items-center gap-2 pr-1">
          <span
            className={`h-2.5 w-2.5 rounded-full ${paused ? 'bg-amber-400' : 'animate-pulse bg-red-500'}`}
          />
          <span data-tauri-drag-region className="font-mono text-[12px] font-semibold">
            {formatElapsed(elapsedSec)}
          </span>
        </div>

        <button
          type="button"
          title={paused ? 'Devam Et' : 'Duraklat'}
          onClick={() =>
            void (paused ? pinfoldApi.resumeScreenRecording() : pinfoldApi.pauseScreenRecording())
          }
          className="flex h-7 w-7 items-center justify-center rounded-md text-neutral-200 hover:bg-white/12"
        >
          {paused ? <Play size={14} weight="fill" /> : <Pause size={14} weight="fill" />}
        </button>

        <button
          type="button"
          title={micMuted ? 'Mikrofonu Aç' : 'Mikrofonu Sustur'}
          onClick={() => void pinfoldApi.setRecordingMicMuted(!micMuted)}
          className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-white/12"
          style={{ color: micMuted ? '#fca5a5' : '#86efac' }}
        >
          {micMuted ? <MicrophoneSlash size={14.5} /> : <Microphone size={14.5} />}
        </button>

        <div className="mx-0.5 h-5 w-px bg-white/15" />

        <button
          type="button"
          title={drawMode ? 'Çizim Modunu Kapat (Ekrana Tıkla)' : 'Canlı Çizim Modunu Aç'}
          onClick={() => void pinfoldApi.setRecordingDrawMode(!drawMode)}
          className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-semibold transition-colors"
          style={{
            backgroundColor: drawMode ? 'rgba(245, 158, 11, 0.28)' : 'rgba(255,255,255,0.08)',
            color: drawMode ? '#fcd34d' : '#d6d3cd',
          }}
        >
          <PencilSimple size={13.5} />
          <span>{drawMode ? 'Çizim Açık' : 'Çiz'}</span>
        </button>

        {drawMode && (
          <div className="flex items-center gap-0.5">
            {(
              [
                { id: 'laser', label: 'Solan Lazer Kalem', icon: Sparkle },
                { id: 'arrow', label: 'Ok', icon: ArrowUpRight },
                { id: 'rect', label: 'Dikdörtgen', icon: Square },
                { id: 'circle', label: 'Çember', icon: Circle },
                { id: 'highlighter', label: 'Vurgulayıcı', icon: Highlighter },
                { id: 'censor', label: 'Sansür Kutusu', icon: EyeSlash },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const selected = activeTool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  onClick={() => selectTool(item.id)}
                  className="flex h-7 w-7 items-center justify-center rounded-md transition-colors"
                  style={{
                    backgroundColor: selected ? 'rgba(245, 158, 11, 0.25)' : 'transparent',
                    color: selected ? '#fcd34d' : '#d6d3cd',
                  }}
                >
                  <Icon size={14} />
                </button>
              );
            })}
            <button
              type="button"
              title="Geri Al"
              onClick={() => void pinfoldApi.emitRecordingDrawCommand('undo')}
              className="flex h-7 w-7 items-center justify-center rounded-md text-neutral-300 hover:bg-white/10"
            >
              <ArrowCounterClockwise size={13.5} />
            </button>
            <button
              type="button"
              title="Çizimleri Temizle"
              onClick={() => void pinfoldApi.emitRecordingDrawCommand('clear')}
              className="flex h-7 w-7 items-center justify-center rounded-md text-neutral-300 hover:bg-white/10"
            >
              <Broom size={13.5} />
            </button>
          </div>
        )}

        <div className="mx-0.5 h-5 w-px bg-white/15" />

        <button
          type="button"
          disabled={stopping}
          title="Kaydı Durdur ve Önizle"
          onClick={() => void handleStop()}
          className="inline-flex h-7 items-center gap-1 rounded-md bg-red-600 px-2.5 text-[11.5px] font-semibold text-white hover:bg-red-500 disabled:opacity-50"
        >
          <Stop size={13} weight="fill" />
          <span>{stopping ? 'Bitiriliyor…' : 'Durdur'}</span>
        </button>

        <button
          type="button"
          title="Kaydı İptal Et"
          onClick={() => void pinfoldApi.cancelScreenRecording()}
          className="flex h-7 w-7 items-center justify-center rounded-md text-neutral-400 hover:bg-white/10 hover:text-white"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
}
