// ============================================================
// Horror Animation Studio - Electron main process
// Window, file dialogs, FFmpeg MP4 export, file association.
// ============================================================

const { app, BrowserWindow, dialog, ipcMain, shell } = require("electron");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawn } = require("child_process");

// ---------- FFmpeg location (unpacked from the asar archive) ----------

function ffmpegPath() {
  let p = require("ffmpeg-static");
  if (!p) throw new Error("FFmpeg binary not found");
  if (p.includes("app.asar")) p = p.replace("app.asar", "app.asar.unpacked");
  return p;
}

// ---------- single instance + file passed on the command line ----------

let mainWindow = null;
let isDirty = false;
let pendingFile = null;

function fileFromArgs(argv) {
  return argv.slice(1).find((a) => /\.dreadrules$/i.test(a) && fs.existsSync(a)) || null;
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", (_e, argv) => {
    const file = fileFromArgs(argv);
    if (file) sendOpenFile(file);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function sendOpenFile(filePath) {
  try {
    const text = fs.readFileSync(filePath, "utf8");
    if (mainWindow && mainWindow.webContents && !mainWindow.webContents.isLoading()) {
      mainWindow.webContents.send("project:open-file", { path: filePath, text });
    } else {
      pendingFile = filePath;
    }
  } catch (err) {
    dialog.showErrorBox("Could not open file", String(err.message || err));
  }
}

// ---------- window ----------

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1500,
    height: 920,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: "#0b0b0d",
    title: "Horror Animation Studio",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false
    }
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile(path.join(__dirname, "..", "dist", "index.html"));

  mainWindow.webContents.on("did-finish-load", () => {
    if (pendingFile) {
      const f = pendingFile;
      pendingFile = null;
      sendOpenFile(f);
    }
  });

  mainWindow.on("close", (e) => {
    if (!isDirty) return;
    const choice = dialog.showMessageBoxSync(mainWindow, {
      type: "warning",
      buttons: ["Discard changes", "Cancel"],
      defaultId: 1,
      cancelId: 1,
      title: "Unsaved changes",
      message: "You have unsaved changes. Close anyway?"
    });
    if (choice === 1) e.preventDefault();
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  pendingFile = fileFromArgs(process.argv);
  createWindow();
});

app.on("window-all-closed", () => {
  cancelExport();
  app.quit();
});

// ---------- project open / save ----------

ipcMain.on("project:dirty", (_e, dirty) => {
  isDirty = !!dirty;
});

ipcMain.handle("project:open", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Open project",
    filters: [
      { name: "DreadRules Project", extensions: ["dreadrules"] },
      { name: "All files", extensions: ["*"] }
    ],
    properties: ["openFile"]
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const p = result.filePaths[0];
  return { path: p, text: fs.readFileSync(p, "utf8") };
});

ipcMain.handle("project:save", async (_e, { path: existing, text, defaultName }) => {
  try {
    let target = existing;
    if (!target) {
      const result = await dialog.showSaveDialog(mainWindow, {
        title: "Save project",
        defaultPath: path.join(app.getPath("documents"), defaultName || "project.dreadrules"),
        filters: [{ name: "DreadRules Project", extensions: ["dreadrules"] }]
      });
      if (result.canceled || !result.filePath) return { ok: false };
      target = result.filePath;
    }
    fs.writeFileSync(target, text, "utf8");
    return { ok: true, path: target };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

// ---------- audio picking (duration read from ffmpeg output) ----------

function probeDuration(filePath) {
  return new Promise((resolve) => {
    let out = "";
    const proc = spawn(ffmpegPath(), ["-hide_banner", "-i", filePath], { windowsHide: true });
    proc.stderr.on("data", (d) => (out += d.toString()));
    proc.on("close", () => {
      const m = out.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
      if (!m) return resolve(0);
      resolve(parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseFloat(m[3]));
    });
    proc.on("error", () => resolve(0));
  });
}

ipcMain.handle("audio:pick", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Choose audio file",
    filters: [
      { name: "Audio", extensions: ["mp3", "wav", "ogg", "m4a", "aac", "flac"] },
      { name: "All files", extensions: ["*"] }
    ],
    properties: ["openFile"]
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const p = result.filePaths[0];
  return { path: p, fileName: path.basename(p), duration: await probeDuration(p) };
});

// ---------- export ----------

const QUALITY = {
  draft: ["-preset", "ultrafast", "-crf", "28"],
  standard: ["-preset", "medium", "-crf", "20"],
  high: ["-preset", "slow", "-crf", "17"]
};

let job = null; // { proc, tempVideo, outputPath, audioClips, framesWritten, totalFrames, fps, stderr, failed }

function cancelExport() {
  if (!job) return;
  try {
    if (job.proc && !job.proc.killed) {
      job.proc.stdin.destroy();
      job.proc.kill("SIGKILL");
    }
  } catch (e) {
    /* ignore */
  }
  cleanupTemp(job.tempVideo);
  job = null;
}

function cleanupTemp(p) {
  try {
    if (p && fs.existsSync(p)) fs.unlinkSync(p);
  } catch (e) {
    /* ignore */
  }
}

ipcMain.handle("export:pick-save-path", async (_e, { defaultName }) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: "Export MP4",
    defaultPath: path.join(app.getPath("videos"), defaultName || "horror-animation.mp4"),
    filters: [{ name: "MP4 video", extensions: ["mp4"] }]
  });
  if (result.canceled || !result.filePath) return null;
  return result.filePath;
});

