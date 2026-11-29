import { cloud, state, esc, toast, avatarHtml, avatarUrlOf, levelOf, go, isLoggedIn, displayName, isAdmin, localMode } from './core.js';
import { getSettings, countUnread } from './data.js';

/* ==================== 弹窗 ==================== */
export function openModal({ title, subtitle = '', body, wide = false, onMount, onClose }) {
  const root = document.getElementById('modal-root');
  const mask = document.createElement('div');
  mask.className = 'modal-mask';
  mask.innerHTML = `
    <div class="modal ${wide ? 'modal--wide' : ''}" role="dialog" aria-modal="true">
      <div class="modal__head">
        <div>
          <h3 class="modal__title">${esc(title)}</h3>
          ${subtitle ? `<p class="modal__sub">${esc(subtitle)}</p>` : ''}
        </div>
        <button class="modal__close" aria-label="关闭">×</button>
      </div>
      <div class="modal__body">${body}</div>
    </div>`;
  root.appendChild(mask);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    mask.remove();
    document.removeEventListener('keydown', onKey);
    if (onClose) {
      try { onClose(); } catch (_) { /* 关闭钩子里的异常不该影响关窗 */ }
    }
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  mask.addEventListener('click', (e) => { if (e.target === mask) close(); });
  mask.querySelector('.modal__close').addEventListener('click', close);
  if (onMount) onMount(mask.querySelector('.modal'), close);
  return { el: mask, close };
}

export function confirmDialog(title, message, confirmText = '确定') {
  return new Promise((resolve) => {
    const { close } = openModal({
      title,
      body: `
        <p style="margin:0 0 18px;color:var(--text-2);font-size:13.5px;line-height:1.7">${esc(message)}</p>
        <div style="display:flex;gap:10px;justify-content:flex-end">
          <button class="btn" data-act="cancel">取消</button>
          <button class="btn btn--primary" data-act="ok">${esc(confirmText)}</button>
        </div>`,
      onMount(el, close) {
        el.querySelector('[data-act="cancel"]').onclick = () => { close(); resolve(false); };
        el.querySelector('[data-act="ok"]').onclick = () => { close(); resolve(true); };
      },
    });
    return close;
  });
}

/* ==================== 登录 ==================== */
let authTab = 'email';
let pendingOtp = null; // { email|phone, verificationId, isExistingUser }
let countdownTimer = null;

