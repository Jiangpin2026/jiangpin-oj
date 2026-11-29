import { cloudConfig } from './config.js';
import { isLocalMode, createLocalCloud } from './localdb.js';

/* ---------- 运行模式：本地预览 或 正式云端 ---------- */
function sdkReady() {
  return typeof window.WorkBuddyCloud?.createWorkBuddyCloud === 'function';
}

/* 本地地址、或云端 SDK 未加载时，自动切换到本地数据层 */
export const localMode = isLocalMode() || !sdkReady();

/* ---------- 云服务客户端（唯一实例，全站共用） ---------- */
export const cloud = localMode
  ? createLocalCloud()
  : window.WorkBuddyCloud.createWorkBuddyCloud({
      endpoint: cloudConfig.endpoint,
      oauthRelayBaseUrl: cloudConfig.oauthRelayBaseUrl,
      publishableKey: cloudConfig.publishableKey,
    });

/* ---------- 全局状态 ---------- */
export const state = {
  session: null,       // { user: { id, name, avatarUrl } }
  profile: null,       // profiles 行
  solvedIds: null,     // Set<number> 已通过题目
  siteName: 'Jiangpin练习站', // 站点设置里的站点名称
  unread: 0,           // 未读私信数
  ready: false,
};

/* ---------- 小工具 ---------- */
export function esc(v) {
  if (v === null || v === undefined) return '';
  return String(v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function num(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function pad2(n) { return String(n).padStart(2, '0'); }

export function fmtDate(input) {
  if (!input) return '—';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function fmtShortDate(input) {
  if (!input) return '—';
  const d = new Date(input);
  return `${pad2(d.getMonth() + 1)}/${pad2(d.getDate())}`;
}

export function timeAgo(input) {
  if (!input) return '—';
  const t = new Date(input).getTime();
  const diff = Date.now() - t;
  const min = 60 * 1000, hour = 60 * min, day = 24 * hour;
  if (diff < min) return '刚刚';
  if (diff < hour) return `${Math.floor(diff / min)} 分钟前`;
  if (diff < day) return `${Math.floor(diff / hour)} 小时前`;
  if (diff < 30 * day) return `${Math.floor(diff / day)} 天前`;
  return fmtDate(input).slice(0, 10);
}

export function fmtDuration(sec) {
  const s = Math.max(0, Math.floor(sec));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d} 天 ${h} 小时`;
  if (h > 0) return `${h} 小时 ${m} 分`;
  return `${m} 分 ${s % 60} 秒`;
}

/* 难度（洛谷式七级） */
export const DIFFICULTIES = [
  { v: 1, name: '入门', cls: 1 },
  { v: 2, name: '普及−', cls: 2 },
  { v: 3, name: '普及/提高−', cls: 3 },
  { v: 4, name: '普及+/提高', cls: 4 },
  { v: 5, name: '提高+/省选−', cls: 5 },
  { v: 6, name: '省选/NOI−', cls: 6 },
  { v: 7, name: 'NOI/NOI+', cls: 7 },
];

export function diffInfo(v) {
  return DIFFICULTIES.find((d) => d.v === Number(v)) || DIFFICULTIES[0];
}

export function diffHtml(v) {
  const d = diffInfo(v);
  return `<span class="diff diff--${d.cls}">${esc(d.name)}</span>`;
}

export const TAGS = [
  '模拟', '枚举', '字符串', '排序', '贪心', '二分', '前缀和', '差分',
  '递推', '动态规划', '搜索', '递归', '数学', '数论', '图论', '树',
  '栈', '队列', '哈希', '并查集', '双指针', '位运算', '高精度', '构造',
];

/* 等级：由经验值换算 */
const LEVELS = [
  { min: 0, title: '初识站台' },
  { min: 60, title: '入门选手' },
  { min: 180, title: '初露锋芒' },
  { min: 400, title: '渐入佳境' },
  { min: 700, title: '炉火纯青' },
  { min: 1100, title: '登堂入室' },
  { min: 1600, title: '一方高手' },
  { min: 2300, title: '省队水平' },
  { min: 3200, title: '登峰造极' },
];

export function levelOf(exp) {
  const e = Math.max(0, num(exp));
  let idx = 0;
  for (let i = 0; i < LEVELS.length; i++) if (e >= LEVELS[i].min) idx = i;
  const cur = LEVELS[idx];
  const next = LEVELS[idx + 1];
  const span = next ? next.min - cur.min : 1;
  const prog = next ? Math.min(1, (e - cur.min) / span) : 1;
  return { level: idx + 1, title: cur.title, exp: e, next: next ? next.min : null, progress: prog };
}

/* 评分：通过题数 + 经验，用于排行榜排序 */
export function ratingOf(profile) {
  const solved = num(profile?.solved);
  const exp = num(profile?.exp);
  return 1000 + solved * 32 + Math.round(Math.min(exp, 6000) / 12);
}

export function displayName(user, profile) {
  return (profile && profile.username) || (user && user.name) || '匿名同学';
}

export function initials(name) {
  const s = String(name || '?').trim();
  if (!s) return '?';
  return /[a-zA-Z]/.test(s[0]) ? s.slice(0, 2).toUpperCase() : s.slice(0, 1);
}

/* ---------- 头像 ----------
 * 头像图片存在 profiles.avatar_url（前端压缩成 192×192 的 JPEG data URL）。
 * 全站大量地方只拿得到用户名，所以启动时把「用户名 → 头像」索引放进内存，
 * avatarHtml(name) 就能直接显示照片，拿到整行资料时优先用行上的 avatar_url。 */
const avatarIndex = { byOwner: new Map(), byName: new Map() };

export function cacheAvatars(rows = []) {
  for (const r of rows) {
    if (!r) continue;
    const url = r.avatar_url || '';
    const owner = r.owner_id;
    if (owner) {
      if (url) avatarIndex.byOwner.set(String(owner), url);
      else avatarIndex.byOwner.delete(String(owner));
    }
    if (r.username) {
      if (url) avatarIndex.byName.set(String(r.username), url);
      else avatarIndex.byName.delete(String(r.username));
    }
  }
  if (state.profile) {
    const url = state.profile.avatar_url || '';
    if (url) avatarIndex.byName.set(String(state.profile.username), url);
  }
}

export function avatarUrlOf(who) {
  if (!who) return '';
  if (typeof who === 'object') {
    if (who.avatar_url) return who.avatar_url;
    if (who.owner_id && avatarIndex.byOwner.has(String(who.owner_id))) return avatarIndex.byOwner.get(String(who.owner_id));
    const name = who.username || who.owner_name || who.from_name || who.to_name;
    return name ? avatarIndex.byName.get(String(name)) || '' : '';
  }
  return avatarIndex.byName.get(String(who)) || '';
}

export function avatarHtml(name, cls = '', url = '') {
  const src = url || avatarUrlOf(name);
  if (src) {
    return `<span class="avatar avatar--img ${cls}"><img src="${esc(src)}" alt="${esc(name || '头像')}" loading="lazy" /></span>`;
  }
  return `<span class="avatar ${cls}">${esc(initials(name))}</span>`;
}

/* ---------- Toast ---------- */
export function toast(message, type = '') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${type ? 'toast--' + type : ''}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => {
    el.style.transition = 'opacity .25s, transform .25s';
    el.style.opacity = '0';
    el.style.transform = 'translateY(6px)';
    setTimeout(() => el.remove(), 260);
  }, 2600);
}

/* ---------- 路由 ---------- */
export function go(path) {
  if (location.hash === '#' + path) return;
  location.hash = path;
}

export function currentRoute() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, query = ''] = raw.split('?');
  return { path, params: new URLSearchParams(query) };
}

/* ---------- 会话 ---------- */
export async function loadSession() {
  const { data, error } = await cloud.auth.getSession();
  if (error) {
    console.warn('[Jiangpin] 会话读取失败', error?.message);
    state.session = null;
    return null;
  }
  state.session = data || null;
  return state.session;
}

export function currentUser() {
  return state.session?.user || null;
}

export function isLoggedIn() {
  return Boolean(state.session?.user);
}

/* ---------- 角色与权限 ---------- */
export const ROLE_LABEL = { user: '普通用户', admin: '管理员' };

export function roleOf(profile) {
  return profile?.role === 'admin' ? 'admin' : 'user';
}

export function isAdmin() {
  return isLoggedIn() && roleOf(state.profile) === 'admin';
}

/* 统一的权限表：页面与操作都走这里判断，避免各处硬编码 */
export const PERMISSIONS = {
  'problem.create': (ctx) => ctx.loggedIn,
  'problem.edit.own': (ctx) => ctx.loggedIn,
  'problem.edit.any': (ctx) => ctx.admin,
  'problem.delete.any': (ctx) => ctx.admin,
  'problem.hide.any': (ctx) => ctx.admin,
  'contest.create': (ctx) => ctx.loggedIn,
  'contest.regist': (ctx) => ctx.loggedIn,
  'contest.edit.any': (ctx) => ctx.admin,
  'contest.delete.any': (ctx) => ctx.admin,
  'solution.write': (ctx) => ctx.loggedIn,
  'solution.delete.own': (ctx) => ctx.loggedIn,
  'solution.delete.any': (ctx) => ctx.admin,
  'submission.create': (ctx) => ctx.loggedIn,
  'checkin.daily': (ctx) => ctx.loggedIn,
  'admin.panel': (ctx) => ctx.admin,
  'admin.users': (ctx) => ctx.admin,
  'admin.problems': (ctx) => ctx.admin,
  'admin.contests': (ctx) => ctx.admin,
  'admin.submissions': (ctx) => ctx.admin,
  'admin.solutions': (ctx) => ctx.admin,
  'admin.settings': (ctx) => ctx.admin,
};

export function can(action) {
  const fn = PERMISSIONS[action];
  if (!fn) return false;
  return fn({ loggedIn: isLoggedIn(), admin: isAdmin(), uid: state.session?.user?.id || null });
}

/* 数值格式化：1.2k */
export function compact(n) {
  const v = num(n);
  if (v >= 10000) return (v / 10000).toFixed(1).replace(/\.0$/, '') + 'w';
  if (v >= 1000) return (v / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
  return String(v);
}

export function debounce(fn, wait = 260) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}
