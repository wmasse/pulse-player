// Pulse Player: the window, the three modes, and the link to Spotify through Windows.
const { app, BrowserWindow, desktopCapturer, dialog, globalShortcut, ipcMain, screen, session } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const arg = name => { const a = process.argv.find(x => x.startsWith(`--${name}=`)); return a ? a.split('=').slice(1).join('=') : null; };
const flag = name => process.argv.includes(`--${name}`);
const shot = arg('shot');           // self-test: save a picture of the window, then quit
let win, helper, mode = 'standard', standardBounds = null, lastMedia = null, baseVol = null, quitting = false;
if (shot) app.setPath('userData', path.join(app.getPath('temp'), 'pulse-player-test'));   // self-tests keep their own settings

// The list of the user's own music files that the DJ decks can load. Only files on this list can be read by the page.
const AUDIO = /\.(mp3|wav|flac|m4a|aac|ogg|opus)$/i;
const libFile = () => path.join(app.getPath('userData'), 'library.json');
let lib = null;
function scan(dir, out, depth = 0) {
  if (depth > 4 || out.length >= 3000) return; let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of ents) { const p = path.join(dir, e.name); if (e.isDirectory()) scan(p, out, depth + 1); else if (AUDIO.test(e.name)) out.push(p); }
}
const saveLib = () => { try { fs.mkdirSync(path.dirname(libFile()), { recursive: true }); fs.writeFileSync(libFile(), JSON.stringify(lib)); } catch { /* the list just won't be remembered */ } };
function loadLib() {
  if (lib) return lib;
  try { lib = JSON.parse(fs.readFileSync(libFile(), 'utf8')); if (!Array.isArray(lib)) throw 0; }
  catch { lib = []; scan(app.getPath('music'), lib); saveLib(); }     // first run: start with the Windows Music folder
  return lib;
}
function addLib(paths) { loadLib(); for (const p of paths) if (AUDIO.test(p) && !lib.includes(p) && fs.existsSync(p)) lib.push(p); saveLib(); return lib; }

function setMode(next) {
  if (!win || !['standard', 'immersion', 'gaming'].includes(next)) return;
  if (mode === 'standard' && !win.isFullScreen()) standardBounds = win.getBounds();
  mode = next;
  const area = screen.getPrimaryDisplay().workArea;
  if (next === 'immersion') {
    win.setAlwaysOnTop(false); win.setOpacity(1); win.setResizable(true); win.setFullScreen(true);
  } else {
    const apply = () => {
      if (mode !== next) return;
      if (next === 'gaming') {
        win.setMinimumSize(240, 135); win.setAspectRatio(16 / 9);
        win.setBounds({ width: 416, height: 234, x: area.x + area.width - 416 - 16, y: area.y + area.height - 234 - 16 });
        win.setAlwaysOnTop(true, 'screen-saver'); win.setOpacity(.94);
      } else {
        win.setAspectRatio(0); win.setAlwaysOnTop(false); win.setOpacity(1); win.setMinimumSize(640, 360);
        win.setBounds(standardBounds || { width: 1280, height: 720, x: area.x + Math.round((area.width - 1280) / 2), y: area.y + Math.round((area.height - 720) / 2) });
      }
    };
    if (win.isFullScreen()) { win.once('leave-full-screen', apply); win.setFullScreen(false); } else apply();
  }
  win.webContents.send('mode', next);
}

