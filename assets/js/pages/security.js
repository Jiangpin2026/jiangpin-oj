import { cloud, state, esc, toast, avatarHtml, avatarUrlOf, displayName, levelOf, num, isLoggedIn, go } from '../core.js';
import {
  loginGate,
  bindLoginGate,
  openLogin,
  openResetPassword,
  friendlyAuthError,
  passwordProblem,
  isPasswordNotSet,
} from '../layout.js';

/* 账号标识：优先取云端会话里的邮箱/手机号，其次看资料里有没有留 */
function accountOf() {
  const u = state.session?.user || {};
  const raw = String(u.email || u.phone || u.raw?.email || u.raw?.phone_number || '');
  return raw.trim();
}

function maskAccount(account) {
  const a = String(account || '');
  if (!a) return '未绑定';
  if (a.includes('@')) {
    const [name, domain] = a.split('@');
    const keep = name.slice(0, Math.min(2, name.length));
    return `${keep}${'*'.repeat(Math.max(1, name.length - keep.length))}@${domain}`;
  }
  if (/^1\d{10}$/.test(a)) return `${a.slice(0, 3)}****${a.slice(7)}`;
  return a;
}

function strengthOf(pw) {
  const s = String(pw || '');
  if (!s) return { level: 0, label: '未填写', cls: '' };
  let score = 0;
  if (s.length >= 8) score += 1;
  if (s.length >= 12) score += 1;
  if (/[a-z]/.test(s) && /[A-Z]/.test(s)) score += 1;
  if (/\d/.test(s)) score += 1;
  if (/[^a-zA-Z0-9]/.test(s)) score += 1;
  if (score <= 1) return { level: 1, label: '偏弱', cls: 'is-weak' };
  if (score <= 3) return { level: 2, label: '一般', cls: 'is-mid' };
  return { level: 3, label: '较强', cls: 'is-strong' };
}

