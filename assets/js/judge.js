/**
 * 在线评测（C++）
 * ------------------------------------------------------------
 * 浏览器不能直接编译 C++，所以代码交给本地判题服务：
 *   POST /api/judge  { code, tests:[{input,output}], timeLimit }
 * 服务端用 g++ 编译，逐个测试点运行、限时、比对输出。
 *
 * 本地预览时由同源的 server.mjs 提供该接口（同时托管静态页面）。
 */

import { judgeEndpoint, judgeHealthEndpoint, judgeBaseUrl } from './config.js';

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
    if (res.status === 404) {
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
  };
}
