/**
 * Jiangpin 判题内核（供独立判题服务与站点服务共用）
 * ============================================================
 * 三种执行后端，按优先级自动选择：
 *   1. native  —— 本地有 g++ / clang++，真实编译执行（最快）
 *   2. judge0  —— 没有编译器时调用 Judge0 公共实例（返回真实 CPU 时间）
 *   3. wandbox —— judge0 不可用时的最后兜底
 *
 * 用法：
 *   const core = await createJudgeCore({ provider: 'auto' });
 *   const result = await core.judge({ code, tests, timeLimit });
 */
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';

const now = () => Date.now();

export function normalizeOutput(text) {
  return String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n+$/g, '');
}

function lastLines(text, max = 20) {
  return String(text || '').split('\n').slice(-max).join('\n').slice(0, 4000);
}

const sha = (text) => crypto.createHash('sha1').update(String(text)).digest('hex').slice(0, 16);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b64 = (s) => Buffer.from(String(s ?? ''), 'utf8').toString('base64');
const unb64 = (s) => (s == null ? '' : Buffer.from(String(s), 'base64').toString('utf8'));

/* ==================== 本机编译器 ==================== */
const COMPILER_CANDIDATES = [
  process.env.CXX,
  path.join(os.homedir(), '.workbuddy', 'cpp-toolchain', 'w64devkit', 'bin', 'g++.exe'),
  '/usr/bin/g++',
  '/usr/local/bin/g++',
  '/usr/bin/clang++',
  'g++.exe',
  'g++',
  'clang++',
].filter(Boolean);

export function findCompiler() {
  for (const candidate of COMPILER_CANDIDATES) {
    try {
      const out = execFileSync(candidate, ['--version'], { timeout: 8000, encoding: 'utf8' });
      return { cmd: candidate, version: String(out).split('\n')[0].trim() };
    } catch (_) { /* 试下一个 */ }
  }
  return null;
}

function runProcess(cmd, args, { input = '', timeout = 10000, cwd } = {}) {
  return new Promise((resolve) => {
    const started = now();
    let child;
    try {
      child = spawn(cmd, args, { cwd, windowsHide: true });
    } catch (e) {
      return resolve({ code: -1, stdout: '', stderr: e.message, timedOut: false, time: 0 });
    }
    let stdout = '';
    let stderr = '';
    let killed = false;
    const timer = setTimeout(() => {
      killed = true;
      try { child.kill('SIGKILL'); } catch (_) {}
    }, timeout);

    child.stdout.on('data', (d) => { if (stdout.length < 1_000_000) stdout += d.toString('utf8'); });
    child.stderr.on('data', (d) => { if (stderr.length < 200_000) stderr += d.toString('utf8'); });
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: e.message, timedOut: false, time: now() - started });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut: killed, time: now() - started });
    });
    if (input) child.stdin.write(input);
    child.stdin.end();
  });
}

/* ==================== 缓存 ==================== */
const cache = new Map();
const CACHE_TTL = 10 * 60 * 1000;
const CACHE_MAX = 600;

function cacheGet(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (now() - hit.at > CACHE_TTL) { cache.delete(key); return null; }
  return hit.value;
}

function cacheSet(key, value) {
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(key, { at: now(), value });
}

function finish(results, total) {
  const failed = results.find((r) => r.status !== 'AC');
  return {
    status: failed ? failed.status : (results.length === total ? 'AC' : 'WA'),
    results,
    time: results.reduce((s, r) => s + (r.time || 0), 0),
    passed: results.filter((r) => r.status === 'AC').length,
    total,
    message: failed ? failed.message : '全部测试点通过',
  };
}

