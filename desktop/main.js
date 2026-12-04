const { app, BrowserWindow, Tray, Menu, ipcMain, screen, shell, nativeImage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { resolveConnection } = require('./connection');
const { ballBounds, clampBallPosition, draggedBallPosition } = require('./position');

const SIZE = 76;
const SNAP_DISTANCE = 24;
const EDGE_INSET = 8;
const RECONNECT_DELAY = 5000;
const DEFAULT_CAPTURE_STATE = { phase: 'closed', duration: 300, breathing: true, snapToEdge: false };
const commandAgent = new http.Agent({ maxSockets: 1 });
let connection = { port: Number(process.env.CHRONOTE_PORT || 51235), vaultId: process.env.CHRONOTE_VAULT_ID || '', vaultName: process.env.CHRONOTE_VAULT_NAME || '' };
let ball;
let tray;
let moving = null;
let saveTimer;
let busy = false;
let quitting = false;
let captureState = DEFAULT_CAPTURE_STATE;
let stateRequest;
let reconnectTimer;
let connected = false;

if (!app.requestSingleInstanceLock(connection)) app.quit();
else {
 app.on('second-instance', (_event, _argv, _workingDirectory, incoming) => {
  const next = resolveConnection(connection, incoming);
  if (next) {
   connection = next;
   watchCaptureState();
  } else {
   status('error', `悬浮球已绑定仓库 ${connection.vaultName || '未知'}；请先退出悬浮球再切换仓库。`);
  }
  if (tray) tray.setContextMenu(makeMenu());
  ball?.showInactive();
 });
 app.whenReady().then(createBall);
}

function settingsPath() { return path.join(app.getPath('userData'), 'ball-position.json'); }
function initialPosition() {
 let saved;
 try { saved = JSON.parse(fs.readFileSync(settingsPath(), 'utf8')); } catch (_) {}
 const displays = screen.getAllDisplays();
 if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
  const display = displays.find(({ workArea: w }) => saved.x + SIZE > w.x && saved.x < w.x + w.width && saved.y + SIZE > w.y && saved.y < w.y + w.height);
  if (display) return clampBallPosition(saved, display.workArea, SIZE, EDGE_INSET);
 }
 const w = screen.getPrimaryDisplay().workArea;
 return { x: w.x + w.width - SIZE - 20, y: w.y + Math.round(w.height * 0.35) };
}
function savePosition() {
 if (!ball || ball.isDestroyed()) return;
 const [x, y] = ball.getPosition();
 try { fs.writeFileSync(settingsPath(), JSON.stringify({ x, y })); } catch (_) {}
}
function setBallPosition(position) {
 ball.setBounds(ballBounds(position, SIZE));
}
function cursorScreenPoint(fallback) {
 try {
  const point = screen.getCursorScreenPoint();
  if (Number.isFinite(point.x) && Number.isFinite(point.y)) return point;
 } catch (_) {}
 return fallback;
}
function status(value, message) {
 if (!ball || ball.isDestroyed()) return;
 ball.webContents.send('status', value, message || '');
 if (tray && message) tray.setToolTip(message.slice(0, 120));
}
function focusBallFromTray() {
 ball.setFocusable(true);
 ball.show();
 ball.focus();
 if (!ball.isFocused()) {
  ball.setFocusable(false);
  return;
 }
 ball.once('blur', () => {
  if (!ball.isDestroyed()) ball.setFocusable(false);
 });
}
function makeMenu() {
 return Menu.buildFromTemplate([
  { label: connection.vaultName ? `当前仓库：${connection.vaultName}` : '仓库尚未确定', enabled: false },
  { label: '打开 / 隐藏记录窗口', click: () => toggle('tray') },
  { label: '显示悬浮球', click: () => ball.showInactive() },
  ...(process.platform === 'linux' ? [] : [{ label: '聚焦悬浮球（键盘操作）', click: focusBallFromTray }]),
  { type: 'separator' },
  { label: '退出 Chronote 悬浮球', click: () => { quitting = true; app.quit(); } }
 ]);
}
function createBall() {
 const position = initialPosition();
 ball = new BrowserWindow({ ...position, width: SIZE, height: SIZE, show: false, frame: false, focusable: false,
  transparent: true, resizable: false, maximizable: false, minimizable: false,
  skipTaskbar: true, alwaysOnTop: true, hasShadow: false,
  webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
 ball.setAlwaysOnTop(true, 'floating');
 ball.loadFile(path.join(__dirname, 'ball.html'));
 ball.once('ready-to-show', () => {
  ball.showInactive();
  savePosition();
  watchCaptureState();
 });
 ball.on('move', () => { clearTimeout(saveTimer); saveTimer = setTimeout(savePosition, 300); });
 ball.on('close', (event) => { if (!quitting) { event.preventDefault(); ball.hide(); } });
 tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'assets', 'icon.png')).resize({width: 24, height: 24}));
 tray.setToolTip(connection.vaultName ? `Chronote：已连接仓库 ${connection.vaultName}` : 'Chronote 悬浮球');
 tray.setContextMenu(makeMenu());
 tray.on('double-click', () => toggle('tray'));
}
function localRequest(path, method, headers, onResponse) {
 const vault = connection.vaultId ? { 'X-Chronote-Vault': connection.vaultId } : {};
 return http.request({
  hostname: '127.0.0.1', port: connection.port, path, method,
  headers: { ...headers, ...vault }, timeout: 1800,
  // Keep anchor updates and clicks in order without queuing behind the state stream.
  agent: method === 'POST' ? commandAgent : undefined,
 }, onResponse);
}
function postCapture(path, source) {
 return new Promise((resolve, reject) => {
  const anchor = source === 'tray' && !ball.isVisible() ? null : ball.getBounds();
  const workArea = anchor ? screen.getDisplayMatching(anchor).workArea : undefined;
  const body = JSON.stringify({ version: 1, source, anchor, workArea });
  const headers = {
   'Content-Type': 'application/json',
   'Content-Length': Buffer.byteLength(body),
  };
  const req = localRequest(path, 'POST', headers, res => {
   res.resume();
   if (res.statusCode === 200) resolve();
   else {
    reject(new Error(res.statusCode === 409 ? '目标仓库不匹配，请退出悬浮球后重新打开。' : `Chronote 服务返回 HTTP ${res.statusCode}`));
   }
  });
  req.on('timeout', () => req.destroy(new Error('请求超时')));
  req.on('error', reject);
  req.end(body);
 });
}
function statusReady() {
 const name = connection.vaultName ? `Chronote（${connection.vaultName}）` : 'Chronote';
 status('ready', `${name}：点击记录，拖动移动，右键菜单`);
}
function setCaptureState(state) {
 captureState = state;
 if (ball && !ball.isDestroyed()) ball.webContents.send('capture-state', state);
}
function stopWatchingCaptureState() {
 clearTimeout(reconnectTimer);
 const request = stateRequest;
 stateRequest = null;
 connected = false;
 request?.destroy();
}
function watchCaptureState() {
 if (!ball || ball.isDestroyed() || quitting) return;
 stopWatchingCaptureState();
 const request = localRequest('/capture-state', 'GET', {}, response => {
  if (response.statusCode !== 200 || response.headers['content-type'] !== 'text/event-stream') {
   response.resume();
   return;
  }
  request.setTimeout(0);
  let buffer = '';
  response.setEncoding('utf8');
  response.on('data', chunk => {
   if (request !== stateRequest) return;
   buffer += chunk;
   for (let end = buffer.indexOf('\n\n'); end !== -1; end = buffer.indexOf('\n\n')) {
    const event = buffer.slice(0, end);
    buffer = buffer.slice(end + 2);
    if (!event.startsWith('data: ')) continue;
    let state;
    try { state = JSON.parse(event.slice(6)); } catch { continue; }
    if (!state || !['closed', 'opening', 'open', 'closing'].includes(state.phase) ||
        !Number.isFinite(state.duration) || state.duration < 0 || state.duration > 1000 ||
        typeof state.breathing !== 'boolean' || typeof state.snapToEdge !== 'boolean') continue;
    setCaptureState(state);
    if (!connected) {
     statusReady();
     if (ball.isVisible()) void postCapture('/anchor-update', 'ball').catch(() => {});
    }
    connected = true;
   }
   if (buffer.length > 4096) request.destroy();
  });
  response.on('error', () => request.destroy());
 });
 stateRequest = request;
 request.on('timeout', () => request.destroy());
 request.on('error', () => {});
 request.on('close', () => {
  if (request !== stateRequest || quitting) return;
  stateRequest = null;
  if (connected) {
   connected = false;
   setCaptureState({ ...captureState, phase: 'closed' });
   if (!busy) status('error', 'Chronote：与 Obsidian 的连接已断开。');
  }
  reconnectTimer = setTimeout(watchCaptureState, RECONNECT_DELAY);
 });
 request.end();
}

