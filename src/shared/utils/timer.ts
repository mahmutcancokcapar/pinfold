export interface FocusTimerState {
  remainingSec: number;
  totalSec: number;
  running: boolean;
  finished: boolean;
}

interface PersistedFocusTimer {
  totalSec: number;
  running: boolean;
  finished: boolean;
  endsAtMs: number | null;
  pausedRemainingSec: number;
  notified?: boolean;
}

const TIMER_KEY_PREFIX = 'pinfold-focus-timer:';

export function formatTimerClock(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function saveFocusTimer(noteId: string, state: FocusTimerState | null): void {
  const key = `${TIMER_KEY_PREFIX}${noteId}`;
  if (!state) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // ignore storage errors
    }
    return;
  }
  const payload: PersistedFocusTimer = {
    totalSec: state.totalSec,
    running: state.running,
    finished: state.finished,
    endsAtMs: state.running ? Date.now() + state.remainingSec * 1000 : null,
    pausedRemainingSec: state.remainingSec,
    notified: state.finished,
  };
  try {
    window.localStorage.setItem(key, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
}

export function loadFocusTimer(noteId: string): { state: FocusTimerState; justFinished: boolean } | null {
  const key = `${TIMER_KEY_PREFIX}${noteId}`;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedFocusTimer;
    if (parsed.finished) {
      return {
        state: {
          remainingSec: 0,
          totalSec: parsed.totalSec,
          running: false,
          finished: true,
        },
        justFinished: false,
      };
    }
    if (parsed.running && parsed.endsAtMs !== null) {
      const rem = Math.ceil((parsed.endsAtMs - Date.now()) / 1000);
      if (rem <= 0) {
        const finishedState: FocusTimerState = {
          remainingSec: 0,
          totalSec: parsed.totalSec,
          running: false,
          finished: true,
        };
        saveFocusTimer(noteId, finishedState);
        return { state: finishedState, justFinished: !parsed.notified };
      }
      return {
        state: {
          remainingSec: rem,
          totalSec: parsed.totalSec,
          running: true,
          finished: false,
        },
        justFinished: false,
      };
    }
    return {
      state: {
        remainingSec: Math.max(0, parsed.pausedRemainingSec),
        totalSec: parsed.totalSec,
        running: false,
        finished: false,
      },
      justFinished: false,
    };
  } catch {
    return null;
  }
}

export function popExpiredFocusTimerNoteIds(): string[] {
  const expired: string[] = [];
  try {
    const now = Date.now();
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key || !key.startsWith(TIMER_KEY_PREFIX)) continue;
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as PersistedFocusTimer;
      if (parsed.running && parsed.endsAtMs !== null && parsed.endsAtMs <= now && !parsed.notified) {
        const noteId = key.slice(TIMER_KEY_PREFIX.length);
        const updated: PersistedFocusTimer = {
          ...parsed,
          running: false,
          finished: true,
          endsAtMs: null,
          pausedRemainingSec: 0,
          notified: true,
        };
        window.localStorage.setItem(key, JSON.stringify(updated));
        expired.push(noteId);
      }
    }
  } catch {
    // ignore storage errors
  }
  return expired;
}
