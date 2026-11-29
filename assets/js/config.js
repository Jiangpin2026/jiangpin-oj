// 站点公开配置（仅含前端可见信息）
export const SITE = {
  name: 'Jiangpin练习站',
  short: 'Jiangpin',
  slogan: '刷题 · 出题 · 打比赛',
};

export const cloudConfig = {
  endpoint: 'https://codevalley.app.workbuddy.host',
  oauthRelayBaseUrl: 'https://www.workbuddy.cn/v2/as/genie-baas/oauth',
  publishableKey: 'wbpk_jYUu2cFhY0fTYInz52SldG_5qbBFW41MLDlYz4aL0fT1iwjDRG5vDYp',
};

/**
 * 判题服务地址
 * - 留空：走同源 /api/judge（本地 `node server.mjs`、或已内嵌判题的线上站点）
 * - 填写：指向单独部署的判题服务，例如 https://judge.example.com
 * 站点级配置存在云端 settings.judge_base_url，只有管理员能在「管理后台 → 站点设置」里改；
 * localStorage 覆盖仅供管理员在本机调试，普通用户拿到的是站点统一配置。
 */
export const judgeConfig = {
  base: '',
};

/**
 * 公共评测兜底
 * ------------------------------------------------------------
 * 纯静态托管（GitHub Pages / 任意静态空间）没有 Node，跑不了 g++。
 * 当同源 /api/judge 不存在（404）或连不上时，自动改用 Judge0 公共评测机，
 * 这样线上也能真正判 C++。代价是代码会发送到第三方（ce.judge0.com），
 * 敏感题目请自建 judge-service 后在「站点设置」里填地址。
 */
export const publicJudge = {
  enabled: true,
  judge0: 'https://ce.judge0.com',
  languageId: 105, // C++ (GCC 14.1.0)
};

const JUDGE_OVERRIDE_KEY = 'jiangpin.judgeBase';
let runtimeBase = '';

/* 由站点设置（settings.judge_base_url）同步进来，全站生效 */
export function setRuntimeJudgeBase(url) {
  runtimeBase = String(url || '').trim().replace(/\/+$/, '');
  return runtimeBase;
}

export function runtimeJudgeBase() {
  return runtimeBase;
}

export function judgeBaseUrl() {
  try {
    const override = localStorage.getItem(JUDGE_OVERRIDE_KEY);
    if (override) return override.replace(/\/+$/, '');
  } catch (_) { /* 忽略隐私模式报错 */ }
  if (runtimeBase) return runtimeBase;
  return String(judgeConfig.base || '').replace(/\/+$/, '');
}

/* 只给管理员用的本机覆盖；传空字符串表示清除覆盖、回到站点配置 */
export function setJudgeBaseUrl(url) {
  const clean = String(url || '').trim().replace(/\/+$/, '');
  try {
    if (clean) localStorage.setItem(JUDGE_OVERRIDE_KEY, clean);
    else localStorage.removeItem(JUDGE_OVERRIDE_KEY);
  } catch (_) { /* 忽略 */ }
  return clean;
}

export function judgeEndpoint() {
  const base = judgeBaseUrl();
  return base ? `${base}/api/judge` : '/api/judge';
}

export function judgeHealthEndpoint() {
  const base = judgeBaseUrl();
  return base ? `${base}/api/health` : '/api/health';
}