function snapPosition() {
 const bounds = ball.getBounds();
 const { workArea } = screen.getDisplayMatching(bounds);
 const left = workArea.x + EDGE_INSET;
 const right = workArea.x + workArea.width - bounds.width - EDGE_INSET;
 const top = workArea.y + EDGE_INSET;
 const bottom = workArea.y + workArea.height - bounds.height - EDGE_INSET;
 if (right < left || bottom < top) return;
 const edges = [
  { distance: Math.abs(bounds.x - left), x: left, y: bounds.y },
  { distance: Math.abs(bounds.x - right), x: right, y: bounds.y },
  { distance: Math.abs(bounds.y - top), x: bounds.x, y: top },
  { distance: Math.abs(bounds.y - bottom), x: bounds.x, y: bottom },
 ];
 const target = edges.reduce((nearest, edge) => edge.distance < nearest.distance ? edge : nearest);
 if (target.distance <= SNAP_DISTANCE) {
  setBallPosition({
   x: Math.max(left, Math.min(right, target.x)),
   y: Math.max(top, Math.min(bottom, target.y)),
  });
 }
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function toggle(source = 'ball') {
 if (busy) return;
 busy = true;
 try {
  if (!connected) status('connecting', '正在连接 Obsidian…');
  try { await postCapture('/toggle', source); }
  catch (error) {
   // Only retry a refused connection. A timeout might follow an accepted toggle.
   if (error.code !== 'ECONNREFUSED') throw error;
   status('connecting', '正在启动 Obsidian…');
   await shell.openExternal('obsidian://');
   let accepted = false;
   for (let i = 0; i < 40; i++) {
    await wait(500);
    try { await postCapture('/toggle', source); accepted = true; break; }
    catch (error) { if (error.code !== 'ECONNREFUSED') throw error; }
   }
   if (!accepted) throw new Error('请确认 Obsidian 已运行，并在当前仓库启用 Chronote 插件');
  }
  statusReady();
  if (!connected) watchCaptureState();
 } catch (error) {
  status('error', error.message);
 }
 finally { busy = false; }
}
ipcMain.on('move-start', (_event, point) => {
 if (!ball || ball.isDestroyed() || !Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return;
 const [x, y] = ball.getPosition();
 const cursor = cursorScreenPoint(point);
 moving = { x, y, cursorX: cursor.x, cursorY: cursor.y, lastCursor: cursor };
});
ipcMain.on('move-update', (_event, point) => {
 if (!moving || !ball || !Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return;
 const cursor = cursorScreenPoint(point);
 moving.lastCursor = cursor;
 setBallPosition(draggedBallPosition(moving, cursor));
});
ipcMain.on('move-end', (_event, { dragged, point } = {}) => {
 const activeMove = moving;
 moving = null;
 if (!dragged || !activeMove) return;
 const fallback = Number.isFinite(point?.x) && Number.isFinite(point?.y) ? point : activeMove.lastCursor;
 const cursor = cursorScreenPoint(fallback);
 if (Number.isFinite(cursor.x) && Number.isFinite(cursor.y)) {
  const workArea = screen.getDisplayNearestPoint(cursor).workArea;
  const [x, y] = ball.getPosition();
  const position = clampBallPosition({ x, y }, workArea, SIZE, EDGE_INSET);
  setBallPosition(position);
 }
 if (captureState.snapToEdge) snapPosition();
 savePosition();
 void postCapture('/anchor-update', 'ball').catch(() => {});
});
ipcMain.on('toggle', () => toggle('ball'));
ipcMain.on('menu', () => { if (ball) makeMenu().popup({ window: ball }); });
app.on('before-quit', () => {
 quitting = true;
 stopWatchingCaptureState();
 commandAgent.destroy();
 clearTimeout(saveTimer);
 savePosition();
});
app.on('window-all-closed', () => { if (quitting) app.quit(); });
