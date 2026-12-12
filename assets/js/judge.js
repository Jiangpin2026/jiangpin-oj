/**
 * 在线评测（C++）
 * ------------------------------------------------------------
 * 浏览器不能直接编译 C++，所以代码交给本地判题服务：
 *   POST /api/judge  { code, tests:[{input,output}], timeLimit }
 * 服务端用 g++ 编译，逐个测试点运行、限时、比对输出。
 *
 * 本地预览时由同源的 server.mjs 提供该接口（同时托管静态页面）。
 */

import { judgeEndpoint, judgeHealthEndpoint, judgeBaseUrl, publicJudge } from './config.js';

export const LANGUAGE = {
  id: 'cpp',
  name: 'C++17',
  compiler: 'g++ -O2 -std=c++17',
  note: 'GCC 编译运行',
};

export const CODE_TEMPLATE = `#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int a, b;
    cin >> a >> b;
    cout << a + b << '\\n';
    return 0;
}
`;

export const STATUS_META = {
  AC: { label: 'Accepted', short: 'AC', cls: 'ac', text: '通过' },
  WA: { label: 'Wrong Answer', short: 'WA', cls: 'wa', text: '答案错误' },
  TLE: { label: 'Time Limit Exceeded', short: 'TLE', cls: 'tle', text: '运行超时' },
  MLE: { label: 'Memory Limit Exceeded', short: 'MLE', cls: 'mle', text: '内存超限' },
  RE: { label: 'Runtime Error', short: 'RE', cls: 're', text: '运行错误' },
  CE: { label: 'Compile Error', short: 'CE', cls: 'ce', text: '编译错误' },
  JUDGING: { label: 'Judging', short: '...', cls: 'gray', text: '评测中' },
  PENDING: { label: 'Pending', short: '...', cls: 'gray', text: '等待评测' },
};

export function statusMeta(s) {
  return STATUS_META[s] || { label: s || '未知', short: '?', cls: 'gray', text: s || '未知' };
}

const JUDGE_ENDPOINT = judgeEndpoint();

export class JudgeUnavailable extends Error {}

/* ---------------- 判题通道选择 ----------------
 * 记住「同源判题是否可用」，避免每次提交都去撞一次 404/405。
 * 浏览器对失败的 fetch 一定会在控制台留一条红色 resource 记录，
 * 所以静态托管直接认定了走公共评测，连探测都省掉。
 */
const JUDGE_MODE_KEY = 'jiangpin.judgeMode';

function readJudgeMode() {
  try { return localStorage.getItem(JUDGE_MODE_KEY) || ''; } catch (_) { return ''; }
}

function writeJudgeMode(mode) {
  try { localStorage.setItem(JUDGE_MODE_KEY, mode); } catch (_) { /* 隐私模式忽略 */ }
}

/* 纯静态托管不可能有 Node 后端 */
function isStaticHost() {
  const { protocol, hostname } = location;
  if (protocol === 'file:') return true;
  return /\.(github\.io|gitee\.io|pages\.dev|netlify\.app|vercel\.app|surge\.sh)$/i.test(hostname);
}

/** 当前提交会走哪个通道：'local'（自建 g++）还是 'public'（Judge0） */
export function judgeChannel() {
  if (judgeBaseUrl()) return 'local';
  if (isStaticHost()) return 'public';
  return readJudgeMode() === 'public' ? 'public' : 'local';
}

/**
 * 查询判题机状态（用于题目页显示「评测机：本地 / 云端」）
 */
