import { esc, state, isLoggedIn, avatarHtml, avatarUrlOf, levelOf, timeAgo, toast, go, num, debounce } from '../core.js';
import {
  listConversations, listThread, listNewMessages, sendMessage,
  markThreadRead, countUnread, searchUsers, getProfileByOwner, myUid,
} from '../data.js';
import { loginGate, bindLoginGate, renderUserSlot } from '../layout.js';

const POLL_MS = 4000;
let pollTimer = null;

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

/* 路由切换时停掉轮询，避免旧页面的定时器继续写已经销毁的 DOM */
function armStopOnLeave() {
  window.addEventListener('hashchange', stopPolling, { once: true });
}

const pad2 = (n) => String(n).padStart(2, '0');
function clock(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
function dayKey(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
function dayLabel(iso) {
  const key = dayKey(iso);
  const today = new Date();
  const yest = new Date(Date.now() - 86400000);
  if (key === dayKey(today)) return '今天';
  if (key === dayKey(yest)) return '昨天';
  return key;
}

function snippet(text, len = 30) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > len ? s.slice(0, len) + '…' : s;
}

/* ---------------- 会话列表 ---------------- */
function convItemHtml(c, activeId) {
  const active = String(c.peer_id) === String(activeId);
  return `<a class="conv ${active ? 'is-active' : ''}" href="#/messages/${encodeURIComponent(c.peer_id)}">
    ${avatarHtml(c.peer_name, 'avatar--sm')}
    <div class="conv__main">
      <div class="conv__top">
        <span class="conv__name">${esc(c.peer_name || '匿名同学')}</span>
        <span class="conv__time">${esc(timeAgo(c.last_at))}</span>
      </div>
      <div class="conv__bottom">
        <span class="conv__snippet">${c.last_mine ? '<i>我：</i>' : ''}${esc(snippet(c.last))}</span>
        ${c.unread ? `<span class="conv__dot">${c.unread > 99 ? '99+' : c.unread}</span>` : ''}
      </div>
    </div>
  </a>`;
}

function userItemHtml(u) {
  const lv = levelOf(u.exp);
  return `<a class="conv conv--user" href="#/messages/${encodeURIComponent(u.owner_id)}">
    ${avatarHtml(u.username, 'avatar--sm', avatarUrlOf(u))}
    <div class="conv__main">
      <div class="conv__top"><span class="conv__name">${esc(u.username || '匿名同学')}</span></div>
      <div class="conv__bottom"><span class="conv__snippet">Lv.${lv.level} ${esc(lv.title)} · 通过 ${num(u.solved)} 题</span></div>
    </div>
  </a>`;
}

/* ---------------- 消息气泡 ----------------
 * dayState 记录上一块气泡的日期，增量追加时不会重复插入「今天」这类分隔条。 */
function bubblesHtml(rows, me, peer, dayState) {
  let out = '';
  for (const m of rows) {
    const mine = String(m.from_id) === String(me);
    const dk = dayKey(m.created_at);
    if (dk && dk !== dayState.key) {
      out += `<div class="msg-day"><span>${esc(dayLabel(m.created_at))}</span></div>`;
      dayState.key = dk;
    }
    out += `<div class="msg-row ${mine ? 'msg-row--me' : ''}" data-mid="${esc(m.id)}">
      ${mine ? '' : avatarHtml(peer?.username || m.from_name, 'avatar--sm', avatarUrlOf(peer || m.from_name))}
      <div class="msg-stack">
        <div class="msg-bubble">${esc(m.content)}</div>
        <div class="msg-meta">${esc(clock(m.created_at))}${mine ? ' · 已发送' : ''}</div>
      </div>
    </div>`;
  }
  return out;
}

/* ---------------- 主渲染 ---------------- */
export async function render(root, params) {
  stopPolling();

  if (!isLoggedIn()) {
    root.innerHTML = `<div class="container" style="max-width:560px;margin-top:40px">
      ${loginGate('登录后查看私信', '私信只对对话双方可见，登录后即可和站内同学一对一交流。')}
    </div>`;
    bindLoginGate(root);
    return;
  }

  const peerId = params.get('peer') || '';
  const me = myUid();

  root.innerHTML = `
    <div class="container">
      <div class="page-head">
        <div>
          <h1>私信</h1>
          <p>一对一对话，只有你和对方能看到。反馈题目问题也可以直接私信出题人。</p>
        </div>
        <button class="btn btn--primary" id="msg-new">＋ 发起对话</button>
      </div>
      <div class="msg-layout ${peerId ? 'has-thread' : ''}">
        <aside class="msg-side">
          <div class="msg-side__head">
            <div class="msg-search">
              <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><path d="M9 3a6 6 0 104.24 10.24l3.26 3.26 1.41-1.41-3.26-3.26A6 6 0 009 3zm0 2a4 4 0 110 8 4 4 0 010-8z" fill="currentColor"/></svg>
              <input id="msg-filter" type="search" placeholder="搜索会话或站内用户" autocomplete="off" />
            </div>
          </div>
          <div class="msg-side__body" id="msg-list">
            <div style="padding:36px 0;text-align:center"><span class="spinner"></span></div>
          </div>
        </aside>
        <section class="msg-main" id="msg-main">
          <div class="msg-placeholder">
            <div class="msg-placeholder__icon">💬</div>
            <strong>还没有选择对话</strong>
            <p>从左侧挑一个会话，或者搜索同学开始新的对话。</p>
          </div>
        </section>
      </div>
    </div>`;

  const listEl = root.querySelector('#msg-list');
  const mainEl = root.querySelector('#msg-main');
  const sideEl = root.querySelector('.msg-side');
  const filterEl = root.querySelector('#msg-filter');
  let conversations = [];

  /* 窄屏下把面板高度顶到视口底部：页头高度会随标题换行变化，纯 CSS 的 calc 容易算偏 */
  const fitHeights = () => {
    if (window.innerWidth > 860) {
      mainEl.style.height = '';
      sideEl.style.height = '';
      return;
    }
    const target = peerId ? mainEl : sideEl;
    const top = target.getBoundingClientRect().top + window.scrollY;
    target.style.height = `${Math.max(380, window.innerHeight - top - 18)}px`;
  };
  const onResize = debounce(fitHeights, 160);
  window.addEventListener('resize', onResize);
  window.addEventListener('hashchange', () => window.removeEventListener('resize', onResize), { once: true });

  /* ---- 左栏 ---- */
  async function renderSide(keyword = '') {
    const kw = keyword.trim();
    if (!kw) {
      if (!conversations.length) {
        listEl.innerHTML = `<div class="empty" style="padding:34px 16px">
          <strong>还没有会话</strong>搜索同学发起第一句问候吧
        </div>`;
        return;
      }
      listEl.innerHTML = conversations.map((c) => convItemHtml(c, peerId)).join('');
      return;
    }
    const users = await searchUsers(kw, 8).catch(() => []);
    const hits = conversations.filter((c) => String(c.peer_name).toLowerCase().includes(kw.toLowerCase()));
    listEl.innerHTML = `
      ${hits.length ? `<div class="msg-group">会话</div>${hits.map((c) => convItemHtml(c, peerId)).join('')}` : ''}
      ${users.length ? `<div class="msg-group">站内用户</div>${users.map(userItemHtml).join('')}` : ''}
      ${!hits.length && !users.length ? `<div class="empty" style="padding:30px 16px"><strong>没有匹配的同学</strong>换个关键词试试</div>` : ''}`;
  }

  async function refreshSide() {
    try {
      conversations = await listConversations();
    } catch (e) {
      conversations = [];
      listEl.innerHTML = `<div class="empty" style="padding:30px 16px"><strong>会话加载失败</strong>${esc(e.message || '')}</div>`;
      return;
    }
    await renderSide(filterEl.value);
  }

  filterEl.addEventListener('input', debounce(() => { renderSide(filterEl.value); }, 260));

  root.querySelector('#msg-new').addEventListener('click', () => {
    filterEl.value = '';
    renderSide('');
    filterEl.focus();
    filterEl.placeholder = '输入昵称搜索站内用户';
    toast('输入昵称即可搜索站内同学');
  });

  await refreshSide();
  fitHeights();

  if (!peerId) {
    return; // 没有选中对话，左栏就够了
  }
  if (String(peerId) === String(me)) {
    mainEl.innerHTML = `<div class="msg-placeholder"><div class="msg-placeholder__icon">🙃</div><strong>不能和自己私信</strong><p>换一位同学聊聊吧。</p></div>`;
    return;
  }

  /* ---- 右栏 ---- */
  mainEl.innerHTML = `<div style="padding:60px 0;text-align:center"><span class="spinner"></span></div>`;

  const peerProfile = await getProfileByOwner(peerId).catch(() => null);
  const conv = conversations.find((c) => String(c.peer_id) === String(peerId));
  const peerName = peerProfile?.username || conv?.peer_name || '匿名同学';

  let rows = [];
  let loadError = '';
  try {
    rows = await listThread(peerId, 200);
  } catch (e) {
    loadError = e.message || '对话加载失败';
  }
  const dayState = { key: '' };

  mainEl.innerHTML = `
    <div class="msg-thread">
      <header class="msg-thread__head">
        <button class="msg-back" id="msg-back" aria-label="返回会话列表">←</button>
        <a class="msg-peer" href="#/user/${encodeURIComponent(peerId)}">
          ${avatarHtml(peerName, '', avatarUrlOf(peerProfile || peerName))}
          <span>
            <b class="msg-peer__name">${esc(peerName)}</b>
            <em class="msg-peer__sub">${peerProfile ? `Lv.${levelOf(peerProfile.exp).level} · 通过 ${num(peerProfile.solved)} 题` : '站内用户'}</em>
          </span>
        </a>
        <a class="btn btn--ghost btn--sm" href="#/user/${encodeURIComponent(peerId)}">查看主页</a>
      </header>
      <div class="msg-thread__body" id="msg-body">
        ${loadError
          ? `<div class="empty"><strong>${esc(loadError)}</strong>稍后刷新页面重试</div>`
          : rows.length
            ? bubblesHtml(rows, me, peerProfile, dayState)
            : `<div class="empty" style="padding:70px 20px"><strong>还没有聊过</strong>发送第一句话，打个招呼吧</div>`}
      </div>
      <form class="msg-compose" id="msg-form">
        <textarea id="msg-text" rows="1" maxlength="1000" placeholder="${window.innerWidth <= 860 ? '说点什么…' : '说点什么…（Enter 发送，Shift + Enter 换行）'}"></textarea>
        <button class="btn btn--primary" type="submit" id="msg-send">发送</button>
      </form>
      <div class="msg-hint">私信内容仅对话双方可见，请勿发送隐私信息骚扰他人。</div>
    </div>`;

  const bodyEl = mainEl.querySelector('#msg-body');
  const formEl = mainEl.querySelector('#msg-form');
  const textEl = mainEl.querySelector('#msg-text');
  const sendBtn = mainEl.querySelector('#msg-send');
  let lastId = rows.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0);

  const scrollBottom = (smooth = false) => {
    bodyEl.scrollTo({ top: bodyEl.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  };
  const nearBottom = () => bodyEl.scrollHeight - bodyEl.scrollTop - bodyEl.clientHeight < 90;
  scrollBottom();
  fitHeights();

  /* 进入会话即把对方发来的未读标记为已读 */
  try {
    const changed = await markThreadRead(peerId);
    if (changed) {
      state.unread = await countUnread();
      renderUserSlot();
      conversations = conversations.map((c) => (String(c.peer_id) === String(peerId) ? { ...c, unread: 0 } : c));
      renderSide(filterEl.value);
    }
  } catch (_) { /* 标记已读失败不影响聊天 */ }

  mainEl.querySelector('#msg-back').addEventListener('click', () => go('/messages'));

  const autoGrow = () => {
    textEl.style.height = 'auto';
    textEl.style.height = `${Math.min(textEl.scrollHeight, 132)}px`;
  };
  textEl.addEventListener('input', autoGrow);

  async function submit() {
    const text = textEl.value.trim();
    if (!text) return;
    sendBtn.disabled = true;
    sendBtn.textContent = '发送中…';
    try {
      const row = await sendMessage(peerProfile || { owner_id: peerId, username: peerName }, text);
      textEl.value = '';
      autoGrow();
      if (row) {
        lastId = Math.max(lastId, Number(row.id) || 0);
        if (!rows.length) bodyEl.innerHTML = '';
        bodyEl.insertAdjacentHTML('beforeend', bubblesHtml([row], me, peerProfile, dayState));
        rows.push(row);
      }
      scrollBottom(true);
      refreshSide();
    } catch (e) {
      toast(e.message || '发送失败', 'err');
    } finally {
      sendBtn.disabled = false;
      sendBtn.textContent = '发送';
      textEl.focus();
    }
  }

  formEl.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  textEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      submit();
    }
  });
  textEl.focus({ preventScroll: true });

  /* 轮询新消息：只拉增量，避免整段重绘把正在输入的内容弄丢 */
  armStopOnLeave();
  pollTimer = setInterval(async () => {
    if (!document.body.contains(bodyEl)) { stopPolling(); return; }
    try {
      const fresh = await listNewMessages(peerId, lastId);
      if (!fresh.length) return;
      const stick = nearBottom();
      lastId = fresh.reduce((m, r) => Math.max(m, Number(r.id) || 0), lastId);
      bodyEl.insertAdjacentHTML('beforeend', bubblesHtml(fresh, me, peerProfile, dayState));
      if (stick) scrollBottom(true);
      await markThreadRead(peerId);
      state.unread = await countUnread();
      renderUserSlot();
      refreshSide();
    } catch (_) { /* 网络抖动忽略，下一轮继续 */ }
  }, POLL_MS);
}
