/**
 * Jiangpin练习站 —— 独立判题服务
 * ============================================================
 * 只做 HTTP 外壳：接收 C++ 源码 + 测试点，交给 core.mjs 判定。
 * 可以单独部署（Node），也可以被站点服务直接挂载在 /api/judge。
 *
 *   node server.mjs                 # 默认 8789
 *   PORT=9000 node server.mjs
 *   JUDGE_PROVIDER=native|judge0|wandbox node server.mjs
 */
import http from 'node:http';
import { createJudgeCore } from './core.mjs';

const PORT = Number(process.env.PORT) || 8789;
const HOST = process.env.HOST || '0.0.0.0';
const ALLOW_ORIGIN = process.env.ALLOW_ORIGIN || '*';
const MAX_TESTS = Number(process.env.MAX_TESTS) || 10;
const RATE_LIMIT = Number(process.env.RATE_LIMIT) || 40;

const core = await createJudgeCore();
const info = core.info();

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

function json(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Access-Control-Allow-Origin': ALLOW_ORIGIN,
    'Cache-Control': 'no-store',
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

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': ALLOW_ORIGIN,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
    });
    res.end();
    return;
  }

  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (url.pathname === '/api/health') {
    const deep = url.searchParams.get('deep') === '1';
    let deepResult = null;
    if (deep) {
      try {
        const r = await core.judge({
          code: '#include <cstdio>\nint main(){printf("%d",40+2);}',
          tests: [{ input: '', output: '42' }],
          timeLimit: 2000,
        });
        deepResult = { status: r.status, provider: r.provider, message: r.message || '' };
      } catch (e) {
        deepResult = { status: 'ERROR', message: String(e.message || e) };
      }
    }
    return json(res, 200, {
      ok: true,
      service: 'jiangpin-judge',
      provider: info.provider,
      compiler: info.compiler,
      spawnOverhead: info.spawnOverhead,
      maxTests: MAX_TESTS,
      deep: deepResult,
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

  if (req.method === 'GET' && url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<title>Jiangpin练习站 · 判题服务</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#f5f7fb;color:#1f2633;
margin:0;display:grid;place-items:center;min-height:100vh;padding:20px}
.card{background:#fff;border:1px solid #e3e8f0;border-radius:14px;padding:26px 30px;max-width:540px;
box-shadow:0 6px 24px rgba(31,38,51,.06)}h1{font-size:18px;margin:0 0 6px}
p{font-size:13px;color:#6b7688;line-height:1.9;margin:6px 0}
code{background:#f1f4f9;padding:2px 6px;border-radius:5px;font-size:12.5px}
.ok{display:inline-block;width:8px;height:8px;border-radius:50%;background:#22a06b;margin-right:6px}</style>
</head><body><div class="card">
<h1>Jiangpin练习站 · 判题服务</h1>
<p><span class="ok"></span>运行中 · 后端 <code>${info.provider}</code></p>
<p>编译器：<code>${info.compiler}</code></p>
<p>单次最多 <code>${MAX_TESTS}</code> 个测试点 · 每 IP 每分钟 <code>${RATE_LIMIT}</code> 次提交</p>
<p>接口：<code>POST /api/judge</code> · 健康检查：<code>GET /api/health?deep=1</code></p>
</div></body></html>`);
    return;
  }

  json(res, 404, { error: 'Not Found' });
});

server.listen(PORT, HOST, () => {
  console.log('');
  console.log('  Jiangpin 判题服务已启动');
  console.log(`  监听：http://${HOST}:${PORT}/`);
  console.log(`  后端：${info.provider} · ${info.compiler}`);
  console.log('');
});
