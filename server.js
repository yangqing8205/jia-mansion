/**
 * 生产环境静态服务器（供部署平台使用）。
 *
 * 为什么不用 `vite preview`：
 *  - `vite preview --port ${PORT:-4173}` 这种写法只在 bash 下成立，
 *    Windows 的 npm 走 cmd，变量不展开 → vite 把 `${PORT:-4173}` 当成端口号，
 *    报 `listen EACCES: permission denied`（这个坑实际踩过一次）。
 *  - 部署平台要求"监听 PORT 环境变量、绑定 0.0.0.0"，那就自己读 process.env，
 *    不依赖任何 shell 的变量展开语法。
 *
 * 只做两件事：静态文件 + SPA 回退（未知路径一律交给 index.html）。
 * 本地开发仍然用 `npm run dev`（Vite 有 HMR），这里只服务 dist/。
 */
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';

// 站点根目录的两种可能布局：
//   1) 项目根 → 静态文件在 dist/ 里（npm run build 之后的常规布局）
//   2) 部署目录本身就是站点根（直接把 dist/ 的内容拷出来发布，没有 dist 这一层）
// 两种都支持，免得每次发布都得重新改代码。
const CANDIDATES = [resolve('dist'), resolve('.')];
const ROOT = CANDIDATES.find((d) => existsSync(join(d, 'index.html'))) ?? CANDIDATES[0];

const PORT = Number(process.env.PORT ?? 4173);
const HOST = '0.0.0.0';

if (!existsSync(ROOT)) {
  console.error(`找不到 ${ROOT} —— 先跑 \`npm run build\`。`);
  process.exit(1);
}
if (!existsSync(join(ROOT, 'index.html'))) {
  console.error(`${ROOT} 里没有 index.html —— 站点不完整。`);
  process.exit(1);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2',
};

const server = createServer((req, res) => {
  // 去掉查询串并阻断 `..` 路径穿越
  const raw = decodeURIComponent((req.url ?? '/').split('?')[0]);
  const rel = normalize(raw).replace(/^([/\\])+/, '');
  let file = join(ROOT, rel || 'index.html');

  // 越界或不是文件 → 交给 index.html（React 路由 / 单页应用回退）
  if (!file.startsWith(ROOT) || !existsSync(file) || statSync(file).isDirectory()) {
    file = join(ROOT, 'index.html');
  }

  if (!existsSync(file)) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('404 Not Found');
    return;
  }

  res.writeHead(200, {
    'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream',
    // 素材文件很大且带 hash 的很少，这里统一短缓存，index.html 不缓存
    'cache-control': file.endsWith('.html') ? 'no-cache' : 'public, max-age=3600',
  });
  createReadStream(file).pipe(res);
});

server.listen(PORT, HOST, () => {
  console.log(`《我在贾府那些年》已启动：http://${HOST}:${PORT}/`);
});
