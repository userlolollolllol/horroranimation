// ============================================================
// Horror Animation Studio - preload bridge
// Exposes safe app functions to the renderer as window.studio.
// ============================================================

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("studio", {
  openProject: () => ipcRenderer.invoke("project:open"),

  saveProject: (path, text, defaultName) =>
    ipcRenderer.invoke("project:save", {
      path,
      text,
      defaultName
    }),

  pickAudio: () => ipcRenderer.invoke("audio:pick"),

  pickSavePath: (defaultName) =>
    ipcRenderer.invoke("export:pick-save-path", {
      defaultName
    }),

  exportStart: (options) =>
    ipcRenderer.invoke("export:start", options),

  exportFrame: (rgbaBytes) =>
    ipcRenderer.invoke("export:frame", rgbaBytes),

  exportFinish: () => ipcRenderer.invoke("export:finish"),

  exportCancel: () => ipcRenderer.invoke("export:cancel"),

  showInFolder: (path) =>
    ipcRenderer.invoke("shell:show-in-folder", {
      path
    }),

  setDirty: (dirty) =>
    ipcRenderer.send("project:dirty", !!dirty),

  onOpenFile: (callback) => {
    const handler = (_event, file) => callback(file);

    ipcRenderer.on("project:open-file", handler);

    return () => {
      ipcRenderer.removeListener("project:open-file", handler);
    };
  }
});
