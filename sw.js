/* 食品化学复习站 · 主屏幕 App 离线缓存
   每个文件按内容的指纹存一份：更新时只下载内容变了的文件（通常只有 app.js 和 index.html），
   没变的题库数据直接沿用，手机网络慢也能很快更新完。
   下载时跳过浏览器自己的网页缓存（cache: 'reload'），保证拿到的是服务器上的最新文件；每个文件失败会重试 3 次。 */
const VERSION = 'fc-dc35d744a9';
const HASHES = {"index.html": "4beb2cce00", "app.js": "14cd463f9c", "diagrams.js": "624bf886e5", "data/bank.js": "ef86eb3816", "data/meta.js": "50f176116e", "manifest.webmanifest": "3302339b3d", "icons/apple-touch-icon.png": "c428b3776e", "icons/icon-192.png": "d764a3465f", "icons/icon-512.png": "539f526fc7"};
const STORE = 'fc-files';
const SCOPE = new URL(self.registration.scope);
const keyOf = f => new URL(f + '?h=' + HASHES[f], SCOPE).href;

async function grab(f) {
  let last;
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(new Request(new URL(f, SCOPE).href, { cache: 'reload' })); if (r.ok) return r; last = new Error(f + ' ' + r.status); }
    catch (e) { last = e; }
    await new Promise(s => setTimeout(s, 800 * (i + 1)));
  }
  throw last;
}

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(STORE);
    await Promise.all(Object.keys(HASHES).map(async f => { const k = keyOf(f); if (await c.match(k)) return; await c.put(k, await grab(f)); }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    /* 两个复习站在同一个网域下（hzy040122.github.io），缓存是共用的：只清理自己的，不动营养与安全复习站的 */
    for (const k of await caches.keys()) if (k !== STORE && /^fc-/.test(k)) await caches.delete(k);   /* 旧版本的整包缓存 */
    const c = await caches.open(STORE), keep = new Set(Object.keys(HASHES).map(keyOf));
    for (const r of await c.keys()) if (r.url.startsWith(SCOPE.href) && !keep.has(r.url)) await c.delete(r);   /* 内容已经换掉的旧文件 */
    await self.clients.claim();
  })());
});

self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin !== SCOPE.origin || !u.pathname.startsWith(SCOPE.pathname)) return;
  let f = decodeURIComponent(u.pathname.slice(SCOPE.pathname.length));
  /* 只有打开网站首页才给缓存里的网页；android/ 安装包、latest.json 等具体文件必须走网络，
     否则装过离线缓存的浏览器直接打开下载地址时，看到的会是网页而不是安装包 */
  if (f === '' || (req.mode === 'navigate' && !f.startsWith('android/') && !/\.[a-z0-9]+$/i.test(f))) f = 'index.html';
  if (!HASHES[f]) return;   /* version.json、splash 等不在清单里的文件直接走网络 */
  /* 缓存里没有（比如被清掉了）就从网络取，顺手补回缓存，下次离线也能用 */
  e.respondWith(caches.open(STORE).then(c => c.match(keyOf(f)).then(hit => hit || fetch(req).then(r => {
    if (r.ok && r.status === 200) c.put(keyOf(f), r.clone()).catch(() => {});
    return r;
  }))).catch(() => fetch(req)));
});
