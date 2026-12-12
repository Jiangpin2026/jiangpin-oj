/* 本地数据层：在本地预览 / 云端不可达时接管 cloud.database 与 cloud.auth
 * 数据持久化在 localStorage，查询 API 与云端 SDK 保持兼容。 */
import { seedData } from './seed.js';

const STORE_KEY = 'codevalley.localdb.v2';
const SESSION_KEY = 'codevalley.session.v2';
/* 用户主动退出登录的标记：有它就不再自动恢复「本地体验」账号 */
const GUEST_KEY = 'codevalley.session.guest';

/* 本地模式判定：本地地址、显式 ?local=1、或纯静态托管（无云端接口） */
export function isLocalMode() {
  const { protocol, hostname } = location;
  if (protocol === 'file:') return true;
  if (new URLSearchParams(location.search).get('local') === '1') return true;
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '0.0.0.0' || hostname === '[::1]') return true;
  /* GitHub Pages 这类纯静态托管没有云端接口（跨域会被拦），直接走本地演示数据 */
  return /\.github\.io$/i.test(hostname);
}

/* ---------------- 存储 ---------------- */
const TABLES = [
  'problems', 'contests', 'profiles', 'solutions', 'submissions', 'checkins',
  'contest_regs', 'settings', 'problem_sets', 'favorites', 'comments', 'messages',
];

function emptyStore() {
  const data = seedData();
  const tables = {};
  const seq = {};
  for (const name of TABLES) {
    tables[name] = data[name] || [];
    seq[name] = tables[name].reduce((m, r) => Math.max(m, Number(r.id) || 0), 0);
  }
  return { tables, seq };
}

let store = null;

function loadStore() {
  if (store) return store;
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.tables) {
        for (const name of TABLES) {
          if (!Array.isArray(parsed.tables[name])) parsed.tables[name] = [];
          if (!parsed.seq) parsed.seq = {};
          if (typeof parsed.seq[name] !== 'number') {
            parsed.seq[name] = parsed.tables[name].reduce((m, r) => Math.max(m, Number(r.id) || 0), 0);
          }
        }
        // 老版本的本地数据里没有题单/收藏/讨论三张表，补一次种子，不动用户已有数据
        if (!Array.isArray(parsed.tables.problem_sets) || parsed.tables.problem_sets.length === 0) {
          const fresh = seedData();
          for (const name of ['problem_sets', 'favorites', 'comments']) {
            if (!Array.isArray(parsed.tables[name]) || parsed.tables[name].length === 0) {
              parsed.tables[name] = fresh[name] || [];
              parsed.seq[name] = parsed.tables[name].reduce((m, r) => Math.max(m, Number(r.id) || 0), 0);
            }
          }
        }
        // 私信是本轮新增的表：只在从没写入过时补一份演示对话，之后用户删空也不再塞回来
        if (!parsed.meta || !parsed.meta.messages_seeded) {
          if (!Array.isArray(parsed.tables.messages) || parsed.tables.messages.length === 0) {
            parsed.tables.messages = seedData().messages || [];
            parsed.seq.messages = parsed.tables.messages.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0);
          }
          parsed.meta = { ...(parsed.meta || {}), messages_seeded: true };
        }
        store = parsed;
        saveStore();
        return store;
      }
    }
  } catch (e) {
    console.warn('[Jiangpin] 本地数据读取失败，已重置', e.message);
  }
  store = emptyStore();
  saveStore();
  return store;
}

function saveStore() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch (e) {
    console.warn('[Jiangpin] 本地数据写入失败（可能超出存储上限）', e.message);
  }
}

export function resetLocalData() {
  store = emptyStore();
  saveStore();
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(GUEST_KEY);
}

/* ---------------- 会话 ---------------- */
/**
 * 本地模式默认以「本地体验」账号自动登录，方便直接体验打卡/提交/后台。
 * 但用户主动退出登录后必须真的退出：记一个 GUEST_KEY 标记，
 * 否则 currentSession() 读到空会话又会自动建一个，表现为「退出登录没反应」。
 */
function currentSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (raw === null) {
      if (localStorage.getItem(GUEST_KEY) === '1') return null;
      const s = { user: { id: 'local-user', name: '本地体验' } };
      localStorage.setItem(SESSION_KEY, JSON.stringify(s));
      return s;
    }
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function setSession(s) {
  try {
    if (s) {
      localStorage.setItem(SESSION_KEY, JSON.stringify(s));
      localStorage.removeItem(GUEST_KEY);
    } else {
      localStorage.removeItem(SESSION_KEY);
      localStorage.setItem(GUEST_KEY, '1');
    }
  } catch (e) {
    console.warn('[Jiangpin] 会话写入失败', e.message);
  }
}

function uid() {
  return currentSession()?.user?.id || null;
}

