import { cloud, state, isLoggedIn, num, cacheAvatars } from './core.js';
import { setRuntimeJudgeBase } from './config.js';

/* 统一错误处理：把 { data, error } 变成 throw */
function unwrap({ data, error }) {
  if (error) {
    const err = new Error(error.message || '数据请求失败');
    err.code = error.code;
    throw err;
  }
  return data;
}

export function myUid() {
  const u = state.session?.user;
  return u?.id || u?.userId || state.session?.userId || null;
}

/* 本地日期（与服务端 CURRENT_DATE 同一时区口径） */
export function localDay(d = new Date()) {
  const t = new Date(d);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}

export function myName() {
  return state.profile?.username || state.session?.user?.name || null;
}

/* ================= 统计 ================= */
export async function getGlobalStats() {
  const today = localDay();
  const [problems, submissions, contests, checkins, users] = await Promise.all([
    cloud.database.from('problems').select('id', { count: 'exact', head: true }).eq('status', 'public'),
    cloud.database.from('submissions').select('id', { count: 'exact', head: true }),
    cloud.database.from('contests').select('id', { count: 'exact', head: true }),
    cloud.database.from('checkins').select('id', { count: 'exact', head: true }).eq('day', today),
    cloud.database.from('profiles').select('id', { count: 'exact', head: true }),
  ]);
  return {
    problems: problems.count ?? 0,
    submissions: submissions.count ?? 0,
    contests: contests.count ?? 0,
    todayCheckins: checkins.count ?? 0,
    users: users.count ?? 0,
  };
}

/* ================= 题目 ================= */
export async function listProblems(opts = {}) {
  const { page = 1, size = 20, keyword = '', difficulty = 0, tag = '', mine = false } = opts;
  let q = cloud.database.from('problems').select('*', { count: 'exact' });
  if (mine) {
    q = q.eq('status', 'private').eq('owner_id', myUid());
  } else {
    q = q.eq('status', 'public');
  }
  if (keyword) q = q.ilike('title', `%${keyword.trim()}%`);
  if (difficulty) q = q.eq('difficulty', Number(difficulty));
  if (tag) q = q.contains('tags', [tag]);
  const from = (page - 1) * size;
  const res = await q.order('id', { ascending: true }).range(from, from + size - 1);
  if (res.error) throw new Error(res.error.message);
  return { rows: res.data || [], total: res.count ?? 0, page, size };
}

