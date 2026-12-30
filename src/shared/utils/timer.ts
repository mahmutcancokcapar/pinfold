export interface FocusTimerState {
  remainingSec: number;
  totalSec: number;
  running: boolean;
  finished: boolean;
}

export function formatTimerClock(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
