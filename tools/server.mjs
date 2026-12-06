// 本地静态服务器：把 site 目录挂在 /petit_planet_cheatsheet/ 下，模拟 GitHub Pages 的子路径。
// 用法：node tools/server.mjs        （端口默认 4173，可用环境变量 PORT 改）
// 正式数据 data/<名字>.json 还不存在时，用 data/examples/<名字>.json 代替（只在本服务器里，页面代码不知道）。

import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const PREFIX = '/petit_planet_cheatsheet/';
const PORT = Number(process.env.PORT || 4173);
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.md': 'text/plain; charset=utf-8',
};

async function isFile(p) {
  try { return (await stat(p)).isFile(); } catch { return false; }
}

async function resolveFile(rel) {
  const file = path.join(ROOT, rel);
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) return null;
  if (await isFile(file)) return file;
  const m = /^data\/([^/]+\.json)$/.exec(rel);
  if (m) {
    const example = path.join(ROOT, 'data', 'examples', m[1]);
    if (await isFile(example)) return example;
  }
  return null;
}

const server = http.createServer(async (req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  if (pathname === '/' || pathname === PREFIX.slice(0, -1)) {
    res.writeHead(302, { Location: PREFIX }).end();
    return;
  }
  if (!pathname.startsWith(PREFIX)) {
    res.writeHead(404).end();
    return;
  }
  let rel = pathname.slice(PREFIX.length);
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  const file = await resolveFile(rel);
  if (!file) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('404');
    return;
  }
  const body = await readFile(file);
  res.writeHead(200, {
    'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream',
    'Cache-Control': 'no-store',
  });
  res.end(body);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`本地预览：http://127.0.0.1:${PORT}${PREFIX}`);
});
