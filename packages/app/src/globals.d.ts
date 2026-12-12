import type { NativeStorage } from './storage/driver';

// The bridge that the desktop app's preload script exposes.
declare global {
  interface Window {
    sunto?: NativeStorage & {
      platform: 'macos';
      showEmojiPanel: () => Promise<void>;
      // Calls `listener` with each command chosen from the menus, until the
      // returned function is called.
      onCommand: (listener: (command: string) => void) => () => void;
    };
  }
}