/* ==================== 内核 ==================== */
export async function createJudgeCore(opts = {}) {
  const forced = String(opts.provider || process.env.JUDGE_PROVIDER || '').trim().toLowerCase();
  const judge0Url = (opts.judge0Url || process.env.JUDGE0_URL || 'https://ce.judge0.com').replace(/\/$/, '');
  const judge0Lang = Number(opts.judge0Lang || process.env.JUDGE0_LANG) || 105;
  const wandboxUrl = process.env.WANDBOX_URL || 'https://wandbox.org/api/compile.json';
  const wandboxCompiler = process.env.WANDBOX_COMPILER || 'gcc-13.2.0';

  const native = findCompiler();
  let provider = ['native', 'judge0', 'wandbox'].includes(forced)
    ? (forced === 'native' && !native ? 'judge0' : forced)
    : native ? 'native' : 'judge0';

  let spawnOverhead = 0;
  let nativeChain = Promise.resolve();

  async function calibrate() {
    if (provider !== 'native' || !native) return;
    try {
      const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'jp-cal-'));
      const src = path.join(dir, 'cal.cpp');
      const exe = path.join(dir, process.platform === 'win32' ? 'cal.exe' : 'cal');
      await fsp.writeFile(src, 'int main(){return 0;}\n', 'utf8');
      const built = await runProcess(native.cmd, ['-O2', '-std=c++17', '-o', exe, src], { timeout: 20000, cwd: dir });
      if (built.code === 0) {
        const samples = [];
        for (let i = 0; i < 3; i++) {
          const r = await runProcess(exe, [], { timeout: 15000, cwd: dir });
          if (r.code === 0) samples.push(r.time);
        }
        if (samples.length) spawnOverhead = Math.min(...samples);
      }
      await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
    } catch (_) { /* 不影响评测 */ }
  }

  /* ---------- native ----------
   * compare = false 时是「IDE 运行」：只跑一遍、把真实输出带回去，不做答案比对 */
  async function judgeNative({ code, tests, timeLimit, compare = true }) {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'jp-judge-'));
    const src = path.join(dir, 'main.cpp');
    const exe = path.join(dir, process.platform === 'win32' ? 'main.exe' : 'main');
    try {
      await fsp.writeFile(src, code, 'utf8');
      const compile = () => runProcess(native.cmd, ['-O2', '-std=c++17', '-pipe', '-o', exe, src], { timeout: 20000, cwd: dir });
      const built = await (nativeChain = nativeChain.then(compile, compile));

      if (built.code !== 0 || built.timedOut) {
        const detail = lastLines(built.stderr || built.stdout);
        if (process.env.JUDGE_DEBUG) console.log('[judge:debug] compile failed', JSON.stringify(built).slice(0, 600));
        return {
          status: 'CE', results: [], time: built.time, passed: 0, total: tests.length,
          message: built.timedOut ? '编译超时' : '编译错误',
          compileError: detail || `编译失败（退出码 ${built.code}）`,
        };
      }

      const results = [];
      for (const t of tests) {
        const run = await runProcess(exe, [], {
          input: t.input,
          timeout: Math.max(400, timeLimit + spawnOverhead + 600),
          cwd: dir,
        });
        const ms = Math.max(0, run.time - spawnOverhead);
        const actual = normalizeOutput(run.stdout);
        const expected = normalizeOutput(t.output);

        if (run.timedOut) {
          results.push({ status: 'TLE', time: ms, output: actual, expected, stderr: lastLines(run.stderr), message: `超过时间限制 ${timeLimit} ms` });
          break;
        }
        if (run.code !== 0) {
          results.push({
            status: 'RE', time: ms, output: actual, expected, stderr: lastLines(run.stderr),
            message: lastLines(run.stderr) || `进程退出码 ${run.code}`, exit: run.code,
          });
          break;
        }
        if (compare && actual !== expected) {
          results.push({ status: 'WA', time: ms, output: actual, expected, message: '输出与期望不一致' });
          break;
        }
        results.push({ status: 'AC', time: ms, output: actual, expected, stderr: lastLines(run.stderr), exit: 0 });
      }
      return finish(results, tests.length);
    } finally {
      setTimeout(() => { fsp.rm(dir, { recursive: true, force: true }).catch(() => {}); }, 1500);
    }
  }

  /* ---------- judge0 ---------- */
  async function postJson(url, body, timeoutMs) {
    const ctrl = new AbortController();
    const killer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify(body),
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status} ${text.slice(0, 120)}`);
      return JSON.parse(text);
    } finally {
      clearTimeout(killer);
    }
  }

  async function judge0Run({ code, stdin, timeLimit }) {
    const payload = {
      source_code: b64(code),
      language_id: judge0Lang,
      stdin: b64(stdin),
      cpu_time_limit: Math.max(1, timeLimit / 1000 + 0.3),
      memory_limit: 256000,
    };
    let lastErr;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const raw = await postJson(
          `${judge0Url}/submissions?base64_encoded=true&wait=true`,
          payload,
          Math.max(15000, timeLimit + 12000),
        );
        return {
          ...raw,
          stdout: unb64(raw.stdout),
          stderr: unb64(raw.stderr),
          compile_output: unb64(raw.compile_output),
          message: unb64(raw.message),
        };
      } catch (e) {
        lastErr = e;
        if (!/HTTP (429|5\d\d)|abort|fetch failed/i.test(String(e.message || e))) break;
        await sleep(700 + attempt * 900);
      }
    }
    throw lastErr;
  }

  function classifyJudge0(payload, test, timeLimit, compare = true) {
    const expected = normalizeOutput(test.output);
    const actual = normalizeOutput(payload.output);
    const ms = Number(payload.ms) || 0;
    const id = Number(payload.id) || 3;
    if (id === 5) return { status: 'TLE', time: ms, output: actual, expected, message: `超过时间限制 ${timeLimit} ms` };
    if (id >= 7 && id <= 12) return { status: 'RE', time: ms, output: actual, expected, stderr: lastLines(payload.stderr), message: lastLines(payload.stderr) || `运行错误（${id}）` };
    if (id === 4) return { status: 'WA', time: ms, output: actual, expected, message: '输出与期望不一致' };
    if (compare && actual !== expected) return { status: 'WA', time: ms, output: actual, expected, message: '输出与期望不一致' };
    return { status: 'AC', time: ms, output: actual, expected, stderr: lastLines(payload.stderr) };
  }

  async function judgeJudge0({ code, tests, timeLimit, compare = true }) {
    const results = [];
    for (const t of tests) {
      const key = `j0:${sha(code)}:${sha(t.input)}`;
      const cached = cacheGet(key);
      if (cached) {
        results.push(classifyJudge0(cached, t, timeLimit, compare));
        if (results.at(-1).status !== 'AC') break;
        continue;
      }
      let r;
      try {
        r = await judge0Run({ code, stdin: t.input, timeLimit });
      } catch (e) {
        if (!results.length) return { fallback: true, reason: String(e.message || e) };
        results.push({ status: 'RE', time: 0, output: '', expected: t.output, message: String(e.message || e) });
        break;
      }
      const id = r.status?.id ?? 13;
      if (id === 6) {
        return {
          status: 'CE', results: [], time: 0, passed: 0, total: tests.length,
          message: '编译错误', compileError: lastLines(r.compile_output || r.message || ''),
        };
      }
      if ((id === 13 || id === 14) && !results.length) return { fallback: true, reason: r.message || 'Judge0 内部错误' };

      const payload = { output: normalizeOutput(r.stdout), ms: Math.round((Number(r.time) || 0) * 1000), id, stderr: r.stderr || r.message || '' };
      cacheSet(key, payload);
      const verdict = classifyJudge0(payload, t, timeLimit, compare);
      results.push(verdict);
      if (verdict.status !== 'AC') break;
    }
    return finish(results, tests.length);
  }

  /* ---------- wandbox ---------- */
  function classifyWandbox(payload, test, timeLimit, compare = true) {
    const expected = normalizeOutput(test.output);
    const actual = normalizeOutput(payload.output);
    const ms = Number(payload.ms) || 0;
    if (ms > timeLimit + 1500 || /timeout|killed/i.test(payload.signal || '')) {
      return { status: 'TLE', time: ms, output: actual, expected, message: `超过时间限制 ${timeLimit} ms` };
    }
    if (payload.exit !== '0' || payload.signal) {
      return { status: 'RE', time: ms, output: actual, expected, stderr: lastLines(payload.stderr), message: lastLines(payload.stderr) || `进程退出码 ${payload.exit}` };
    }
    if (compare && actual !== expected) return { status: 'WA', time: ms, output: actual, expected, message: '输出与期望不一致' };
    return { status: 'AC', time: ms, output: actual, expected, stderr: lastLines(payload.stderr) };
  }

  async function judgeWandbox({ code, tests, timeLimit, compare = true }) {
    const results = [];
    let baseline = Infinity;
    for (const t of tests) {
      const key = `wb:${sha(code)}:${sha(t.input)}`;
      const cached = cacheGet(key);
      if (cached) {
        results.push(classifyWandbox(cached, t, timeLimit));
        if (results.at(-1).status !== 'AC') break;
        continue;
      }
      const started = now();
      let body;
      try {
        body = await postJson(wandboxUrl, {
          compiler: wandboxCompiler,
          code,
          stdin: String(t.input ?? ''),
          'compiler-option-raw': '-O2\n-std=c++17',
          save: false,
        }, Math.max(20000, timeLimit + 15000));
      } catch (e) {
        if (!results.length) return { error: String(e.message || e) };
        results.push({ status: 'RE', time: 0, output: '', expected: t.output, message: String(e.message || e) });
        break;
      }
      const elapsed = now() - started;

      if (body.compiler_error && String(body.compiler_error).trim()) {
        if (/OCI runtime error|Resource temporarily unavailable/i.test(body.compiler_error)) {
          if (!results.length) return { busy: true, error: '远程编译器暂时繁忙' };
          break;
        }
        return {
          status: 'CE', results: [], time: elapsed, passed: 0, total: tests.length,
          message: '编译错误', compileError: lastLines(body.compiler_error),
        };
      }

      baseline = Math.min(baseline, elapsed);
      const payload = {
        output: normalizeOutput(body.program_output),
        ms: Math.max(0, elapsed - (Number.isFinite(baseline) ? baseline : 0)),
        exit: String(body.status ?? '0'),
        signal: body.signal || '',
        stderr: body.program_error || '',
      };
      cacheSet(key, payload);
      const verdict = classifyWandbox(payload, t, timeLimit, compare);
      results.push(verdict);
      if (verdict.status !== 'AC') break;
    }
    return finish(results, tests.length);
  }

  /* ---------- 对外 ---------- */
  /**
   * @param {object} p
   * @param {string} p.code        C++ 源码
   * @param {Array}  p.tests       测试点（run 模式可只给 [{input}]）
   * @param {number} p.timeLimit   毫秒
   * @param {'judge'|'run'} p.mode  run = IDE 运行，不比对答案，返回真实 stdout
   */
  async function judge({ code, tests, timeLimit = 1000, mode = 'judge' }) {
    const compare = mode !== 'run';
    const params = { code, tests, timeLimit, compare };
    const tag = (r) => (compare ? r : { ...r, mode: 'run', compare: false, message: r.status === 'AC' ? '运行完成' : r.message });

    if (provider === 'native') return { ...tag(await judgeNative(params)), provider: 'native' };
    if (provider === 'judge0') return tag(degrade(await judgeJudge0(params), 'judge0', tests.length));
    if (provider === 'wandbox') return tag(degrade(await judgeWandbox(params), 'wandbox', tests.length));

    const r1 = await judgeJudge0(params);
    if (!r1.fallback) return { ...tag(r1), provider: 'judge0' };
    const r2 = await judgeWandbox(params);
    if (r2.status) return { ...tag(r2), provider: 'wandbox' };
    return {
      status: 'CE', results: [], time: 0, passed: 0, total: tests.length,
      message: '判题机暂时不可用，请稍后重试',
      compileError: `${r1.reason || 'judge0 不可用'} / ${r2.error || 'wandbox 不可用'}`,
      provider: 'none',
    };
  }

  function degrade(result, name, total) {
    if (result && !result.fallback && !result.error) return { ...result, provider: name };
    return {
      status: 'CE', results: [], time: 0, passed: 0, total,
      message: '判题机暂时不可用，请稍后重试',
      compileError: String(result?.reason || result?.error || '评测后端无响应'),
      provider: name,
    };
  }

  const info = () => ({
    provider,
    compiler: provider === 'native'
      ? (native?.version || 'g++')
      : provider === 'judge0' ? `GCC (Judge0 #${judge0Lang})` : wandboxCompiler,
    spawnOverhead,
  });

  // 启动时标定，不阻塞调用方
  calibrate().then(() => {
    const i = info();
    if (i.provider === 'native') console.log(`[judge] native 已就绪：${i.compiler}，启动开销 ${spawnOverhead}ms`);
  });

  return { judge, info, provider: () => provider, normalizeOutput };
}
