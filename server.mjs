/**
 * Jiangpin练习站 —— 站点服务
 * ------------------------------------------------------------
 * 一个进程做两件事：
 *   1. 托管静态页面（index.html / assets）
 *   2. 挂载判题接口 /api/judge（复用 judge-service/core.mjs）
 *
 * 本地：node server.mjs  →  http://127.0.0.1:8788
 * 线上：平台注入 PORT，服务监听 0.0.0.0
 */
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJudgeCore } from './judge-service/core.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 8788;
const HOST = process.env.HOST || '0.0.0.0';
const MAX_TESTS = Number(process.env.MAX_TESTS) || 10;
const RATE_LIMIT = Number(process.env.RATE_LIMIT) || 40;

const core = await createJudgeCore();
const info = core.info();

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
};

function json(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(body);
}

function readBody(req, limit = 512 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new Error('请求体过大')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function serveStatic(req, res, pathname) {
  const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '');
  const full = path.join(ROOT, rel);
  if (!full.startsWith(ROOT)) { res.writeHead(403); res.end('Forbidden'); return; }

  try {
    const stat = await fsp.stat(full);
    if (stat.isDirectory()) {
      const html = await fsp.readFile(path.join(full, 'index.html'));
      res.writeHead(200, { 'Content-Type': mime['.html'], 'Content-Length': html.length });
      res.end(html);
      return;
    }
    const ext = path.extname(full).toLowerCase();
    res.writeHead(200, {
      'Content-Type': mime[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=60',
    });
    fs.createReadStream(full).pipe(res);
  } catch {
    // 未知路径交给前端路由处理（hash 路由其实用不到，兜个底）
    try {
      const html = await fsp.readFile(path.join(ROOT, 'index.html'));
      res.writeHead(200, { 'Content-Type': mime['.html'], 'Content-Length': html.length });
      res.end(html);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
    }
  }
}

/* ---------- 限流 ---------- */
const buckets = new Map();
function rateLimited(ip) {
  const t = Date.now();
  const b = buckets.get(ip) || { count: 0, reset: t + 60000 };
  if (t > b.reset) { b.count = 0; b.reset = t + 60000; }
  b.count += 1;
  if (buckets.size > 4000) buckets.clear();
  buckets.set(ip, b);
  return b.count > RATE_LIMIT;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end();
    return;
  }

  if (url.pathname === '/api/health') {
    return json(res, 200, {
      ok: true,
      service: 'jiangpin-site',
      judge: info,
      maxTests: MAX_TESTS,
    });
  }

  if (url.pathname === '/api/judge' && req.method === 'POST') {
    const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || 'unknown';
    if (rateLimited(ip)) return json(res, 429, { error: '提交过于频繁，请稍后再试' });

    try {
      const payload = JSON.parse((await readBody(req)) || '{}');
      const code = String(payload.code || '');
      let tests = Array.isArray(payload.tests) ? payload.tests : [];
      const timeLimit = Math.min(Math.max(Number(payload.timeLimit) || 1000, 100), 10000);
      /* mode=run 是网页 IDE 的「运行」：只跑一遍拿真实输出，不比对期望答案 */
      const mode = payload.mode === 'run' ? 'run' : 'judge';

      if (!code.trim()) return json(res, 400, { error: '代码不能为空' });
      if (!tests.length && mode !== 'run') return json(res, 400, { error: '没有测试点' });
      if (!tests.length && mode === 'run') tests = [{ input: '', output: '' }];
      if (code.length > 120_000) return json(res, 413, { error: '代码过长' });

      const truncated = tests.length > MAX_TESTS;
      if (truncated) tests = tests.slice(0, MAX_TESTS);

      const started = Date.now();
      const result = await core.judge({ code, tests, timeLimit, mode });
      if (truncated) result.note = `测试点过多，仅评测前 ${MAX_TESTS} 个`;
      console.log(`[judge${mode === 'run' ? ':run' : ''}] ${result.status} ${result.passed}/${result.total} · ${result.provider} · ${Date.now() - started}ms`);
      return json(res, 200, result);
    } catch (e) {
      return json(res, 500, { error: e.message || '评测失败' });
    }
  }

  if (req.method === 'GET' || req.method === 'HEAD') {
    return serveStatic(req, res, url.pathname);
  }

  res.writeHead(405);
  res.end('Method Not Allowed');
});

server.listen(PORT, HOST, () => {
  console.log('');
  console.log('  Jiangpin练习站 已启动');
  console.log(`  站点：http://127.0.0.1:${PORT}/`);
  console.log(`  判题：${info.provider} · ${info.compiler}`);
  console.log('');
});