export async function render(root, params) {
  if (!isLoggedIn()) {
    root.innerHTML = `<div class="container" style="max-width:560px;margin-top:40px">${loginGate(
      '登录后管理账号安全',
      '设置登录密码后，以后不用等验证码也能直接登录。'
    )}</div>`;
    bindLoginGate(root);
    return;
  }

  const name = displayName(state.session?.user, state.profile);
  const lv = levelOf(state.profile?.exp);
  const account = accountOf();
  const masked = maskAccount(account);
  const kind = account.includes('@')
    ? '邮箱账号'
    : /^1\d{10}$/.test(account)
      ? '手机号账号'
      : (account ? '账号' : '未绑定');
  const localNote = state.session?.user?.id === 'local-user';

  root.innerHTML = `
    <div class="container" style="max-width:820px">
      <div class="page-head">
        <div>
          <h1>账号安全</h1>
          <p>管理登录方式与密码。设置密码后，可以用「账号密码」直接登录，不必每次等验证码。</p>
        </div>
      </div>

      <div class="card card--pad sec-card">
        <div class="sec-account">
          ${avatarHtml(name, 'avatar--lg', avatarUrlOf(state.profile))}
          <div class="sec-account__main">
            <h2>${esc(name)} <span class="pill pill--blue">Lv.${lv.level}</span></h2>
            <div class="sec-account__meta">
              <span><b>账号</b>${esc(masked)}</span>
              <span><b>类型</b>${esc(kind)}</span>
              <span><b>经验</b>${num(state.profile?.exp)}</span>
            </div>
          </div>
          <a class="btn" href="#/user/me">个人主页</a>
        </div>
        <p class="sec-hint">${localNote
          ? '当前是本地演示模式，密码以哈希形式保存在此浏览器，仅用于演示流程。'
          : '密码由云端账号服务保存，站点数据库里不存明文密码。'}</p>
      </div>

      <div class="card card--pad sec-card">
        <div class="sec-head">
          <h2>${'修改密码'}</h2>
          <p>知道当前密码时，直接在这里换一个新的；还没设置过密码或忘了旧密码，点下面的「忘了旧密码」，用邮箱验证码设置。</p>
        </div>
        <form id="pw-form" novalidate autocomplete="off">
          <div class="field">
            <label>当前密码</label>
            <div class="pw-row">
              <input class="input" id="pw-old" type="password" placeholder="当前正在使用的密码" autocomplete="current-password" />
              <button class="pw-eye" type="button" data-eye="pw-old">显示</button>
            </div>
          </div>
          <div class="field" style="margin-top:14px">
            <label>新密码</label>
            <div class="pw-row">
              <input class="input" id="pw-new" type="password" placeholder="8 位以上，含字母和数字" autocomplete="new-password" />
              <button class="pw-eye" type="button" data-eye="pw-new">显示</button>
            </div>
            <div class="pw-meter" id="pw-meter"><i></i><i></i><i></i><span>未填写</span></div>
          </div>
          <div class="field" style="margin-top:14px">
            <label>确认新密码</label>
            <div class="pw-row">
              <input class="input" id="pw-confirm" type="password" placeholder="再输一次新密码" autocomplete="new-password" />
              <button class="pw-eye" type="button" data-eye="pw-confirm">显示</button>
            </div>
          </div>
          <div class="form-msg" id="pw-msg"></div>
          <div class="sec-actions">
            <button class="btn btn--primary" type="submit" id="pw-submit">保存新密码</button>
            <button class="btn btn--ghost" type="button" id="pw-forgot">忘了旧密码？用邮箱验证码设置</button>
          </div>
        </form>
      </div>

      <div class="card card--pad sec-card">
        <div class="sec-head">
          <h2>登录与设备</h2>
          <p>在公共电脑上用完记得退出登录，退出后需要重新登录才能提交代码。</p>
        </div>
        <div class="sec-actions">
          <button class="btn" id="sec-signout">退出登录</button>
          <button class="btn btn--ghost" id="sec-switch">换一个账号登录</button>
        </div>
      </div>
    </div>`;

  const msgEl = root.querySelector('#pw-msg');
  const setMsg = (text, ok = false) => {
    msgEl.textContent = text || '';
    msgEl.className = 'form-msg ' + (text ? (ok ? 'form-msg--ok' : 'form-msg--err') : '');
  };

  /* 密码可见切换 */
  root.querySelectorAll('[data-eye]').forEach((btn) => {
    btn.onclick = () => {
      const input = root.querySelector(`#${btn.dataset.eye}`);
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.textContent = show ? '隐藏' : '显示';
    };
  });

  /* 强度提示 */
  const meterEl = root.querySelector('#pw-meter');
  const oldEl = root.querySelector('#pw-old');
  const newEl = root.querySelector('#pw-new');
  const confirmEl = root.querySelector('#pw-confirm');
  const paintMeter = () => {
    const s = strengthOf(newEl.value);
    meterEl.className = `pw-meter ${s.cls}`;
    meterEl.querySelectorAll('i').forEach((bar, i) => bar.classList.toggle('is-on', i < s.level));
    meterEl.querySelector('span').textContent = newEl.value ? `强度：${s.label}` : '未填写';
  };
  newEl.addEventListener('input', paintMeter);

  const submitBtn = root.querySelector('#pw-submit');
  root.querySelector('#pw-form').onsubmit = async (e) => {
    e.preventDefault();
    const oldPw = oldEl.value;
    const newPw = newEl.value;
    const confirmPw = confirmEl.value;
    if (!oldPw) return setMsg('请输入当前密码；如果还没设置过密码，请用下面的邮箱验证码设置');
    const bad = passwordProblem(newPw);
    if (bad) return setMsg(bad);
    if (newPw !== confirmPw) return setMsg('两次输入的新密码不一致');
    if (newPw === oldPw) return setMsg('新密码不能和当前密码相同');

    submitBtn.disabled = true;
    submitBtn.textContent = '保存中…';
    setMsg('');
    const { error } = await cloud.auth.resetPasswordForOld({ oldPassword: oldPw, newPassword: newPw });
    submitBtn.disabled = false;
    submitBtn.textContent = '保存新密码';
    if (error) {
      setMsg(friendlyAuthError(error, '修改失败，请稍后重试'));
      /* 没设置过密码的账号：直接把邮箱验证码的入口摆出来 */
      if (isPasswordNotSet(error)) root.querySelector('#pw-forgot')?.classList.add('is-nudge');
      return;
    }
    oldEl.value = '';
    newEl.value = '';
    confirmEl.value = '';
    paintMeter();
    setMsg('密码已更新，下次可以用「账号密码」登录了', true);
    toast('密码已更新', 'ok');
  };

  root.querySelector('#pw-forgot').onclick = () => openResetPassword({ email: account.includes('@') ? account : '' });

  const doSignOut = async () => {
    await cloud.auth.signOut();
    state.session = null;
    state.profile = null;
    state.solvedIds = null;
    state.unread = 0;
    toast('已退出登录');
    window.dispatchEvent(new CustomEvent('codevalley:auth'));
    go('/');
  };
  root.querySelector('#sec-signout').onclick = doSignOut;
  root.querySelector('#sec-switch').onclick = async () => {
    await doSignOut();
    openLogin();
  };
}