export async function judgeHealth() {
  try {
    const res = await fetch(judgeHealthEndpoint(), { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    return {
      ok: Boolean(data.ok),
      provider: data.provider || data.judge?.provider || 'unknown',
      compiler: data.compiler || data.judge?.compiler || '',
      remote: Boolean(judgeBaseUrl()),
    };
  } catch (_) {
    return null;
  }
}

/**
 * 评测一次提交
 * @param {string} code C++ 源码
 * @param {Array<{input:string, output:string}>} tests 测试点
 * @param {{timeLimit?:number, memoryLimit?:number, onProgress?:Function}} opts
 */
export async function judge(code, tests, opts = {}) {
  const list = Array.isArray(tests) ? tests : [];
  const timeLimit = Number(opts.timeLimit) || 1000;
  const memoryLimit = Number(opts.memoryLimit) || 256;

  if (!list.length) {
    return {
      status: 'CE', score: 0, passed: 0, total: 0, time: 0, results: [],
      message: '该题目没有配置测试点',
    };
  }

  if (opts.onProgress) opts.onProgress(0, list.length);

  try {
    if (judgeChannel() === 'public') throw new JudgeUnavailable('static-host');
    const out = await judgeLocal(code, list, { ...opts, timeLimit, memoryLimit });
    writeJudgeMode('local');
    return out;
  } catch (e) {
    if (!(e instanceof JudgeUnavailable) || !publicJudge.enabled) throw e;
    /* 本地 / 自建判题机不可用：静态托管（GitHub Pages 等）走公共评测 */
    writeJudgeMode('public');
    return await judgePublic(code, list, { ...opts, timeLimit, memoryLimit });
  }
}

/* ---------------- 自建判题服务（g++ 真实编译） ---------------- */
async function judgeLocal(code, list, opts) {
  const { timeLimit, memoryLimit } = opts;
  let res;
  try {
    res = await fetch(JUDGE_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code,
        language: 'cpp',
        timeLimit,
        memoryLimit,
        tests: list.map((t) => ({ input: String(t.input ?? ''), output: String(t.output ?? '') })),
      }),
    });
  } catch (e) {
    throw new JudgeUnavailable('判题服务未启动。请用 `node server.mjs` 启动本地服务后再提交。');
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    /* 纯静态托管对 POST 通常返回 404 / 405 / 501，视为「没有判题服务」 */
    if ([404, 405, 501, 502, 503].includes(res.status)) {
      throw new JudgeUnavailable('当前环境没有判题服务（/api/judge 不可用）。C++ 评测需要服务端编译，请用 `node server.mjs` 启动。');
    }
    throw new Error(`判题服务返回 ${res.status}${text ? '：' + text.slice(0, 120) : ''}`);
  }

  const data = await res.json();
  if (data.error) {
    throw new Error(data.error);
  }

  if (opts.onProgress) opts.onProgress(list.length, list.length);

  const results = data.results || [];
  const failed = results.find((r) => r.status !== 'AC');
  const passed = results.filter((r) => r.status === 'AC').length;

  return {
    status: data.status || (failed ? failed.status : 'AC'),
    passed,
    total: list.length,
    score: Math.round((passed / list.length) * 100),
    time: data.time ?? results.reduce((s, r) => s + (r.time || 0), 0),
    results,
    message: data.message || (failed ? failed.message || '' : '全部测试点通过'),
    compileError: data.compileError || null,
    provider: data.provider || (judgeBaseUrl() ? 'remote' : 'native'),
  };
}

/* ---------------- 公共评测（Judge0 CE，浏览器直连） ---------------- */
const J0_STATUS = {
  1: 'PENDING', 2: 'PENDING', 3: 'AC', 4: 'WA', 5: 'TLE', 6: 'CE',
  7: 'RE', 8: 'RE', 9: 'RE', 10: 'RE', 11: 'RE', 12: 'RE', 13: 'RE', 14: 'RE',
};

function b64decode(s) {
  if (!s) return '';
  try {
    const bin = atob(s);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch (_) {
    return String(s);
  }
}

function b64encode(s) {
  const bytes = new TextEncoder().encode(String(s ?? ''));
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin);
}

async function judge0Once(code, test, { timeLimit, memoryLimit }, retry = 1) {
  const body = JSON.stringify({
    source_code: b64encode(code),
    language_id: publicJudge.languageId,
    stdin: b64encode(test.input || ''),
    expected_output: b64encode(test.output || ''),
    cpu_time_limit: Math.max(0.5, timeLimit / 1000),
    wall_time_limit: Math.max(2, (timeLimit / 1000) * 3),
    memory_limit: Math.max(16384, memoryLimit * 1024),
  });
  let res;
  try {
    res = await fetch(`${publicJudge.judge0}/submissions?base64_encoded=true&wait=true`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
  } catch (e) {
    throw new Error('连接公共评测机失败，请检查网络后重试');
  }
  if (res.status === 429 && retry > 0) {
    await new Promise((r) => setTimeout(r, 1200));
    return judge0Once(code, test, { timeLimit, memoryLimit }, retry - 1);
  }
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`公共评测机返回 ${res.status}${t ? '：' + t.slice(0, 80) : ''}（公共评测有频率限制，请稍后再试）`);
  }
  const d = await res.json();
  const st = J0_STATUS[d.status?.id] || 'RE';
  return {
    status: st,
    time: Math.round(Number(d.time || 0) * 1000),
    stdout: b64decode(d.stdout),
    stderr: b64decode(d.stderr),
    compileOutput: b64decode(d.compile_output),
    message: st === 'WA' ? '输出与期望不一致' : (d.status?.description || ''),
  };
}

