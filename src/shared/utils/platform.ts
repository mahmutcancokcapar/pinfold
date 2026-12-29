export const IS_MAC =
  typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent);

export const IS_WINDOWS =
  typeof navigator !== 'undefined' && /win/i.test(navigator.platform || navigator.userAgent);

export function formatShortcutLabel(keys: string): string {
  if (!IS_MAC) return keys;
  return keys
    .replace(/\bCtrl\+/gi, '⌘')
    .replace(/\bSuper\+/gi, '⌘')
    .replace(/\bAlt\+/gi, '⌥')
    .replace(/\bShift\+/gi, '⇧');
}
