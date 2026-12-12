const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld(
  'sunto',
  Object.freeze({
    platform: 'macos',
    request: (/** @type {{command: string, data?: string}} */ options) =>
      ipcRenderer.invoke('sunto:storage', options),
    showEmojiPanel: () => ipcRenderer.invoke('sunto:emoji'),
    // Calls `listener` with each command chosen from the menus.
    onCommand: (/** @type {(command: string) => void} */ listener) => {
      const handler = (
        /** @type {unknown} */ _event,
        /** @type {string} */ command,
      ) => listener(command);
      ipcRenderer.on('sunto:command', handler);
      return () => void ipcRenderer.removeListener('sunto:command', handler);
    },
  }),
);
