import { cloud, state, loadSession, isLoggedIn, localMode } from './core.js';
import { ensureProfile, getSolvedIds, getSettings, loadAvatarIndex, countUnread } from './data.js';
import { mountChrome, renderUserSlot, markNav, applySiteName, refreshUnread } from './layout.js';
import * as home from './pages/home.js';
import * as problems from './pages/problems.js';
import * as problem from './pages/problem.js';
import * as create from './pages/create.js';
import * as contests from './pages/contests.js';
import * as contest from './pages/contest.js';
import * as submissions from './pages/submissions.js';
import * as rank from './pages/rank.js';
import * as user from './pages/user.js';
import * as admin from './pages/admin.js';
import * as training from './pages/training.js';
import * as search from './pages/search.js';
import * as submission from './pages/submission.js';
import * as messages from './pages/messages.js';
import * as security from './pages/security.js';

const ROUTES = [
  { re: /^\/?$/, page: home, nav: 'home', title: '首页' },
  { re: /^\/problems$/, page: problems, nav: 'problems', title: '题库' },
  { re: /^\/problem\/([^/]+)$/, page: problem, nav: 'problems', key: 'id', title: '题目' },
  { re: /^\/create$/, page: create, nav: 'problems', title: '创建题目' },
  { re: /^\/training$/, page: training, nav: 'training', title: '题单' },
  { re: /^\/training\/([^/]+)$/, page: training, nav: 'training', key: 'id', title: '题单详情' },
  { re: /^\/contests$/, page: contests, nav: 'contests', title: '比赛' },
  { re: /^\/contest\/([^/]+)$/, page: contest, nav: 'contests', key: 'id', title: '比赛详情' },
  { re: /^\/submissions$/, page: submissions, nav: 'submissions', title: '评测记录' },
  { re: /^\/submission\/([^/]+)$/, page: submission, nav: 'submissions', key: 'id', title: '提交详情' },
  { re: /^\/rank$/, page: rank, nav: 'rank', title: '排行榜' },
  { re: /^\/messages$/, page: messages, nav: '', title: '私信' },
  { re: /^\/messages\/([^/]+)$/, page: messages, nav: '', key: 'peer', title: '私信' },
  { re: /^\/security$/, page: security, nav: '', title: '账号安全' },
  { re: /^\/search$/, page: search, nav: '', title: '搜索' },
  { re: /^\/admin$/, page: admin, nav: '', title: '管理后台' },
  { re: /^\/user\/([^/]+)$/, page: user, nav: 'rank', key: 'owner', title: '个人主页' },
];

/* 本地预览提示条 */
function mountLocalBanner() {
  if (!localMode) return;
  if (sessionStorage.getItem('codevalley.banner') === 'off') return;
  const bar = document.createElement('div');
  bar.className = 'local-banner';
  bar.innerHTML = `<span class="local-banner__dot"></span>
    <span>本地演示模式 · 数据保存在此浏览器，不会影响线上站点</span>
    <button class="local-banner__close" aria-label="关闭">×</button>`;
  document.querySelector('.topbar').after(bar);
  bar.querySelector('.local-banner__close').onclick = () => {
    bar.remove();
    sessionStorage.setItem('codevalley.banner', 'off');
  };
}

const appEl = document.getElementById('app');
let renderToken = 0;

function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs = ''] = raw.split('?');
  return { path: path || '/', query: new URLSearchParams(qs) };
}

async function renderRoute() {
  const { path, query } = parseHash();
  const route = ROUTES.find((r) => r.re.test(path));
  const token = ++renderToken;

  if (!route) {
    appEl.innerHTML = `<div class="container"><div class="notfound">
      <b>404</b>
      <p style="color:var(--muted)">页面走丢了</p>
      <a class="btn btn--primary" href="#/">回到首页</a>
    </div></div>`;
    markNav('');
    return;
  }

  const params = new URLSearchParams(query);
  const m = path.match(route.re);
  if (route.key && m) params.set(route.key, decodeURIComponent(m[1]));

  markNav(route.nav);
  document.title = `${route.title} · ${state.siteName}`;
  window.scrollTo({ top: 0 });

  try {
    await route.page.render(appEl, params);
    if (token !== renderToken) return; // 已被新的路由取代
  } catch (e) {
    console.error('[Jiangpin] 页面渲染失败', e);
    appEl.innerHTML = `<div class="container" style="padding:60px 0;text-align:center">
      <p style="color:var(--text-2)">页面加载失败：${String(e.message || e).replace(/</g, '&lt;')}</p>
      <button class="btn" onclick="location.reload()">重新加载</button>
    </div>`;
  }
}

/* 登录态回调处理（微信 / WorkBuddy 授权返回） */
async function restoreAuth() {
  const url = new URL(location.href);
  if (!url.searchParams.has('code') && !url.searchParams.has('error')) return null;

  const provider = url.searchParams.get('provider');
  if (provider !== 'wechat' && provider !== 'workbuddy') return null;

  const handler = provider === 'wechat' ? cloud.auth.handleWechatWebCallback : cloud.auth.handleWorkBuddyCallback;
  if (typeof handler !== 'function') {
    console.error('[Jiangpin] 当前 SDK 不支持该登录回调');
    return null;
  }
  try {
    const { data, error } = await handler.call(cloud.auth);
    if (error) {
      console.error('[Jiangpin] 登录回调失败', error.message);
    }
    for (const key of ['code', 'state', 'provider']) url.searchParams.delete(key);
    history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    return data || null;
  } catch (e) {
    console.error('[Jiangpin] 登录回调异常', e.message);
    return null;
  }
}

async function refreshState() {
  await loadSession();
  if (isLoggedIn()) {
    await ensureProfile().catch((e) => console.warn('[Jiangpin] 资料初始化失败', e.message));
    await getSolvedIds(true).catch(() => null);
  } else {
    state.profile = null;
    state.solvedIds = null;
  }
  /* 头像索引要在渲染顶栏之前就绪，否则会先闪一下字母头像 */
  await loadAvatarIndex().catch((e) => console.warn('[Jiangpin] 头像加载失败', e.message));
  state.unread = isLoggedIn() ? await countUnread().catch(() => 0) : 0;
  renderUserSlot();
}

async function boot() {
  mountChrome();
  mountLocalBanner();
  renderUserSlot();

  await restoreAuth();
  await refreshState();
  /* 先把站点级设置（判题服务地址、站点名称等）同步到运行配置，再渲染页面 */
  const settings = await getSettings().catch((e) => { console.warn('[Jiangpin] 站点设置读取失败', e.message); return null; });
  if (settings?.site_name) applySiteName(settings.site_name);
  await renderRoute();

  window.addEventListener('hashchange', renderRoute);

  window.addEventListener('codevalley:auth', async () => {
    await refreshState();
    await renderRoute();
  });

  /* 停在站内其它页面时也能收到私信提醒：每 60 秒查一次未读数（只在变化时重绘顶栏） */
  setInterval(() => {
    if (isLoggedIn()) refreshUnread().catch(() => null);
  }, 60000);
}

boot();