export function openLogin() {
  pendingOtp = null;
  const body = `
    ${localMode ? `<div class="demo-tip">
      <b>演示模式</b>：本站点没有接入邮件服务，<b>不会真的发送邮件或短信</b>。
      点「获取验证码」会自动填入演示验证码，也可以自己输入任意 4 位以上数字；
      演示环境只有一个本地账号，数据保存在当前浏览器。
    </div>` : ''}
    <div class="tabs--auth">
      <button data-tab="email" class="${authTab === 'email' ? 'is-active' : ''}">邮箱验证码</button>
      <button data-tab="phone" class="${authTab === 'phone' ? 'is-active' : ''}">手机号验证码</button>
    </div>
    <form id="auth-form" novalidate>
      <div class="field">
        <label id="auth-label">${authTab === 'email' ? '邮箱地址' : '手机号码'}</label>
        <input class="input" id="auth-account" type="${authTab === 'email' ? 'email' : 'tel'}"
          placeholder="${authTab === 'email' ? 'you@example.com' : '请输入 11 位手机号'}" autocomplete="username" />
      </div>
      <div class="field" style="margin-top:12px">
        <label>验证码</label>
        <div class="otp-row">
          <input class="input" id="auth-code" inputmode="numeric" placeholder="6 位验证码" maxlength="8" autocomplete="one-time-code" />
          <button class="btn" type="button" id="auth-send" style="min-width:112px">获取验证码</button>
        </div>
      </div>
      <div class="form-msg" id="auth-msg"></div>
      <button class="btn btn--primary btn--lg" type="submit" id="auth-submit" style="width:100%;margin-top:4px">登录 / 注册</button>
    </form>
    <div class="divider">或</div>
    <button class="wechat-btn" id="auth-wechat">
      <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><path d="M9.2 3C5.2 3 2 5.8 2 9.1c0 1.9 1 3.6 2.7 4.7l-.7 2.1 2.4-1.2c.8.2 1.7.3 2.6.3h.7a5.3 5.3 0 01-.2-1.4c0-3.2 3-5.7 6.7-5.7h.6C16 5.1 13 3 9.2 3zM6.6 7.4c.5 0 .9.4.9.9s-.4.9-.9.9-.9-.4-.9-.9.4-.9.9-.9zm5.2 0c.5 0 .9.4.9.9s-.4.9-.9.9-.9-.4-.9-.9.4-.9.9-.9z"/><path d="M22 13.6c0-2.7-2.6-4.9-5.9-4.9s-5.9 2.2-5.9 4.9 2.6 4.9 5.9 4.9c.7 0 1.4-.1 2-.3l2 1-.6-1.7c1.5-.9 2.5-2.3 2.5-3.9zm-7.8-1c.4 0 .7.3.7.7s-.3.7-.7.7-.7-.3-.7-.7.3-.7.7-.7zm3.9 0c.4 0 .7.3.7.7s-.3.7-.7.7-.7-.3-.7-.7.3-.7.7-.7z"/></svg>
      微信扫码 / 一键登录
    </button>
    <p style="font-size:11.5px;color:var(--muted);margin:14px 0 0;line-height:1.7">
      未注册的账号会在首次验证后自动创建。微信登录需在已发布的正式域名下使用。
    </p>`;

  const { el: mask, close } = openModal({
    title: '登录 Jiangpin练习站',
    subtitle: '登录后即可打卡、提交代码、参加比赛',
    body,
    onClose() {
      /* 关窗时停掉倒计时，避免定时器在后台空转 */
      clearInterval(countdownTimer);
      countdownTimer = null;
    },
    onMount(modal) {
      const accountEl = modal.querySelector('#auth-account');
      const codeEl = modal.querySelector('#auth-code');
      const msgEl = modal.querySelector('#auth-msg');
      const sendBtn = modal.querySelector('#auth-send');
      const submitBtn = modal.querySelector('#auth-submit');
      const labelEl = modal.querySelector('#auth-label');
      const formEl = modal.querySelector('#auth-form');

      const setMsg = (text, ok = false) => {
        msgEl.textContent = text || '';
        msgEl.className = 'form-msg ' + (text ? (ok ? 'form-msg--ok' : 'form-msg--err') : '');
      };

      const switchTab = (tab) => {
        authTab = tab;
        pendingOtp = null;
        setMsg('');
        /* 切换邮箱/手机号时重置倒计时，否则上一轮的重发冷却会卡住新标签页的按钮 */
        clearInterval(countdownTimer);
        sendBtn.disabled = false;
        sendBtn.textContent = '获取验证码';
        modal.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === tab));
        const isEmail = tab === 'email';
        labelEl.textContent = isEmail ? '邮箱地址' : '手机号码';
        accountEl.type = isEmail ? 'email' : 'tel';
        accountEl.placeholder = isEmail ? 'you@example.com' : '请输入 11 位手机号';
        accountEl.value = '';
        codeEl.value = '';
      };

      modal.querySelectorAll('[data-tab]').forEach((b) => {
        b.onclick = () => switchTab(b.dataset.tab);
      });

      const startCountdown = () => {
        let left = 60;
        sendBtn.disabled = true;
        sendBtn.textContent = `${left}s 后重发`;
        clearInterval(countdownTimer);
        countdownTimer = setInterval(() => {
          left -= 1;
          if (left <= 0) {
            clearInterval(countdownTimer);
            sendBtn.disabled = false;
            sendBtn.textContent = '获取验证码';
          } else {
            sendBtn.textContent = `${left}s 后重发`;
          }
        }, 1000);
      };

      sendBtn.onclick = async () => {
        const account = accountEl.value.trim();
        if (!account) return setMsg(authTab === 'email' ? '请输入邮箱地址' : '请输入手机号');
        if (authTab === 'phone' && !/^1\d{10}$/.test(account)) return setMsg('请输入正确的 11 位手机号');
        if (authTab === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(account)) return setMsg('请输入正确的邮箱地址');

        sendBtn.disabled = true;
        setMsg('正在发送验证码…', true);
        const payload = authTab === 'email' ? { email: account } : { phone: account };
        const { data, error } = await cloud.auth.sendOtp(payload);
        if (error) {
          sendBtn.disabled = false;
          setMsg(error.message || '验证码发送失败，请稍后重试');
          return;
        }
        /* 站点关闭注册后，不允许新账号走完登录流程（老用户仍可正常登录） */
        if (data.isExistingUser === false) {
          const s = await getSettings().catch(() => null);
          if (s && s.allow_register === false) {
            sendBtn.disabled = false;
            setMsg('本站暂未开放注册，请联系管理员开通账号');
            return;
          }
        }
        pendingOtp = {
          value: account,
          verificationId: data.verificationId,
          isExistingUser: data.isExistingUser,
          kind: authTab,
        };

        /* 演示模式不会真的发信：直接给出验证码并说清楚，避免用户去邮箱干等 */
        if (localMode) {
          codeEl.value = '1234';
          setMsg('演示模式不会发送真实邮件，已填入验证码 1234，点「登录 / 注册」即可', true);
          startCountdown();
          return;
        }

        setMsg('验证码已发送，请查收（没收到请检查垃圾邮件，或改用手机号验证）', true);
        startCountdown();
        codeEl.focus();
      };

      formEl.onsubmit = async (e) => {
        e.preventDefault();
        const account = accountEl.value.trim();
        const code = codeEl.value.trim();
        if (!pendingOtp || pendingOtp.value !== account) return setMsg('请先获取当前账号的验证码');
        if (!code) return setMsg('请输入验证码');

        submitBtn.disabled = true;
        submitBtn.textContent = '验证中…';
        const payload = {
          verificationId: pendingOtp.verificationId,
          isExistingUser: pendingOtp.isExistingUser,
          token: code,
        };
        if (pendingOtp.kind === 'email') payload.email = pendingOtp.value;
        else payload.phone = pendingOtp.value;

        const { error } = await cloud.auth.verifyOtp(payload);
        submitBtn.disabled = false;
        submitBtn.textContent = '登录 / 注册';
        if (error) {
          setMsg(error.message || '验证失败，请检查验证码');
          return;
        }
        pendingOtp = null;
        close();
        toast('登录成功，欢迎来到 Jiangpin练习站', 'ok');
        window.dispatchEvent(new CustomEvent('codevalley:auth'));
      };

      modal.querySelector('#auth-wechat').onclick = async () => {
        const { data, error } = await cloud.auth.signInWithOAuth({
          provider: 'wechat',
          redirectTo: location.origin,
        });
        if (error) {
          setMsg(error.message || '微信登录暂不可用');
          return;
        }
        location.assign(data.url);
      };

      accountEl.focus();
    },
  });
  return { el: mask, close };
}