ipcMain.handle("export:start", async (_e, opts) => {
  cancelExport();
  try {
    const { outputPath, width, height, fps, quality, totalFrames, audioClips } = opts;
    const hasAudio = Array.isArray(audioClips) && audioClips.length > 0;
    const tempVideo = hasAudio
      ? path.join(os.tmpdir(), `has-video-${Date.now()}.mp4`)
      : outputPath;

    const args = [
      "-hide_banner", "-loglevel", "error", "-y",
      "-f", "rawvideo", "-pix_fmt", "rgba",
      "-s", `${width}x${height}`, "-r", String(fps),
      "-i", "pipe:0",
      "-an",
      "-c:v", "libx264", ...(QUALITY[quality] || QUALITY.standard),
      "-pix_fmt", "yuv420p",
      "-movflags", "+faststart",
      tempVideo
    ];

    const proc = spawn(ffmpegPath(), args, { windowsHide: true, stdio: ["pipe", "ignore", "pipe"] });
    job = { proc, tempVideo, outputPath, audioClips: hasAudio ? audioClips : [], framesWritten: 0, totalFrames, fps, stderr: "", failed: null };

    proc.stderr.on("data", (d) => {
      job && (job.stderr += d.toString());
    });
    proc.on("error", (err) => {
      if (job) job.failed = err.message;
    });
    proc.stdin.on("error", (err) => {
      if (job && !job.failed) job.failed = err.message;
    });

    return { ok: true };
  } catch (err) {
    job = null;
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle("export:frame", async (_e, bytes) => {
  if (!job) return { ok: false, error: "No export in progress" };
  if (job.failed) return { ok: false, error: job.failed + (job.stderr ? "\n" + job.stderr : "") };

  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const stdin = job.proc.stdin;

  const ok = stdin.write(buf);
  if (!ok) {
    await new Promise((resolve) => stdin.once("drain", resolve));
  }
  job.framesWritten += 1;
  return { ok: true };
});

function waitForExit(proc) {
  return new Promise((resolve) => proc.on("close", (code) => resolve(code)));
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    let err = "";
    const proc = spawn(ffmpegPath(), args, { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
    proc.stderr.on("data", (d) => (err += d.toString()));
    proc.on("error", reject);
    proc.on("close", (code) => (code === 0 ? resolve() : reject(new Error(err || `FFmpeg exited with code ${code}`))));
  });
}

// Mix all audio clips onto the finished video.
async function muxAudio(tempVideo, outputPath, clips, videoDuration) {
  const args = ["-hide_banner", "-loglevel", "error", "-y", "-i", tempVideo];
  const filters = [];
  const labels = [];

  clips.forEach((clip, i) => {
    args.push("-i", clip.path);
    const delayMs = Math.max(0, Math.round(clip.start * 1000));
    const vol = clip.volume == null ? 1 : clip.volume;
    filters.push(
      `[${i + 1}:a]atrim=start=${clip.offset || 0}:duration=${clip.duration},asetpts=PTS-STARTPTS,` +
        `volume=${vol},adelay=${delayMs}|${delayMs},aformat=sample_rates=48000:channel_layouts=stereo[a${i}]`
    );
    labels.push(`[a${i}]`);
  });

  filters.push(
    `${labels.join("")}amix=inputs=${clips.length}:duration=longest:normalize=0,` +
      `atrim=0:${videoDuration},apad=whole_dur=${videoDuration}[mix]`
  );

  args.push(
    "-filter_complex", filters.join(";"),
    "-map", "0:v:0", "-map", "[mix]",
    "-c:v", "copy",
    "-c:a", "aac", "-b:a", "192k",
    "-shortest",
    "-movflags", "+faststart",
    outputPath
  );

  await runFfmpeg(args);
}

ipcMain.handle("export:finish", async () => {
  if (!job) return { ok: false, error: "No export in progress" };
  const current = job;
  job = null;

  try {
    current.proc.stdin.end();
    const code = await waitForExit(current.proc);
    if (code !== 0 || current.failed) {
      throw new Error(current.failed || current.stderr || `FFmpeg exited with code ${code}`);
    }

    if (current.audioClips.length > 0) {
      const duration = current.framesWritten / current.fps;
      try {
        await muxAudio(current.tempVideo, current.outputPath, current.audioClips, duration);
      } catch (err) {
        // Audio failed: still deliver the silent video rather than nothing.
        fs.copyFileSync(current.tempVideo, current.outputPath);
        cleanupTemp(current.tempVideo);
        return { ok: true, warning: "Audio could not be mixed, exported without sound: " + err.message };
      }
      cleanupTemp(current.tempVideo);
    }

    return { ok: true, path: current.outputPath };
  } catch (err) {
    cleanupTemp(current.tempVideo);
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle("export:cancel", async () => {
  cancelExport();
  return { ok: true };
});

// ---------- misc ----------

ipcMain.handle("shell:show-in-folder", async (_e, { path: p }) => {
  if (p && fs.existsSync(p)) shell.showItemInFolder(p);
  return { ok: true };
});
