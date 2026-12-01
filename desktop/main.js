const { app, BrowserWindow, Tray, Menu, ipcMain, screen, shell, nativeImage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { resolveConnection } = require('./connection');

const SIZE = 76;
let connection = { port: Number(process.env.CHRONOTE_PORT || 51235), vaultId: process.env.CHRONOTE_VAULT_ID || '', vaultName: process.env.CHRONOTE_VAULT_NAME || '' };
let ball;
let tray;
let moving = null;
let saveTimer;
let busy = false;
let quitting = false;

if (!app.requestSingleInstanceLock(connection)) app.quit();
else {
 app.on('second-instance', (_event, _argv, _workingDirectory, incoming) => {
  const next = resolveConnection(connection, incoming);
  if (next) {
   connection = next;
   status('ready', connection.vaultName ? `Chronote：已连接仓库 ${connection.vaultName}` : 'Chronote 悬浮球');
  } else {
   status('error', `悬浮球已绑定仓库 ${connection.vaultName || '未知'}；请先退出悬浮球再切换仓库。`);
  }
  if (tray) tray.setContextMenu(makeMenu());
  if (ball) { ball.show(); ball.focus(); }
 });
 app.whenReady().then(createBall);
}

function settingsPath() { return path.join(app.getPath('userData'), 'ball-position.json'); }
function initialPosition() {
 let saved;
 try { saved = JSON.parse(fs.readFileSync(settingsPath(), 'utf8')); } catch (_) {}
 const displays = screen.getAllDisplays();
 if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
  const intersects = displays.some(({ workArea: w }) => saved.x + SIZE > w.x && saved.x < w.x + w.width && saved.y + SIZE > w.y && saved.y < w.y + w.height);
  if (intersects) return { x: Math.round(saved.x), y: Math.round(saved.y) };
 }
 const w = screen.getPrimaryDisplay().workArea;
 return { x: w.x + w.width - SIZE - 20, y: w.y + Math.round(w.height * 0.35) };
}
function savePosition() {
 if (!ball || ball.isDestroyed()) return;
 const [x, y] = ball.getPosition();
 try { fs.writeFileSync(settingsPath(), JSON.stringify({ x, y })); } catch (_) {}
}
function status(value, message) {
 if (!ball || ball.isDestroyed()) return;
 ball.webContents.send('status', value, message || '');
 if (tray && message) tray.setToolTip(message.slice(0, 120));
}
function makeMenu() {
 return Menu.buildFromTemplate([
  { label: connection.vaultName ? `当前仓库：${connection.vaultName}` : '仓库尚未确定', enabled: false },
  { label: '打开 / 隐藏记录窗口', click: () => toggle('tray') },
  { label: '显示悬浮球', click: () => { ball.show(); ball.focus(); } },
  { type: 'separator' },
  { label: '退出 Chronote 悬浮球', click: () => { quitting = true; app.quit(); } }
 ]);
}
function createBall() {
 const position = initialPosition();
 ball = new BrowserWindow({ ...position, width: SIZE, height: SIZE, show: false, frame: false,
  transparent: true, resizable: false, maximizable: false, minimizable: false,
  skipTaskbar: true, alwaysOnTop: true, hasShadow: false,
  webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
 ball.setAlwaysOnTop(true, 'floating');
 ball.loadFile(path.join(__dirname, 'ball.html'));
 ball.once('ready-to-show', () => ball.showInactive());
 ball.on('move', () => { clearTimeout(saveTimer); saveTimer = setTimeout(savePosition, 300); });
 ball.on('close', (event) => { if (!quitting) { event.preventDefault(); ball.hide(); } });
 tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'assets', 'icon.png')).resize({width: 24, height: 24}));
 tray.setToolTip(connection.vaultName ? `Chronote：已连接仓库 ${connection.vaultName}` : 'Chronote 悬浮球');
 tray.setContextMenu(makeMenu());
 tray.on('double-click', () => toggle('tray'));
}
function requestToggle(source, action) {
 return new Promise((resolve, reject) => {
  const anchor = source === 'tray' && !ball.isVisible() ? null : ball.getBounds();
  const workArea = anchor ? screen.getDisplayMatching(anchor).workArea : undefined;
  const body = JSON.stringify({ version: 1, source, anchor, workArea, action });
  const headers = connection.vaultId ? { 'X-Chronote-Vault': connection.vaultId } : {};
  Object.assign(headers, {
   'Content-Type': 'application/json',
   'Content-Length': Buffer.byteLength(body),
  });
  const req = http.request({ hostname: '127.0.0.1', port: connection.port, path: '/toggle', method: 'POST', timeout: 1800, headers }, res => {
   res.resume();
   if (res.statusCode === 200) resolve();
   else {
    const error = new Error(res.statusCode === 409 ? '目标仓库不匹配，请退出悬浮球后重新打开。' : `Chronote 服务返回 HTTP ${res.statusCode}`);
    error.httpStatus = res.statusCode;
    reject(error);
   }
  });
  req.on('timeout', () => req.destroy(new Error('请求超时')));
  req.on('error', reject);
  req.end(body);
 });
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function toggle(source = 'ball') {
 if (busy) return;
 busy = true;
 try {
  status('busy', '正在打开记录窗口…');
  try { await requestToggle(source); }
  catch (error) {
   if (error.httpStatus) throw error;
   status('busy', '正在启动 Obsidian…');
   await shell.openExternal('obsidian://');
   let connected = false;
   for (let i = 0; i < 40; i++) {
    await wait(500);
    try { await requestToggle(source); connected = true; break; } catch (error) { if (error.httpStatus) throw error; }
   }
   if (!connected) throw new Error('请确认 Obsidian 已运行，并在当前仓库启用 Chronote 插件');
  }
  status('ready', connection.vaultName ? `Chronote（${connection.vaultName}）：点击记录，拖动移动，右键菜单` : 'Chronote：点击记录，拖动移动，右键菜单');
 } catch (error) {
  status('error', error.message);
 }
 finally { busy = false; }
}
ipcMain.on('move-start', (_event, point) => {
 if (!ball || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
 const [x, y] = ball.getPosition();
 moving = { x, y, cursorX: point.x, cursorY: point.y };
});
ipcMain.on('move-update', (_event, point) => {
 if (!moving || !ball || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
 ball.setPosition(Math.round(moving.x + point.x - moving.cursorX), Math.round(moving.y + point.y - moving.cursorY));
});
ipcMain.on('move-end', (_event, dragged) => {
 moving = null;
 if (!dragged) return;
 savePosition();
 void requestToggle('ball', 'anchor').catch(() => {});
});
ipcMain.on('toggle', () => toggle('ball'));
ipcMain.on('menu', () => { if (ball) makeMenu().popup({ window: ball }); });
app.on('before-quit', () => { quitting = true; clearTimeout(saveTimer); savePosition(); });
app.on('window-all-closed', () => { if (quitting) app.quit(); });
