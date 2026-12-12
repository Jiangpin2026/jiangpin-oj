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
let authTab = 'password';
let pendingOtp = null; // { email|phone, verificationId, isExistingUser }
let countdownTimer = null;
let resetTimer = null;

/* 云端 auth 的报错是英文的，统一翻成能看懂的提示 */
export function friendlyAuthError(error, fallback = '操作失败，请稍后重试') {
  if (!error) return fallback;
  const code = String(error.code || error.error_code || '').toUpperCase();
  const kind = String(error.kind || '').toLowerCase();
  const msg = String(error.message || error.error_description || '');
  const low = msg.toLowerCase();

  if (code === 'PASSWORD_NOT_SET' || low.includes('password not set')) {
    return '这个账号还没有设置登录密码，请改用验证码登录，登录后在「账号安全」里设置密码';
  }
  if (code === 'INVALID_USERNAME_OR_PASSWORD' || low.includes('username or password incorrect')) {
    return '账号或密码不正确';
  }
  if (kind === 'rate-limited' || Number(error.status) === 429) return '操作太频繁，请过一会儿再试';
  if (low.includes('old password') || low.includes('sudo token')) return '旧密码不正确';
  if (low.includes('expired')) return '验证码已过期，请重新获取';
  if (kind === 'unauthenticated') return '登录状态已失效，请重新登录后再试';
  if (kind === 'network') return '网络连接失败，请检查网络后重试';
  if (low.includes('verification') || low.includes('code')) return '验证码不正确，请检查后重试';
  return msg || fallback;
}

export function isPasswordNotSet(error) {
  const code = String(error?.code || error?.error_code || '').toUpperCase();
  return code === 'PASSWORD_NOT_SET' || /password not set/i.test(String(error?.message || ''));
}

/* 密码规则：8~64 位，且字母和数字都要有 */
export function passwordProblem(pw) {
  const s = String(pw || '');
  if (!s) return '请输入密码';
  if (s.length < 8) return '密码至少 8 位';
  if (s.length > 64) return '密码最多 64 位';
  if (!/[a-zA-Z]/.test(s) || !/[0-9]/.test(s)) return '密码需要同时包含字母和数字';
  return '';
}

/* 账号输入框统一判断走邮箱还是手机号 */
function accountKind(value) {
  const v = String(value || '').trim();
  if (!v) return { error: '请填写邮箱或手机号' };
  if (v.includes('@')) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return { error: '请输入正确的邮箱地址' };
    return { kind: 'email', value: v };
  }
  if (/^1\d{10}$/.test(v.replace(/[\s-]/g, ''))) return { kind: 'phone', value: v.replace(/[\s-]/g, '') };
  return { error: '请输入正确的邮箱地址或 11 位手机号' };
}