async function judgePublic(code, list, opts) {
  const results = new Array(list.length);
  let done = 0;
  let compileError = null;

  /* 编译错误只需测一次就知道，先跑第一个点，CE 直接返回 */
  const first = await judge0Once(code, list[0], opts);
  results[0] = first;
  done = 1;
  if (opts.onProgress) opts.onProgress(done, list.length);

  if (first.status === 'CE') {
    return {
      status: 'CE', passed: 0, total: list.length, score: 0, time: 0,
      results: results.map(() => ({ status: 'CE', time: 0 })),
      message: '编译错误',
      compileError: first.compileOutput || first.stderr || '编译失败',
      provider: 'judge0',
    };
  }

  /* 其余测试点并发 2 个，兼顾速度与公共接口频率限制 */
  let cursor = 1;
  const worker = async () => {
    while (cursor < list.length) {
      const idx = cursor;
      cursor += 1;
      results[idx] = await judge0Once(code, list[idx], opts);
      done += 1;
      if (opts.onProgress) opts.onProgress(done, list.length);
    }
  };
  await Promise.all([worker(), worker()]);

  const passed = results.filter((r) => r && r.status === 'AC').length;
  const failed = results.find((r) => r && r.status !== 'AC');
  return {
    status: failed ? failed.status : 'AC',
    passed,
    total: list.length,
    score: Math.round((passed / list.length) * 100),
    time: results.reduce((s, r) => s + (r?.time || 0), 0),
    results,
    message: failed ? (failed.message || '') : '全部测试点通过',
    compileError,
    provider: 'judge0',
  };
}

/* ============================================================
 * IDE 运行：把代码跑一遍、拿回真实 stdout，不比对答案、不写提交记录
 *   const r = await runCode(code, '1 2', { timeLimit: 1000 })
 *   → { status:'OK'|'CE'|'TLE'|'RE', output, stderr, time, compileError, provider }
 * ============================================================ */
export async function runCode(code, input, opts = {}) {
  const timeLimit = Number(opts.timeLimit) || 1000;
  const stdin = String(input ?? '');

  if (judgeChannel() === 'local') {
    try {
      const out = await runLocal(code, stdin, timeLimit);
      writeJudgeMode('local');
      return out;
    } catch (e) {
      if (!(e instanceof JudgeUnavailable) || !publicJudge.enabled) throw e;
      writeJudgeMode('public');
    }
  }
  return await runPublic(code, stdin, timeLimit);
}

async function runLocal(code, stdin, timeLimit) {
  let res;
  try {
    res = await fetch(JUDGE_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code,
        language: 'cpp',
        mode: 'run',
        timeLimit,
        tests: [{ input: stdin, output: '' }],
      }),
    });
  } catch (_) {
    throw new JudgeUnavailable('判题服务未启动，无法运行代码。请用 `node server.mjs` 启动本地服务。');
  }

  if (!res.ok) {
    if ([404, 405, 501, 502, 503].includes(res.status)) {
      throw new JudgeUnavailable('当前环境没有判题服务（/api/judge 不可用）。');
    }
    const text = await res.text().catch(() => '');
    throw new Error(`判题服务返回 ${res.status}${text ? '：' + text.slice(0, 120) : ''}`);
  }

  const data = await res.json();
  if (data.error) throw new Error(data.error);

  const first = (data.results || [])[0] || {};
  return {
    status: data.status === 'AC' ? 'OK' : data.status,
    output: first.output ?? '',
    stderr: first.stderr || '',
    time: data.time ?? first.time ?? 0,
    compileError: data.compileError || null,
    provider: data.provider || 'native',
  };
}

/* Judge0 任意一次运行：不传 expected_output，服务端就不会判 WA */
async function judge0RunOnce(code, stdin, timeLimit, retry = 1) {
  const body = JSON.stringify({
    source_code: b64encode(code),
    language_id: publicJudge.languageId,
    stdin: b64encode(stdin),
    cpu_time_limit: Math.max(1, timeLimit / 1000 + 0.5),
    wall_time_limit: Math.max(3, (timeLimit / 1000) * 4),
    memory_limit: 256000,
  });
  let res;
  try {
    res = await fetch(`${publicJudge.judge0}/submissions?base64_encoded=true&wait=true`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
  } catch (_) {
    throw new Error('连接公共评测机失败，请检查网络后重试');
  }
  if (res.status === 429 && retry > 0) {
    await new Promise((r) => setTimeout(r, 1300));
    return judge0RunOnce(code, stdin, timeLimit, retry - 1);
  }
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`公共评测机返回 ${res.status}${t ? '：' + t.slice(0, 80) : ''}（公共评测有频率限制，请稍后再试）`);
  }

  const d = await res.json();
  const sid = Number(d.status?.id) || 3;
  if (sid === 6) {
    return {
      status: 'CE', output: '', stderr: '', time: 0,
      compileError: b64decode(d.compile_output) || '编译失败',
      provider: 'judge0',
    };
  }
  return {
    status: sid === 5 ? 'TLE' : sid >= 7 ? 'RE' : 'OK',
    output: b64decode(d.stdout),
    stderr: b64decode(d.stderr) || d.message || '',
    time: Math.round((Number(d.time) || 0) * 1000),
    compileError: null,
    provider: 'judge0',
  };
}

async function runPublic(code, stdin, timeLimit) {
  return await judge0RunOnce(code, stdin, timeLimit);
}
