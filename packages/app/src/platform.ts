import { Capacitor } from '@capacitor/core';
import { request } from './storage/driver';

// Native capabilities belong here, keeping UI components independent of each shell.
export function getPlatform(): 'macos' | 'ios' | 'web' {
  if (window.sunto?.platform === 'macos') return 'macos';
  return Capacitor.getPlatform() === 'ios' ? 'ios' : 'web';
}
const ios = Capacitor.getPlatform() === 'ios';

// Opens the system emoji picker for the focused field, where the shell can;
// elsewhere the field's own keyboard offers emoji.
export function showEmojiPanel() {
  void window.sunto?.showEmojiPanel();
}

export type Haptic =
  'light' | 'medium' | 'rigid' | 'selection' | 'success' | 'warning';
// Plays a haptic on the iPhone; elsewhere does nothing.
export function haptic(kind: Haptic = 'light') {
  if (ios) request('haptic', kind).catch(() => {});
}

// The iPhone's text follows the size chosen in Settings (Dynamic Type),
// which WebKit gives the system body font. Its default size is 17px, so the
// app's text grows or shrinks by the same share, within limits the layout
// holds up to. It is checked again whenever the app returns.
export function followTextSize() {
  if (!ios) return;
  const probe = document.createElement('span');
  probe.style.font = '-apple-system-body';
  probe.style.position = 'absolute';
  probe.style.visibility = 'hidden';
  const apply = () => {
    document.body.append(probe);
    const size = parseFloat(getComputedStyle(probe).fontSize) || 17;
    probe.remove();
    const scale = Math.min(1.5, Math.max(0.85, size / 17));
    document.documentElement.style.setProperty(
      '-webkit-text-size-adjust',
      `${Math.round(scale * 100)}%`,
    );
  };
  apply();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) apply();
  });
}