function startHelper() {
  helper = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'media.ps1')], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
  let buf = '';
  helper.stdout.setEncoding('utf8');
  helper.stdout.on('data', d => {
    buf += d; let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line) continue;
      try { const m = JSON.parse(line); if (m.ready) { helperReady = true; for (const c of pending.splice(0)) helper.stdin.write(c + '\n'); continue; } m.at = Date.now(); lastMedia = { ...lastMedia, ...m }; if (win) win.webContents.send('media', m); } catch { /* ignore a broken line */ }
    }
  });
  helper.on('exit', () => { helper = null; helperReady = false; });
}
let helperReady = false; const pending = [];
let routed = false;     // true while Spotify's sound is sent into the virtual cable
const control = cmd => {
  if (!helper || !/^(toggle|next|prev|vol [01](\.\d{1,4})?|seek \d{1,6}(\.\d{1,3})?|route (cable|default))$/.test(String(cmd))) return;
  if (cmd === 'route cable') routed = true; else if (cmd === 'route default') routed = false;
  if (helperReady) helper.stdin.write(cmd + '\n'); else pending.push(cmd);     // commands sent while the link is still starting would be lost
};

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 720, minWidth: 640, minHeight: 360, frame: false, backgroundColor: '#000000', 
    title: 'Pulse Player', icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, backgroundThrottling: false }
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'), { query: { demo: flag('demo') ? '1' : '', design: arg('design') || '', shot: shot ? '1' : '', nocable: flag('nocable') ? '1' : '' } });
  win.webContents.on('did-finish-load', () => {
    if (lastMedia) win.webContents.send('media', lastMedia);
    const m = arg('mode'); if (m) setMode(m);
  });
  win.on('closed', () => { win = null; });
  if (shot) win.webContents.on('console-message', (_e, _l, text) => console.log('PAGE:', text));
  if (shot) setTimeout(async () => {
    if (!app.isPackaged && process.env.PP_TEST_JS) { try { console.log('TEST:', JSON.stringify(await win.webContents.executeJavaScript(process.env.PP_TEST_JS))); } catch (e) { console.log('TEST ERR', e.message); } }
    try { console.log('STATE:', JSON.stringify(await win.webContents.executeJavaScript(`(async()=>{let tone=null;if(${flag('tonecheck')}&&an){const ac=new AudioContext(),o=ac.createOscillator(),g=ac.createGain();g.gain.value=.02;o.frequency.value=440;o.connect(g).connect(ac.destination);o.start();await new Promise(r=>setTimeout(r,500));an.getByteFrequencyData(fd);tone=Math.max(...fd);o.stop()}return {live,gl:!!G,mode,design,real:T.real,hasCover:!!T.coverPal,tone,size:[innerWidth,innerHeight]}})()`))); } catch (e) { console.log('STATE ERR', e.message); }
    try { const img = await win.webContents.capturePage(); fs.writeFileSync(shot, img.toPNG()); } catch (e) { console.error(e); }
    app.quit();
  }, Number(arg('wait') || 6000));
}

if (!shot && !app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    // Let the page listen to the sound the PC is playing. No screen picture is kept: the page drops the video part at once.
    session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
      desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
        .then(sources => callback({ video: sources[0], audio: 'loopback' }), () => callback(null));
    });
    ipcMain.on('mode', (_e, m) => setMode(m));
    ipcMain.on('control', (_e, c) => control(c));
    ipcMain.on('basevol', (_e, v) => { if (typeof v === 'number' && v >= 0 && v <= 1) baseVol = v; });
    ipcMain.handle('lib:list', () => loadLib());
    ipcMain.handle('lib:add', async (_e, kind) => {
      const r = await dialog.showOpenDialog(win, kind === 'folder' ? { title: 'Choose your music folder', properties: ['openDirectory'] }
        : { title: 'Choose songs', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Music', extensions: ['mp3', 'wav', 'flac', 'm4a', 'aac', 'ogg', 'opus'] }] });
      if (r.canceled) return loadLib();
      const found = []; for (const p of r.filePaths) { if (kind === 'folder') scan(p, found); else found.push(p); }
      return addLib(found);
    });
    ipcMain.handle('lib:read', (_e, p) => loadLib().includes(p) ? fs.promises.readFile(p) : null);
    if (!app.isPackaged && arg('addmusic')) { const found = []; scan(arg('addmusic'), found); addLib(found); }
    ipcMain.on('window', (_e, a) => { if (!win) return; if (a === 'min') win.minimize(); else if (a === 'close') win.close(); });
    startHelper();
    createWindow();
    if (!shot) {
      const keys = { 'Control+Alt+1': () => setMode('standard'), 'Control+Alt+2': () => setMode('immersion'), 'Control+Alt+3': () => setMode('gaming'), 'Control+Alt+V': () => win && win.webContents.send('key', 'design') };
      for (const [k, fn] of Object.entries(keys)) { try { globalShortcut.register(k, fn); } catch { /* the key is taken by another app */ } }
    }
  });
  app.on('window-all-closed', () => app.quit());
  // On the way out, put Spotify's volume back to where the volume fader was, in case the crossfader had faded it out.
  app.on('will-quit', e => {
    globalShortcut.unregisterAll(); if (!helper || quitting) return;
    quitting = true; e.preventDefault(); const h = helper, done = () => { try { h.kill(); } catch { } app.exit(0); };
    // Spotify goes back to the normal output first, so it is never left silent after the app closes.
    try { if (routed) h.stdin.write('route default\n'); if (baseVol != null) h.stdin.write(`vol ${baseVol.toFixed(3)}\n`); h.stdin.end(); } catch { }
    setTimeout(done, routed ? 1500 : baseVol != null ? 700 : 50);
  });
}