export async function getProblem(id) {
  const res = await cloud.database.from('problems').select('*').eq('id', id).maybeSingle();
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

export async function createProblem(payload) {
  const rows = unwrap(
    await cloud.database
      .from('problems')
      .insert({ ...payload, owner_name: myName() || '匿名出题人', status: 'public' })
      .select()
  );
  return rows?.[0] || null;
}

export async function listMyProblems() {
  return unwrap(
    await cloud.database
      .from('problems')
      .select('*')
      .eq('owner_id', myUid())
      .order('id', { ascending: false })
      .limit(50)
  ) || [];
}

/* 通过率：由提交记录聚合（演示规模，一次拉取后本地聚合） */
let _statsCache = { at: 0, map: new Map() };
export async function submissionStats(force = false) {
  if (!force && Date.now() - _statsCache.at < 60_000 && _statsCache.map.size) return _statsCache.map;
  const { data, error } = await cloud.database
    .from('submissions')
    .select('problem_id, status')
    .limit(5000);
  if (error) return _statsCache.map;
  const map = new Map();
  for (const row of data || []) {
    const cur = map.get(row.problem_id) || { total: 0, ac: 0 };
    cur.total += 1;
    if (row.status === 'AC') cur.ac += 1;
    map.set(row.problem_id, cur);
  }
  _statsCache = { at: Date.now(), map };
  return map;
}

/* 我通过的题目 id 集合 */
export async function getSolvedIds(force = false) {
  if (!isLoggedIn()) return new Set();
  if (!force && state.solvedIds) return state.solvedIds;
  const { data, error } = await cloud.database
    .from('submissions')
    .select('problem_id')
    .eq('owner_id', myUid())
    .eq('status', 'AC')
    .limit(2000);
  if (error) return new Set();
  state.solvedIds = new Set((data || []).map((r) => Number(r.problem_id)));
  return state.solvedIds;
}

/* ================= 提交 / 评测 ================= */
export async function createSubmission(row) {
  const rows = unwrap(
    await cloud.database.from('submissions').insert(row).select()
  );
  return rows?.[0] || null;
}

export async function updateSubmission(id, patch) {
  const rows = unwrap(
    await cloud.database.from('submissions').update(patch).eq('id', id).select()
  );
  return (rows || [])[0] || null;
}

export async function listSubmissions(opts = {}) {
  const { page = 1, size = 20, problemId = 0, mine = false, contestId = 0 } = opts;
  let q = cloud.database.from('submissions').select('*', { count: 'exact' });
  if (problemId) q = q.eq('problem_id', problemId);
  if (contestId) q = q.eq('contest_id', contestId);
  if (mine) q = q.eq('owner_id', myUid());
  const from = (page - 1) * size;
  const res = await q.order('id', { ascending: false }).range(from, from + size - 1);
  if (res.error) throw new Error(res.error.message);
  return { rows: res.data || [], total: res.count ?? 0, page, size };
}

export async function getSubmission(id) {
  const res = await cloud.database.from('submissions').select('*').eq('id', id).maybeSingle();
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

/* ================= 比赛 ================= */
export async function listContests() {
  const res = await cloud.database
    .from('contests')
    .select('*')
    .eq('status', 'public')
    .order('start_at', { ascending: false })
    .limit(60);
  if (res.error) throw new Error(res.error.message);
  return res.data || [];
}

export async function getContest(id) {
  const res = await cloud.database.from('contests').select('*').eq('id', id).maybeSingle();
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

export async function createContest(payload) {
  const rows = unwrap(
    await cloud.database.from('contests').insert({ ...payload, owner_name: myName() || 'Jiangpin' }).select()
  );
  return rows?.[0] || null;
}

export async function registerContest(contestId) {
  const rows = unwrap(
    await cloud.database
      .from('contest_regs')
      .insert({ contest_id: contestId, owner_name: myName() || '匿名同学' })
      .select()
  );
  return rows?.[0] || null;
}

export async function getMyRegistration(contestId) {
  if (!isLoggedIn()) return null;
  const res = await cloud.database
    .from('contest_regs')
    .select('*')
    .eq('contest_id', contestId)
    .eq('owner_id', myUid())
    .maybeSingle();
  if (res.error) return null;
  return res.data;
}

export async function countRegistrations(contestId) {
  const res = await cloud.database
    .from('contest_regs')
    .select('id', { count: 'exact', head: true })
    .eq('contest_id', contestId);
  return res.count ?? 0;
}

export async function listContestSubmissions(contestId) {
  const res = await cloud.database
    .from('submissions')
    .select('*')
    .eq('contest_id', contestId)
    .order('id', { ascending: true })
    .limit(3000);
  if (res.error) return [];
  return res.data || [];
}

/* ================= 题解 ================= */
export async function listSolutions(problemId) {
  const res = await cloud.database
    .from('solutions')
    .select('*')
    .eq('problem_id', problemId)
    .order('id', { ascending: false })
    .limit(30);
  return res.error ? [] : res.data || [];
}

/* 我在某题上的最高得分（题解解锁门槛用它判断） */
export async function myBestScore(problemId) {
  if (!isLoggedIn()) return 0;
  const res = await cloud.database
    .from('submissions')
    .select('score')
    .eq('problem_id', problemId)
    .eq('owner_id', myUid())
    .order('score', { ascending: false })
    .limit(1);
  if (res.error) return 0;
  return num(res.data?.[0]?.score, 0);
}

export async function createSolution(payload) {
  const rows = unwrap(await cloud.database.from('solutions').insert(payload).select());
  return rows?.[0] || null;
}

/* ================= 用户 / 排行榜 ================= */
export async function listProfiles(limit = 50) {
  const res = await cloud.database
    .from('profiles')
    .select('*')
    .order('solved', { ascending: false })
    .limit(limit);
  return res.error ? [] : res.data || [];
}

export async function getProfileByOwner(ownerId) {
  const res = await cloud.database.from('profiles').select('*').eq('owner_id', ownerId).maybeSingle();
  if (res.error) return null;
  return res.data;
}

/* 启动时把全站头像拉进内存索引：很多地方只拿得到用户名，也能据此显示照片。
 * 头像以 data URL 存在 profiles 里，一次全量拉取会偏重，因此只取最活跃的 150 位，
 * 其余用户在看排行榜/主页时由 avatar_url 字段单独带出来。 */
export async function loadAvatarIndex(limit = 150) {
  const res = await cloud.database
    .from('profiles')
    .select('owner_id, username, avatar_url, exp')
    .order('exp', { ascending: false })
    .limit(limit);
  if (res.error) return [];
  cacheAvatars(res.data || []);
  return res.data || [];
}

/** 保存我的头像（dataUrl 为空表示恢复成字母头像） */
export async function setMyAvatar(dataUrl) {
  const row = await updateProfile({ avatar_url: dataUrl || null });
  cacheAvatars([row]);
  return row;
}

/* 首次建号时的默认昵称：优先用会话里的邮箱/昵称，避免一律变成「同学XXXX」 */
function defaultNickname(session, uid) {
  const u = session?.user || {};
  const cands = [
    u.name, u.nickname, u.username, u.displayName,
    u.email ? String(u.email).split('@')[0] : '',
    u.phone ? String(u.phone) : '',
  ];
  const hit = cands.find((v) => typeof v === 'string' && v.trim());
  if (hit) return hit.trim().slice(0, 20);
  return `同学${String(uid).slice(-4)}`;
}

export async function ensureProfile() {
  if (!isLoggedIn()) return null;
  const uid = myUid();
  if (!uid) return null;
  let p = await getProfileByOwner(uid);
  if (!p) {
    const fallback = defaultNickname(state.session, uid);
    const rows = unwrap(
      await cloud.database.from('profiles').insert({ username: fallback }).select()
    );
    p = (rows || [])[0] || null;
    /* 站点还没有管理员时，第一个建号的账号自动成为管理员（避免上线后无人能进后台） */
    if (p) {
      try {
        const claim = await claimAdmin('');
        if (claim?.ok) {
          p = (await getProfileByOwner(uid)) || p;
        } else if (claim?.reason && claim.reason !== 'BAD_CODE') {
          console.warn('[Jiangpin] 管理员引导未完成：', claim.reason);
        }
      } catch (e) {
        console.warn('[Jiangpin] 管理员引导失败', e.message);
      }
    }
  }
  state.profile = p;
  return p;
}

/* 管理员引导：站点暂无管理员时任何登录用户可直接激活；已有管理员后需要启动码 */
export async function claimAdmin(code = '') {
  const res = await cloud.database.rpc('claim_admin', { p_code: String(code || '').trim() });
  if (res.error) throw new Error(res.error.message || '激活失败');
  let data = res.data;
  if (typeof data === 'string') {
    try { data = JSON.parse(data); } catch (_) { /* 保持原值 */ }
  }
  return data || { ok: false, reason: 'EMPTY' };
}

export async function updateProfile(patch) {
  const uid = myUid();
  const rows = unwrap(
    await cloud.database.from('profiles').update(patch).eq('owner_id', uid).select()
  );
  const row = (rows || [])[0];
  if (!row) throw new Error('资料未更新成功，请稍后重试');
  state.profile = row;
  cacheAvatars([row]);
  return row;
}

/* ================= 打卡 ================= */
export async function getMyCheckins(limit = 120) {
  if (!isLoggedIn()) return [];
  const res = await cloud.database
    .from('checkins')
    .select('*')
    .eq('owner_id', myUid())
    .order('day', { ascending: false })
    .limit(limit);
  return res.error ? [] : res.data || [];
}

export function computeStreak(rows) {
  if (!rows.length) return 0;
  const days = new Set(rows.map((r) => String(r.day).slice(0, 10)));
  const cursor = new Date();
  // 今天未打卡则从昨天开始算
  if (!days.has(localDay(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (days.has(localDay(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export async function doCheckin() {
  if (!isLoggedIn()) throw new Error('请先登录');
  const uid = myUid();
  const today = localDay();
  const existing = await cloud.database
    .from('checkins')
    .select('id, exp')
    .eq('owner_id', uid)
    .eq('day', today)
    .maybeSingle();
  if (existing.data) return { already: true, streak: state.profile?.streak ?? 0, exp: 0 };

  const rows = await getMyCheckins(90);
  const streak = computeStreak(rows) + 1;
  const expGain = 10 + Math.min(streak - 1, 10) * 2;

  unwrap(
    await cloud.database
      .from('checkins')
      .insert({ owner_name: myName(), day: today, streak, exp: expGain })
      .select()
  );

  const p = state.profile || (await ensureProfile());
  try {
    await updateProfile({
      exp: num(p?.exp) + expGain,
      streak,
      last_checkin: today,
    });
  } catch (e) {
    console.warn('[Jiangpin] 经验更新失败', e.message);
  }
  return { already: false, streak, exp: expGain };
}

/* ================= 站点设置 ================= */
export const DEFAULT_SETTINGS = {
  id: 1,
  announcement: '',
  site_name: 'Jiangpin练习站',
  allow_register: true,
  judge_base_url: '',
  /* 题解解锁分数：本题提交得分达到这个值才能看别人的题解；0 表示不限制 */
  solution_unlock_score: 60,
};

export async function getSettings() {
  const res = await cloud.database.from('settings').select('*').eq('id', 1).maybeSingle();
  const s = res.error || !res.data ? { ...DEFAULT_SETTINGS } : { ...DEFAULT_SETTINGS, ...res.data };
  /* 判题服务地址是站点级配置，只有管理员能改，这里同步给全站 */
  setRuntimeJudgeBase(s.judge_base_url || '');
  return s;
}

export async function saveSettings(patch) {
  const rows = unwrap(
    await cloud.database.from('settings').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', 1).select()
  );
  return rows?.[0] || null;
}

/* ================= 题单（训练计划） ================= */
export async function listProblemSets() {
  const res = await cloud.database
    .from('problem_sets')
    .select('*')
    .order('id', { ascending: true })
    .limit(100);
  return res.error ? [] : res.data || [];
}

export async function getProblemSet(id) {
  const res = await cloud.database.from('problem_sets').select('*').eq('id', id).maybeSingle();
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

export async function createProblemSet(payload) {
  const rows = unwrap(
    await cloud.database
      .from('problem_sets')
      .insert({ ...payload, owner_name: myName() || '匿名同学' })
      .select()
  );
  return rows?.[0] || null;
}

export async function updateProblemSet(id, patch) {
  return updateRow('problem_sets', id, patch);
}

/**
 * 把一道题加进 / 移出题单（读-改-写 problem_ids）。
 * 官方题单（owner_id 为空）只有管理员能改，云端 RLS 也会拦。
 * @returns {Promise<{problem_ids:number[]}>} 更新后的题单（至少带回最新 id 列表）
 */
export async function setProblemInSet(setId, problemId, on) {
  const set = await getProblemSet(setId);
  if (!set) throw new Error('题单不存在或已被删除');
  const pid = Number(problemId);
  const ids = Array.isArray(set.problem_ids) ? set.problem_ids.map(Number) : [];
  const has = ids.includes(pid);
  if (Boolean(on) === has) return set;
  const next = on ? [...ids, pid] : ids.filter((x) => x !== pid);
  const row = await updateProblemSet(setId, { problem_ids: next });
  return row || { ...set, problem_ids: next };
}


/* ================= 收藏 / 待做 ================= */
export async function getFavoriteMap() {
  if (!isLoggedIn()) return new Map();
  const res = await cloud.database
    .from('favorites')
    .select('problem_id, kind')
    .eq('owner_id', myUid())
    .limit(1000);
  const map = new Map();
  for (const row of res.error ? [] : res.data || []) map.set(Number(row.problem_id), row.kind);
  return map;
}

export async function toggleFavorite(problemId, kind = 'todo') {
  if (!isLoggedIn()) throw new Error('请先登录');
  const uid = myUid();
  const exist = await cloud.database
    .from('favorites')
    .select('id, kind')
    .eq('owner_id', uid)
    .eq('problem_id', Number(problemId))
    .maybeSingle();
  if (exist.data) {
    if (exist.data.kind === kind) {
      unwrap(await cloud.database.from('favorites').delete().eq('id', exist.data.id));
      return { on: false, kind: null };
    }
    unwrap(
      await cloud.database.from('favorites').update({ kind }).eq('id', exist.data.id).select()
    );
    return { on: true, kind };
  }
  unwrap(await cloud.database.from('favorites').insert({ problem_id: Number(problemId), kind }).select());
  return { on: true, kind };
}

export async function listMyFavorites(kind = '') {
  if (!isLoggedIn()) return [];
  let q = cloud.database.from('favorites').select('*').eq('owner_id', myUid());
  if (kind) q = q.eq('kind', kind);
  const res = await q.order('id', { ascending: false }).limit(200);
  return res.error ? [] : res.data || [];
}

/* ================= 题目讨论 ================= */
export async function listComments(problemId) {
  const res = await cloud.database
    .from('comments')
    .select('*')
    .eq('problem_id', Number(problemId))
    .order('id', { ascending: true })
    .limit(200);
  return res.error ? [] : res.data || [];
}

export async function createComment(problemId, content) {
  if (!isLoggedIn()) throw new Error('请先登录');
  const rows = unwrap(
    await cloud.database
      .from('comments')
      .insert({ problem_id: Number(problemId), content: content.trim(), owner_name: myName() || '匿名同学' })
      .select()
  );
  return rows?.[0] || null;
}

export async function deleteComment(id) {
  return deleteRow('comments', id);
}

/* ================= 私信 ================= */
/* 表结构：from_id / from_name / to_id / to_name / content / is_read
 * 双方都是参与者，RLS 只允许收发双方读到这条消息，管理员也读不到。 */

function mergeMessages(a, b) {
  const seen = new Set();
  const rows = [];
  for (const m of [...(a || []), ...(b || [])]) {
    const key = String(m.id);
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push(m);
  }
  return rows.sort((x, y) => Number(x.id) - Number(y.id));
}

/** 拉取与某个人的完整对话（按时间正序） */
export async function listThread(peerId, limit = 200) {
  if (!isLoggedIn() || !peerId) return [];
  const me = myUid();
  const [sent, recv] = await Promise.all([
    cloud.database.from('messages').select('*').eq('from_id', me).eq('to_id', peerId)
      .order('id', { ascending: false }).limit(limit),
    cloud.database.from('messages').select('*').eq('from_id', peerId).eq('to_id', me)
      .order('id', { ascending: false }).limit(limit),
  ]);
  if (sent.error && recv.error) throw new Error(sent.error.message || '私信加载失败');
  return mergeMessages(sent.data, recv.data);
}

/** 增量拉取：只取比 afterId 更新的消息，供轮询使用 */
export async function listNewMessages(peerId, afterId = 0) {
  if (!isLoggedIn() || !peerId) return [];
  const me = myUid();
  const [sent, recv] = await Promise.all([
    cloud.database.from('messages').select('*').eq('from_id', me).eq('to_id', peerId).gt('id', afterId).limit(100),
    cloud.database.from('messages').select('*').eq('from_id', peerId).eq('to_id', me).gt('id', afterId).limit(100),
  ]);
  if (sent.error && recv.error) return [];
  return mergeMessages(sent.data, recv.data);
}

/** 会话列表：按最近一条消息倒序，带未读数 */
export async function listConversations(limit = 500) {
  if (!isLoggedIn()) return [];
  const me = myUid();
  const [sent, recv] = await Promise.all([
    cloud.database.from('messages').select('*').eq('from_id', me).order('id', { ascending: false }).limit(limit),
    cloud.database.from('messages').select('*').eq('to_id', me).order('id', { ascending: false }).limit(limit),
  ]);
  const rows = [...(sent.error ? [] : sent.data || []), ...(recv.error ? [] : recv.data || [])];
  const map = new Map();
  for (const m of rows) {
    const mine = String(m.from_id) === String(me);
    const peerId = mine ? String(m.to_id) : String(m.from_id);
    if (!peerId || peerId === 'null') continue;
    const cur = map.get(peerId);
    if (!cur) {
      map.set(peerId, {
        peer_id: peerId,
        peer_name: (mine ? m.to_name : m.from_name) || '匿名同学',
        last: m.content,
        last_at: m.created_at,
        last_id: Number(m.id),
        last_mine: mine,
        unread: mine ? 0 : (m.is_read ? 0 : 1),
      });
    } else if (!mine && !m.is_read) {
      cur.unread += 1;
    }
  }
  return [...map.values()].sort((a, b) => b.last_id - a.last_id);
}

export async function sendMessage(peer, content) {
  if (!isLoggedIn()) throw new Error('请先登录');
  const text = String(content || '').trim();
  if (!text) throw new Error('说点什么再发送吧');
  if (text.length > 1000) throw new Error('单条私信最多 1000 个字');
  const peerId = typeof peer === 'object' ? peer.owner_id : peer;
  const peerName = typeof peer === 'object' ? (peer.username || peer.peer_name || '') : '';
  if (!peerId) throw new Error('收件人不存在');
  if (String(peerId) === String(myUid())) throw new Error('不能给自己发私信');
  const rows = unwrap(
    await cloud.database.from('messages').insert({
      from_id: myUid(),
      from_name: myName() || '匿名同学',
      to_id: String(peerId),
      to_name: peerName || null,
      content: text,
      is_read: false,
    }).select()
  );
  return rows?.[0] || null;
}

/** 打开会话时把对方发来的未读消息标记为已读 */
export async function markThreadRead(peerId) {
  if (!isLoggedIn() || !peerId) return 0;
  const me = myUid();
  const res = await cloud.database
    .from('messages')
    .update({ is_read: true })
    .eq('from_id', peerId)
    .eq('to_id', me)
    .eq('is_read', false)
    .select();
  if (res.error) return 0;
  return (res.data || []).length;
}

export async function countUnread() {
  if (!isLoggedIn()) return 0;
  const res = await cloud.database
    .from('messages')
    .select('id', { count: 'exact', head: true })
    .eq('to_id', myUid())
    .eq('is_read', false);
  return res.count ?? 0;
}

/** 搜人发起对话（按昵称模糊匹配，排除自己） */
export async function searchUsers(keyword, limit = 8) {
  const kw = String(keyword || '').trim();
  if (!kw) return [];
  const res = await cloud.database
    .from('profiles')
    .select('owner_id, username, avatar_url, exp, solved')
    .ilike('username', `%${kw}%`)
    .limit(limit);
  if (res.error) return [];
  return (res.data || []).filter((u) => String(u.owner_id) !== String(myUid()));
}

/* ================= 全局搜索 ================= */
export async function searchAll(keyword) {
  const kw = String(keyword || '').trim();
  if (!kw) return { problems: [], contests: [], users: [], sets: [] };
  const like = `%${kw}%`;
  const [problems, contests, users, sets] = await Promise.all([
    cloud.database.from('problems').select('id,title,difficulty,tags').eq('status', 'public').ilike('title', like).order('id').limit(12),
    cloud.database.from('contests').select('id,title,start_at,end_at').eq('status', 'public').ilike('title', like).limit(8),
    cloud.database.from('profiles').select('owner_id,username,solved,exp').ilike('username', like).limit(8),
    cloud.database.from('problem_sets').select('id,title,problem_ids').ilike('title', like).limit(8),
  ]);
  return {
    problems: problems.data || [],
    contests: contests.data || [],
    users: users.data || [],
    sets: sets.data || [],
  };
}

/* ================= 随机跳题 ================= */
export async function randomProblemId(excludeId = 0) {
  const res = await cloud.database.from('problems').select('id').eq('status', 'public').limit(500);
  const ids = (res.error ? [] : res.data || []).map((r) => Number(r.id)).filter((id) => id !== Number(excludeId));
  if (!ids.length) return null;
  return ids[Math.floor(Math.random() * ids.length)];
}

/* ================= 管理员：跨用户读写 ================= */
export async function adminListProblems() {
  const res = await cloud.database.from('problems').select('*').order('id', { ascending: false }).limit(500);
  if (res.error) throw new Error(res.error.message);
  return res.data || [];
}

export async function adminListContests() {
  const res = await cloud.database.from('contests').select('*').order('start_at', { ascending: false }).limit(200);
  if (res.error) throw new Error(res.error.message);
  return res.data || [];
}

export async function adminListSubmissions(limit = 200) {
  const res = await cloud.database.from('submissions').select('*').order('id', { ascending: false }).limit(limit);
  if (res.error) throw new Error(res.error.message);
  return res.data || [];
}

export async function adminListSolutions() {
  const res = await cloud.database.from('solutions').select('*').order('id', { ascending: false }).limit(300);
  if (res.error) throw new Error(res.error.message);
  return res.data || [];
}

export async function adminListProfiles() {
  const res = await cloud.database.from('profiles').select('*').order('id', { ascending: true }).limit(500);
  if (res.error) throw new Error(res.error.message);
  return res.data || [];
}

/* 通用更新 / 删除（权限由页面层与云端 RLS 双重把关） */
export async function updateRow(table, id, patch) {
  const rows = unwrap(await cloud.database.from(table).update(patch).eq('id', id).select());
  return rows?.[0] || null;
}

export async function deleteRow(table, id) {
  unwrap(await cloud.database.from(table).delete().eq('id', id));
  return true;
}

/* 管理员概览：站点整体状况 */
export async function getAdminOverview() {
  const today = localDay();
  const [problems, submissions, contests, checkins, profiles] = await Promise.all([
    cloud.database.from('problems').select('id, difficulty, status', { count: 'exact' }).limit(2000),
    cloud.database.from('submissions').select('id, status', { count: 'exact' }).limit(5000),
    cloud.database.from('contests').select('id, start_at, end_at', { count: 'exact' }).limit(500),
    cloud.database.from('checkins').select('id, owner_id').eq('day', today).limit(2000),
    cloud.database.from('profiles').select('id, role').limit(2000),
  ]);
  const subs = submissions.data || [];
  const now = Date.now();
  return {
    problems: problems.count ?? (problems.data || []).length,
    hidden: (problems.data || []).filter((p) => p.status !== 'public').length,
    submissions: submissions.count ?? subs.length,
    accepted: subs.filter((s) => s.status === 'AC').length,
    contests: contests.count ?? (contests.data || []).length,
    runningContests: (contests.data || []).filter((c) => new Date(c.start_at) <= now && new Date(c.end_at) >= now).length,
    todayCheckins: (checkins.data || []).length,
    users: (profiles.data || []).length,
    admins: (profiles.data || []).filter((p) => p.role === 'admin').length,
  };
}