/* ==================== 站点名称 ==================== */
/* 后台「站点设置」里的名称要真正生效：顶栏、页脚、浏览器标题都同步 */
export function applySiteName(name) {
  const n = String(name || '').trim() || 'Jiangpin练习站';
  state.siteName = n;
  const brand = document.querySelector('.brand__text');
  if (brand) brand.textContent = n;
  const footName = document.querySelector('.footer strong');
  if (footName) footName.textContent = n;
  const copy = document.querySelector('.footer__copy');
  if (copy) copy.textContent = `© 2026 ${n} · 在线评测为 C++17 真实编译运行（g++）`;
  return n;
}

/* ==================== 顶栏 ==================== */
export function renderUserSlot() {
  const slot = document.getElementById('user-slot');
  if (!slot) return;
  if (!isLoggedIn()) {
    slot.innerHTML = `<button class="btn-login" id="btn-open-login">登录</button>`;
    slot.querySelector('#btn-open-login').onclick = () => openLogin();
    return;
  }
  const name = displayName(state.session?.user, state.profile);
  const lv = levelOf(state.profile?.exp);
  const admin = isAdmin();
  const unread = Math.max(0, Number(state.unread) || 0);
  slot.innerHTML = `
    <div class="user-menu">
      <button class="user-chip" id="user-chip">
        <span class="user-chip__avatar">
          ${avatarHtml(name, '', avatarUrlOf(state.profile))}
          ${unread ? '<i class="user-chip__dot"></i>' : ''}
        </span>
        <span class="user-chip__name">${esc(name)}</span>
        <span class="user-chip__lv">Lv.${lv.level}</span>
        ${admin ? '<span class="user-chip__role">管理员</span>' : ''}
      </button>
      <div class="user-dropdown" id="user-dropdown">
        <a class="user-dropdown__item" href="#/user/me">个人主页</a>
        <a class="user-dropdown__item" href="#/submissions?mine=1">我的提交</a>
        <a class="user-dropdown__item" href="#/messages">私信${unread ? `<span class="dd-badge">${unread > 99 ? '99+' : unread}</span>` : ''}</a>
        <a class="user-dropdown__item" href="#/create">创建题目</a>
        ${admin ? '<div class="user-dropdown__sep"></div><a class="user-dropdown__item user-dropdown__item--admin" href="#/admin">管理后台</a>' : ''}
        ${localMode ? '<div class="user-dropdown__sep"></div><div class="user-dropdown__hint">本地演示模式 · 数据仅存本机</div>' : ''}
        <div class="user-dropdown__sep"></div>
        <button class="user-dropdown__item user-dropdown__item--danger" id="btn-signout">退出登录</button>
      </div>
    </div>`;
  const chip = slot.querySelector('#user-chip');
  const dropdown = slot.querySelector('#user-dropdown');
  chip.onclick = (e) => {
    e.stopPropagation();
    dropdown.classList.toggle('is-open');
  };
  document.addEventListener('click', () => dropdown.classList.remove('is-open'), { once: true });
  slot.querySelector('#btn-signout').onclick = async () => {
    await cloud.auth.signOut();
    state.session = null;
    state.profile = null;
    state.solvedIds = null;
    state.unread = 0;
    toast('已退出登录');
    window.dispatchEvent(new CustomEvent('codevalley:auth'));
  };
}