/* 本地日期（与服务端 CURRENT_DATE 同一口径） */
function localDayStr(d = new Date()) {
  const t = new Date(d);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}

/* ---------------- 演示模式的密码（只存哈希，不存明文） ----------------
 * 正式站点由云端 auth 服务校验密码；本地演示没有服务端，就用 localStorage 存一份
 * 「账号 → 密码哈希」，让账密登录 / 改密码也能完整走一遍。 */
const PW_KEY = 'codevalley.localpw.v2';

async function pwHash(text) {
  const s = `jiangpin:${String(text ?? '')}`;
  try {
    if (globalThis.crypto?.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
      return 'sha256:' + Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch (_) { /* file:// 等没有 subtle 的环境退化为简单哈希 */ }
  let h = 5381;
  for (let i = 0; i < s.length; i += 1) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return 'djb2:' + h.toString(16);
}

function readLocalPw() {
  try {
    const raw = localStorage.getItem(PW_KEY);
    const v = raw ? JSON.parse(raw) : null;
    return v && typeof v.account === 'string' && typeof v.hash === 'string' ? v : null;
  } catch (_) {
    return null;
  }
}

function writeLocalPw(v) {
  try {
    if (v) localStorage.setItem(PW_KEY, JSON.stringify(v));
    else localStorage.removeItem(PW_KEY);
  } catch (_) { /* 忽略隐私模式报错 */ }
}

/* 演示模式只有一个账号：登录成功就把资料名同步成登录账号，避免顶栏还显示旧名字 */
function localSignIn(account) {
  const name = String(account).replace(/@.*$/, '').slice(0, 12) || '本地体验';
  const s = { user: { id: 'local-user', name, email: /@/.test(String(account)) ? String(account) : undefined } };
  setSession(s);
  try {
    const db = loadStore();
    const row = db.tables.profiles.find((r) => same(r.owner_id, 'local-user'));
    if (row && row.username !== name) {
      row.username = name;
      saveStore();
    }
  } catch (_) { /* 资料同步失败不影响登录 */ }
  return s;
}

/* ---------------- 比较 / 过滤 ---------------- */
function same(a, b) {
  if (a === b) return true;
  if (a === null || a === undefined || b === null || b === undefined) return false;
  return String(a) === String(b);
}

function like(value, pattern) {
  const v = String(value ?? '').toLowerCase();
  const p = String(pattern ?? '').toLowerCase().replace(/^%|%$/g, '');
  return v.includes(p);
}

function matchRow(row, filters) {
  return filters.every((f) => {
    const val = row[f.col];
    switch (f.op) {
      case 'eq':
        return same(val, f.val);
      case 'neq':
        return !same(val, f.val);
      case 'in':
        return (f.val || []).some((v) => same(val, v));
      case 'ilike':
        return like(val, f.val);
      case 'like':
        return like(val, f.val);
      case 'contains':
        return Array.isArray(val) && (f.val || []).every((v) => val.some((x) => same(x, v)));
      case 'gt':
        return Number(val) > Number(f.val);
      case 'lt':
        return Number(val) < Number(f.val);
      default:
        return true;
    }
  });
}

function pickCols(row, cols) {
  if (!cols || cols === '*') return { ...row };
  const keys = String(cols).split(',').map((s) => s.trim()).filter(Boolean);
  if (!keys.length) return { ...row };
  const out = {};
  for (const k of keys) out[k] = row[k];
  return out;
}

/* ---------------- 查询构造器 ---------------- */
class Query {
  constructor(table, kind = 'select') {
    this.table = table;
    this.kind = kind;
    this.payload = null;
    this.filters = [];
    this.orders = [];
    this._range = null;
    this._limit = null;
    this._count = false;
    this._head = false;
    this._cols = '*';
    this._single = null;
    this._returning = false;
  }

  select(cols = '*', opts = {}) {
    this._cols = cols;
    if (opts && opts.count) this._count = true;
    if (opts && opts.head) this._head = true;
    this._returning = true;
    return this;
  }

  insert(rows) {
    this.kind = 'insert';
    this.payload = rows;
    return this;
  }

  update(patch) {
    this.kind = 'update';
    this.payload = patch;
    return this;
  }

  upsert(rows) {
    this.kind = 'insert';
    this.payload = rows;
    this._returning = true;
    return this;
  }

  delete() {
    this.kind = 'delete';
    return this;
  }

  eq(col, val) { this.filters.push({ op: 'eq', col, val }); return this; }
  neq(col, val) { this.filters.push({ op: 'neq', col, val }); return this; }
  in(col, val) { this.filters.push({ op: 'in', col, val }); return this; }
  ilike(col, val) { this.filters.push({ op: 'ilike', col, val }); return this; }
  like(col, val) { this.filters.push({ op: 'like', col, val }); return this; }
  contains(col, val) { this.filters.push({ op: 'contains', col, val }); return this; }
  gt(col, val) { this.filters.push({ op: 'gt', col, val }); return this; }
  lt(col, val) { this.filters.push({ op: 'lt', col, val }); return this; }

  order(col, opts = {}) {
    this.orders.push({ col, asc: opts.ascending !== false });
    return this;
  }

  range(from, to) {
    this._range = [from, to];
    return this;
  }

  limit(n) {
    this._limit = n;
    return this;
  }

  maybeSingle() { this._single = 'maybe'; return this; }
  single() { this._single = 'single'; return this; }

  /* ---- 执行 ---- */
  _run() {
    const db = loadStore();
    if (!db.tables[this.table]) {
      return { data: null, error: { message: `数据表 ${this.table} 不存在`, code: '42P01' } };
    }
    const table = db.tables[this.table];

    if (this.kind === 'insert') {
      const input = Array.isArray(this.payload) ? this.payload : [this.payload];
      const inserted = [];
      for (const raw of input) {
        const row = { ...raw };
        if (row.id === undefined || row.id === null) {
          db.seq[this.table] = (db.seq[this.table] || 0) + 1;
          row.id = db.seq[this.table];
        } else {
          db.seq[this.table] = Math.max(db.seq[this.table] || 0, Number(row.id));
        }
        if (row.owner_id === undefined) row.owner_id = uid();
        if (!row.created_at) row.created_at = new Date().toISOString();

        /* 打卡表的 day 对应云端 DEFAULT CURRENT_DATE，本地必须显式补上，
           否则连续天数统计会全部失效 */
        if (this.table === 'checkins' && !row.day) row.day = localDayStr();

        /* 模拟 UNIQUE(owner_id, day)：同一天重复打卡直接返回已有记录 */
        if (this.table === 'checkins') {
          const dup = table.find(
            (r) => same(r.owner_id, row.owner_id) && String(r.day).slice(0, 10) === String(row.day).slice(0, 10)
          );
          if (dup) { inserted.push(dup); continue; }
        }

        table.push(row);
        inserted.push(row);
      }
      saveStore();
      return { data: inserted.map((r) => pickCols(r, this._cols)), error: null, count: inserted.length };
    }

    if (this.kind === 'update') {
      const hits = table.filter((r) => matchRow(r, this.filters));
      for (const row of hits) Object.assign(row, this.payload);
      saveStore();
      return { data: hits.map((r) => pickCols(r, this._cols)), error: null, count: hits.length };
    }

    if (this.kind === 'delete') {
      const keep = [];
      const removed = [];
      for (const row of table) (matchRow(row, this.filters) ? removed : keep).push(row);
      db.tables[this.table] = keep;
      saveStore();
      return { data: removed.map((r) => pickCols(r, this._cols)), error: null, count: removed.length };
    }

    /* select */
    let rows = table.filter((r) => matchRow(r, this.filters));
    const total = rows.length;

    for (let i = this.orders.length - 1; i >= 0; i--) {
      const { col, asc } = this.orders[i];
      rows = [...rows].sort((a, b) => {
        const av = a[col], bv = b[col];
        if (av === bv) return 0;
        if (av === null || av === undefined) return 1;
        if (bv === null || bv === undefined) return -1;
        const an = Number(av), bn = Number(bv);
        const cmp = Number.isFinite(an) && Number.isFinite(bn) && String(av).trim() !== '' && String(bv).trim() !== ''
          ? an - bn
          : String(av).localeCompare(String(bv));
        return asc ? cmp : -cmp;
      });
    }

    if (this._range) {
      const [from, to] = this._range;
      rows = rows.slice(from, to + 1);
    }
    if (this._limit !== null) rows = rows.slice(0, this._limit);

    const data = this._head ? [] : rows.map((r) => pickCols(r, this._cols));

    if (this._single) {
      if (data.length > 1) {
        return { data: null, error: { message: '查询到多行结果', code: 'PGRST116' }, count: total };
      }
      return { data: data[0] || null, error: null, count: total };
    }
    return { data, error: null, count: this._count ? total : null };
  }

  then(resolve, reject) {
    try {
      return Promise.resolve(this._run()).then(resolve, reject);
    } catch (e) {
      return Promise.resolve({ data: null, error: { message: e.message } }).then(resolve, reject);
    }
  }

  catch(fn) { return this.then(undefined, fn); }
  finally(fn) { return this.then((v) => { fn(); return v; }, (e) => { fn(); throw e; }); }
}

/* ---------------- 对外：模拟 cloud ---------------- */
export function createLocalCloud() {
  const database = {
    from: (table) => new Query(table),
    async rpc(name) {
      if (name === 'claim_admin') {
        const db = loadStore();
        const row = db.tables.profiles.find((r) => same(r.owner_id, uid()));
        if (!row) return { data: { ok: false, reason: 'NO_PROFILE' }, error: null };
        row.role = 'admin';
        saveStore();
        return { data: { ok: true, reason: 'OK' }, error: null };
      }
      return { data: null, error: { message: `本地模式不支持 ${name}` } };
    },
  };

  const auth = {
    async getSession() {
      return { data: currentSession(), error: null };
    },
    async getUser() {
      return { data: currentSession()?.user || null, error: null };
    },
    async sendOtp(payload = {}) {
      const account = payload.email || payload.phone || '';
      if (!account) return { data: null, error: { message: '请填写邮箱或手机号' } };
      return {
        data: { verificationId: 'local-otp', isExistingUser: true, account },
        error: null,
      };
    },
    async verifyOtp(payload = {}) {
      const token = String(payload.token || '').trim();
      if (token.length < 4) return { data: null, error: { message: '本地演示模式：验证码随便填 4 位以上即可' } };
      const account = payload.email || payload.phone || '本地体验';
      /* 新用户在验证时可以顺手设置登录密码（和云端 verifyOtp 的行为一致） */
      if (payload.password) {
        writeLocalPw({ account: String(account), hash: await pwHash(payload.password) });
      }
      return { data: localSignIn(account), error: null };
    },
    async signInWithPassword(payload = {}) {
      const account = String(payload.username || payload.email || payload.phone || '').trim();
      const password = String(payload.password || '');
      if (!account) return { data: null, error: { message: '请填写邮箱或手机号', kind: 'invalid-request' } };
      if (!password) return { data: null, error: { message: '请填写登录密码', kind: 'invalid-request' } };
      const rec = readLocalPw();
      if (!rec) {
        return {
          data: null,
          error: { message: '该账号还没有设置登录密码，请用验证码登录后到「账号安全」里设置', kind: 'PASSWORD_NOT_SET', error_code: 4029 },
        };
      }
      if (!same(rec.account, account)) {
        return { data: null, error: { message: '账号或密码不正确', kind: 'invalid-username-or-password', error_code: 4043 } };
      }
      if (rec.hash !== (await pwHash(password))) {
        return { data: null, error: { message: '账号或密码不正确', kind: 'invalid-username-or-password', error_code: 4043 } };
      }
      return { data: localSignIn(account), error: null };
    },
    /* 知道旧密码时改密码 */
    async resetPasswordForOld(payload = {}) {
      if (!currentSession()) return { data: null, error: { message: '登录状态已失效，请重新登录', kind: 'unauthenticated' } };
      const rec = readLocalPw();
      if (!rec) {
        return {
          data: null,
          error: { message: '该账号还没有设置登录密码，请改用邮箱验证码设置', kind: 'PASSWORD_NOT_SET', error_code: 4029 },
        };
      }
      if (rec.hash !== (await pwHash(payload.oldPassword))) {
        return { data: null, error: { message: '旧密码不正确', kind: 'invalid-credential' } };
      }
      if (!payload.newPassword) return { data: null, error: { message: '新密码不能为空', kind: 'invalid-request' } };
      writeLocalPw({ account: rec.account, hash: await pwHash(payload.newPassword) });
      return { data: currentSession(), error: null };
    },
    /* 忘记密码 / 首次设置密码：走邮箱验证码。返回的 updateUser 对应云端 SDK 的同名方法 */
    async resetPasswordForEmail(email) {
      const account = String(email || '').trim();
      if (!/@/.test(account)) return { data: null, error: { message: '请输入正确的邮箱地址', kind: 'invalid-request' } };
      return {
        data: {
          updateUser: async ({ nonce, password } = {}) => {
            if (String(nonce || '').trim().length < 4) {
              return { data: null, error: { message: '本地演示模式：验证码随便填 4 位以上即可' } };
            }
            if (!password) return { data: null, error: { message: '新密码不能为空', kind: 'invalid-request' } };
            writeLocalPw({ account, hash: await pwHash(password) });
            return { data: localSignIn(account), error: null };
          },
        },
        error: null,
      };
    },
    async signInWithOAuth() {
      return { data: null, error: { message: '本地预览不支持第三方登录，请用邮箱/手机验证码登录' } };
    },
    async signOut() {
      setSession(null);
      return { data: null, error: null };
    },
    onAuthStateChange() {
      return { data: { subscription: { unsubscribe() {} } } };
    },
    async handleWechatWebCallback() {
      return { data: null, error: { message: '本地预览不支持' } };
    },
    async handleWorkBuddyCallback() {
      return { data: null, error: { message: '本地预览不支持' } };
    },
  };

  return { database, auth, storage: { from: () => ({ upload: async () => ({ data: null, error: { message: '本地预览不支持文件上传' } }) }) }, localMode: true };
}