export function openLogin() {
  pendingOtp = null;
  const body = `
    ${localMode ? `<div class="demo-tip">
      <b>演示模式</b>：本站点没有接入邮件服务，<b>不会真的发送邮件或短信</b>。
      「邮箱/手机号验证码」标签下点「获取验证码」会自动填入演示验证码，也可以自己输入任意 4 位以上数字；
      演示环境只有一个本地账号，数据保存在当前浏览器。
    </div>` : ''}
    <div class="tabs--auth">
      <button type="button" data-tab="password" class="${authTab === 'password' ? 'is-active' : ''}">账号密码</button>
      <button type="button" data-tab="email" class="${authTab === 'email' ? 'is-active' : ''}">邮箱验证码</button>
      <button type="button" data-tab="phone" class="${authTab === 'phone' ? 'is-active' : ''}">手机号验证码</button>
    </div>
    <form id="auth-form" novalidate>
      <div class="field">
        <label id="auth-label">邮箱 / 手机号</label>
        <input class="input" id="auth-account" type="text" placeholder="you@example.com 或 11 位手机号" autocomplete="username" />
      </div>
      <div class="field" id="auth-pw-field" style="margin-top:12px">
        <label>登录密码</label>
        <div class="pw-row">
          <input class="input" id="auth-password" type="password" placeholder="请输入登录密码" autocomplete="current-password" />
          <button class="pw-eye" type="button" id="auth-pw-eye" aria-label="显示密码">显示</button>
        </div>
      </div>
      <div class="field" id="auth-code-field" style="margin-top:12px" hidden>
        <label>验证码</label>
        <div class="otp-row">
          <input class="input" id="auth-code" inputmode="numeric" placeholder="6 位验证码" maxlength="8" autocomplete="one-time-code" />
          <button class="btn" type="button" id="auth-send" style="min-width:112px">获取验证码</button>
        </div>
      </div>
      <div class="field" id="auth-newpw-field" style="margin-top:12px" hidden>
        <label>设置登录密码 <span class="desc">（可选）</span></label>
        <div class="pw-row">
          <input class="input" id="auth-newpw" type="password" placeholder="8 位以上，含字母和数字" autocomplete="new-password" />
          <button class="pw-eye" type="button" id="auth-newpw-eye" aria-label="显示密码">显示</button>
        </div>
        <span class="desc">设置后下次可直接用账号密码登录；留空则继续用验证码登录。</span>
      </div>
      <div class="form-msg" id="auth-msg"></div>
      <button class="btn btn--primary btn--lg" type="submit" id="auth-submit" style="width:100%;margin-top:4px">登录</button>
    </form>
    <div class="auth-extra" id="auth-extra">
      <button class="auth-link" type="button" id="auth-forgot">忘记密码 / 首次设置密码</button>
    </div>
    <div class="divider">或</div>
    <button class="wechat-btn" id="auth-wechat">
      <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><path d="M9.2 3C5.2 3 2 5.8 2 9.1c0 1.9 1 3.6 2.7 4.7l-.7 2.1 2.4-1.2c.8.2 1.7.3 2.6.3h.7a5.3 5.3 0 01-.2-1.4c0-3.2 3-5.7 6.7-5.7h.6C16 5.1 13 3 9.2 3zM6.6 7.4c.5 0 .9.4.9.9s-.4.9-.9.9-.9-.4-.9-.9.4-.9.9-.9zm5.2 0c.5 0 .9.4.9.9s-.4.9-.9.9-.9-.4-.9-.9.4-.9.9-.9z"/><path d="M22 13.6c0-2.7-2.6-4.9-5.9-4.9s-5.9 2.2-5.9 4.9 2.6 4.9 5.9 4.9c.7 0 1.4-.1 2-.3l2 1-.6-1.7c1.5-.9 2.5-2.3 2.5-3.9zm-7.8-1c.4 0 .7.3.7.7s-.3.7-.7.7-.7-.3-.7-.7.3-.7.7-.7zm3.9 0c.4 0 .7.3.7.7s-.3.7-.7.7-.7-.3-.7-.7.3-.7.7-.7z"/></svg>
      微信扫码 / 一键登录
    </button>
    <p class="auth-foot">
      未注册的邮箱/手机号会在首次验证后自动创建账号；已设置密码的账号可以直接用「账号密码」登录。
      微信登录需在已发布的正式域名下使用。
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
      const passwordEl = modal.querySelector('#auth-password');
      const pwField = modal.querySelector('#auth-pw-field');
      const newpwEl = modal.querySelector('#auth-newpw');
      const newpwField = modal.querySelector('#auth-newpw-field');
      const codeEl = modal.querySelector('#auth-code');
      const codeField = modal.querySelector('#auth-code-field');
      const msgEl = modal.querySelector('#auth-msg');
      const sendBtn = modal.querySelector('#auth-send');
      const submitBtn = modal.querySelector('#auth-submit');
      const labelEl = modal.querySelector('#auth-label');
      const extraEl = modal.querySelector('#auth-extra');
      const formEl = modal.querySelector('#auth-form');

      const setMsg = (text, ok = false) => {
        msgEl.textContent = text || '';
        msgEl.className = 'form-msg ' + (text ? (ok ? 'form-msg--ok' : 'form-msg--err') : '');
      };

      /* 密码可见切换 */
      const bindEye = (btn, input) => {
        btn.onclick = () => {
          const show = input.type === 'password';
          input.type = show ? 'text' : 'password';
          btn.textContent = show ? '隐藏' : '显示';
          btn.setAttribute('aria-label', show ? '隐藏密码' : '显示密码');
        };
      };
      bindEye(modal.querySelector('#auth-pw-eye'), passwordEl);
      bindEye(modal.querySelector('#auth-newpw-eye'), newpwEl);

      const switchTab = (tab) => {
        authTab = tab;
        pendingOtp = null;
        setMsg('');
        /* 切换标签时重置倒计时，否则上一轮的重发冷却会卡住新标签页的按钮 */
        clearInterval(countdownTimer);
        countdownTimer = null;
        sendBtn.disabled = false;
        sendBtn.textContent = '获取验证码';
        modal.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === tab));

        const isPw = tab === 'password';
        pwField.hidden = !isPw;
        codeField.hidden = isPw;
        newpwField.hidden = true;
        extraEl.hidden = !isPw;
        submitBtn.textContent = isPw ? '登录' : '登录 / 注册';
        labelEl.textContent = isPw ? '邮箱 / 手机号' : (tab === 'email' ? '邮箱地址' : '手机号码');
        if (isPw) {
          accountEl.type = 'text';
          accountEl.placeholder = 'you@example.com 或 11 位手机号';
          accountEl.autocomplete = 'username';
        } else {
          const isEmail = tab === 'email';
          accountEl.type = isEmail ? 'email' : 'tel';
          accountEl.placeholder = isEmail ? 'you@example.com' : '请输入 11 位手机号';
          accountEl.autocomplete = isEmail ? 'email' : 'tel';
        }
        accountEl.value = '';
        codeEl.value = '';
        passwordEl.value = '';
        newpwEl.value = '';
        (isPw ? accountEl : accountEl).focus();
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
          setMsg(friendlyAuthError(error, '验证码发送失败，请稍后重试'));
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

        /* 新账号可以在这一步顺手设置密码 */
        newpwField.hidden = data.isExistingUser !== false;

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

        /* ---- 账号密码登录 ---- */
        if (authTab === 'password') {
          const who = accountKind(accountEl.value);
          if (who.error) return setMsg(who.error);
          const pw = passwordEl.value;
          if (!pw) return setMsg('请输入登录密码');

          submitBtn.disabled = true;
          submitBtn.textContent = '登录中…';
          const payload = { password: pw };
          payload[who.kind] = who.value;
          const { error } = await cloud.auth.signInWithPassword(payload);
          submitBtn.disabled = false;
          submitBtn.textContent = '登录';
          if (error) {
            setMsg(friendlyAuthError(error, '登录失败，请稍后重试'));
            /* 没设过密码：把「忘记密码」入口高亮出来，省得用户找不到下一步 */
            if (isPasswordNotSet(error)) modal.querySelector('#auth-forgot')?.classList.add('is-nudge');
            return;
          }
          close();
          toast('登录成功，欢迎回来', 'ok');
          window.dispatchEvent(new CustomEvent('codevalley:auth'));
          return;
        }

        /* ---- 邮箱 / 手机号验证码登录 ---- */
        const account = accountEl.value.trim();
        const code = codeEl.value.trim();
        if (!pendingOtp || pendingOtp.value !== account) return setMsg('请先获取当前账号的验证码');
        if (!code) return setMsg('请输入验证码');
        const newPw = newpwField.hidden ? '' : newpwEl.value;
        if (newPw) {
          const bad = passwordProblem(newPw);
          if (bad) return setMsg(bad);
        }

        submitBtn.disabled = true;
        submitBtn.textContent = '验证中…';
        const payload = {
          verificationId: pendingOtp.verificationId,
          isExistingUser: pendingOtp.isExistingUser,
          token: code,
        };
        if (pendingOtp.kind === 'email') payload.email = pendingOtp.value;
        else payload.phone = pendingOtp.value;
        /* 只在新建账号时带密码：老账号改密码走「账号安全」页，避免这里把密码覆盖掉 */
        if (newPw && pendingOtp.isExistingUser === false) payload.password = newPw;

        const { error } = await cloud.auth.verifyOtp(payload);
        submitBtn.disabled = false;
        submitBtn.textContent = '登录 / 注册';
        if (error) {
          setMsg(friendlyAuthError(error, '验证失败，请检查验证码'));
          return;
        }
        pendingOtp = null;
        close();
        toast(newPw ? '注册成功，已设置登录密码' : '登录成功，欢迎来到 Jiangpin练习站', 'ok');
        window.dispatchEvent(new CustomEvent('codevalley:auth'));
      };

      modal.querySelector('#auth-forgot').onclick = () => {
        const typed = accountEl.value.trim();
        close();
        openResetPassword({ email: typed.includes('@') ? typed : '' });
      };

      modal.querySelector('#auth-wechat').onclick = async () => {
        const { data, error } = await cloud.auth.signInWithOAuth({
          provider: 'wechat',
          redirectTo: location.origin,
        });
        if (error) {
          setMsg(friendlyAuthError(error, '微信登录暂不可用'));
          return;
        }
        location.assign(data.url);
      };

      switchTab(authTab);
      (authTab === 'password' ? accountEl : accountEl).focus();
    },
  });
  return { el: mask, close };
}

/* ==================== 忘记密码 / 首次设置密码 ==================== */
/* 走邮箱验证码：云端 resetPasswordForEmail 返回的 updateUser({ nonce, password })
 * 会校验验证码、写入新密码并自动登录。没设置过密码的账号也用它设置第一个密码。 */
export function openResetPassword({ email = '' } = {}) {
  let handle = null; // resetPasswordForEmail 的返回值，包含 updateUser
  let sentTo = '';

  const { close } = openModal({
    title: '设置 / 重置密码',
    subtitle: '用注册邮箱收一次验证码，验证后即可设置新密码',
    body: `
      ${localMode ? `<div class="demo-tip">
        <b>演示模式</b>：不会真的发邮件，点「获取验证码」后随便填 4 位以上数字即可。
      </div>` : ''}
      <div class="auth-note">没设置过密码的账号也可以用这里设置第一个密码，设置完会自动登录。</div>
      <form id="rp-form" novalidate>
        <div class="field">
          <label>注册邮箱</label>
          <input class="input" id="rp-email" type="email" value="${esc(email)}" placeholder="you@example.com" autocomplete="email" />
        </div>
        <div class="field" style="margin-top:12px">
          <label>验证码</label>
          <div class="otp-row">
            <input class="input" id="rp-code" inputmode="numeric" maxlength="8" placeholder="6 位验证码" autocomplete="one-time-code" />
            <button class="btn" type="button" id="rp-send" style="min-width:112px">获取验证码</button>
          </div>
        </div>
        <div class="field" style="margin-top:12px">
          <label>新密码</label>
          <div class="pw-row">
            <input class="input" id="rp-pw" type="password" placeholder="8 位以上，含字母和数字" autocomplete="new-password" />
            <button class="pw-eye" type="button" id="rp-eye" aria-label="显示密码">显示</button>
          </div>
          <span class="desc">至少 8 位，需要同时包含字母和数字。</span>
        </div>
        <div class="form-msg" id="rp-msg"></div>
        <button class="btn btn--primary btn--lg" type="submit" id="rp-submit" style="width:100%;margin-top:4px">设置新密码并登录</button>
      </form>`,
    onClose() {
      clearInterval(resetTimer);
      resetTimer = null;
    },
    onMount(modal) {
      const emailEl = modal.querySelector('#rp-email');
      const codeEl = modal.querySelector('#rp-code');
      const pwEl = modal.querySelector('#rp-pw');
      const msgEl = modal.querySelector('#rp-msg');
      const sendBtn = modal.querySelector('#rp-send');
      const submitBtn = modal.querySelector('#rp-submit');
      const formEl = modal.querySelector('#rp-form');

      const setMsg = (text, ok = false) => {
        msgEl.textContent = text || '';
        msgEl.className = 'form-msg ' + (text ? (ok ? 'form-msg--ok' : 'form-msg--err') : '');
      };

      modal.querySelector('#rp-eye').onclick = (e) => {
        const show = pwEl.type === 'password';
        pwEl.type = show ? 'text' : 'password';
        e.currentTarget.textContent = show ? '隐藏' : '显示';
      };

      const startCountdown = () => {
        let left = 60;
        sendBtn.disabled = true;
        sendBtn.textContent = `${left}s 后重发`;
        clearInterval(resetTimer);
        resetTimer = setInterval(() => {
          left -= 1;
          if (left <= 0) {
            clearInterval(resetTimer);
            sendBtn.disabled = false;
            sendBtn.textContent = '获取验证码';
          } else {
            sendBtn.textContent = `${left}s 后重发`;
          }
        }, 1000);
      };

      sendBtn.onclick = async () => {
        const addr = emailEl.value.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr)) return setMsg('请输入正确的邮箱地址');
        sendBtn.disabled = true;
        setMsg('正在发送验证码…', true);
        const { data, error } = await cloud.auth.resetPasswordForEmail(addr);
        if (error) {
          sendBtn.disabled = false;
          setMsg(friendlyAuthError(error, '验证码发送失败，请稍后重试'));
          return;
        }
        handle = data;
        sentTo = addr;
        if (localMode) {
          codeEl.value = '1234';
          setMsg('演示模式不会发送真实邮件，已填入验证码 1234', true);
        } else {
          setMsg('验证码已发送到邮箱，请查收（没收到请检查垃圾邮件）', true);
          codeEl.focus();
        }
        startCountdown();
      };

      formEl.onsubmit = async (e) => {
        e.preventDefault();
        const addr = emailEl.value.trim();
        if (!handle || sentTo !== addr) return setMsg('请先获取当前邮箱的验证码');
        const code = codeEl.value.trim();
        if (!code) return setMsg('请输入验证码');
        const bad = passwordProblem(pwEl.value);
        if (bad) return setMsg(bad);

        submitBtn.disabled = true;
        submitBtn.textContent = '提交中…';
        const { error } = await handle.updateUser({ nonce: code, password: pwEl.value });
        submitBtn.disabled = false;
        submitBtn.textContent = '设置新密码并登录';
        if (error) {
          setMsg(friendlyAuthError(error, '设置失败，请检查验证码后重试'));
          return;
        }
        handle = null;
        close();
        toast('密码已设置，已自动登录', 'ok');
        window.dispatchEvent(new CustomEvent('codevalley:auth'));
      };

      emailEl.focus();
    },
  });
  return { close };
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
        <a class="user-dropdown__item" href="#/security">账号安全</a>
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