/* 未读数刷新：发完私信或读完消息后调用，顶栏红点会立刻更新 */
export async function refreshUnread() {
  if (!isLoggedIn()) {
    if (state.unread) {
      state.unread = 0;
      renderUserSlot();
    }
    return 0;
  }
  const next = await countUnread().catch(() => Number(state.unread) || 0);
  if (next !== Number(state.unread)) {
    state.unread = next;
    renderUserSlot();
  }
  return next;
}

export function mountChrome() {
  document.getElementById('mobile-menu')?.addEventListener('click', () => {
    document.getElementById('nav')?.classList.toggle('is-open');
  });
  document.getElementById('global-search')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const kw = document.getElementById('global-search-input').value.trim();
    go(kw ? `/search?q=${encodeURIComponent(kw)}` : '/search');
  });
  document.getElementById('nav')?.addEventListener('click', () => {
    document.getElementById('nav')?.classList.remove('is-open');
  });
}

export function markNav(active) {
  document.querySelectorAll('#nav a[data-nav]').forEach((a) => {
    a.classList.toggle('is-active', a.dataset.nav === active);
  });
}

/* 页面骨架 / 加载态 */
export function loadingBlock(text = '正在加载…') {
  return `<div class="container" style="padding:70px 0;text-align:center;color:var(--muted)">
    <span class="spinner"></span>
    <p style="margin-top:12px;font-size:13px">${esc(text)}</p>
  </div>`;
}

export function errorBlock(message, retryHash = '') {
  return `<div class="container" style="padding:60px 0;text-align:center">
    <p style="color:var(--text-2);font-size:14px;margin:0 0 16px">${esc(message || '出了点问题')}</p>
    <button class="btn" onclick="${retryHash ? `location.hash='${retryHash}';location.reload()` : 'location.reload()'}">重新加载</button>
  </div>`;
}

/* 未登录引导 */
export function loginGate(title, desc) {
  return `<div class="card card--pad" style="text-align:center;padding:44px 24px">
    <div style="font-size:30px;margin-bottom:10px">🔒</div>
    <h3 style="margin:0 0 6px;font-size:16px">${esc(title)}</h3>
    <p style="margin:0 0 18px;color:var(--muted);font-size:13px">${esc(desc)}</p>
    <button class="btn btn--primary" id="gate-login">登录后继续</button>
  </div>`;
}

export function bindLoginGate(root) {
  root.querySelector('#gate-login')?.addEventListener('click', () => openLogin());
}
