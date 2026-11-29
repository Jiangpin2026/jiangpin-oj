import { state, esc, num, diffHtml, diffInfo, levelOf, ratingOf, displayName, avatarHtml, timeAgo, fmtDate, compact, toast } from '../core.js';
import { getGlobalStats, listProblems, listContests, listProfiles, getMyCheckins, doCheckin, submissionStats, getSettings } from '../data.js';
import { isLoggedIn } from '../core.js';
import { openLogin } from '../layout.js';

const WEEK_LABELS = ['日', '一', '二', '三', '四', '五', '六'];

function dayKey(d) {
  const t = new Date(d);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}

function contestStatus(c) {
  const now = Date.now();
  const start = new Date(c.start_at).getTime();
  const end = new Date(c.end_at).getTime();
  if (now < start) return { key: 'upcoming', label: '即将开始', cls: 'pill--blue' };
  if (now <= end) return { key: 'running', label: '进行中', cls: 'pill--green' };
  return { key: 'ended', label: '已结束', cls: 'pill--gray' };
}

function renderCheckinCard(checkins) {
  const doneSet = new Set((checkins || []).map((r) => String(r.day).slice(0, 10)));
  const today = new Date();
  const cells = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const key = dayKey(d);
    const isDone = doneSet.has(key);
    const isToday = i === 0;
    cells.push(`<div class="checkin-day ${isDone ? 'is-done' : ''} ${isToday ? 'is-today' : ''}">
      <b>${d.getDate()}</b>${WEEK_LABELS[d.getDay()]}</div>`);
  }

  let streak = 0;
  if (checkins?.length) {
    const cursor = new Date(today);
    if (!doneSet.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
    while (doneSet.has(dayKey(cursor))) { streak += 1; cursor.setDate(cursor.getDate() - 1); }
  }
  const doneToday = doneSet.has(dayKey(today));
  const lv = levelOf(state.profile?.exp);

  return `
  <div class="checkin-card">
    <div class="checkin-card__head">
      <div class="checkin-card__title"><span>🔥</span> 每日打卡</div>
      ${isLoggedIn() ? `<span class="pill pill--blue">Lv.${lv.level} ${esc(lv.title)}</span>` : `<span class="pill pill--gray">未登录</span>`}
    </div>
    <div class="checkin-card__streak"><b>${isLoggedIn() ? streak : '—'}</b><i>天连续打卡${isLoggedIn() ? `· 共 ${checkins.length} 天` : ''}</i></div>
    <div class="checkin-week">${cells.join('')}</div>
    <button class="btn ${doneToday ? '' : 'btn--primary'}" id="btn-checkin" ${doneToday ? 'disabled' : ''}>
      ${doneToday ? '✓ 今天已打卡' : '立即打卡'}
    </button>
    <div class="checkin-card__hint">${isLoggedIn()
      ? (doneToday ? '明天再来，连续打卡经验会递增' : '打卡可得经验，连续天数越多奖励越高')
      : '登录后即可开始累计连续打卡'}</div>
  </div>`;
}

export async function render(root) {
  const stats = await getGlobalStats().catch(() => ({ problems: 0, submissions: 0, contests: 0, todayCheckins: 0, users: 0 }));
  const [problemPage, contests, profiles, checkins, subStats, settings] = await Promise.all([
    listProblems({ page: 1, size: 5 }).catch(() => ({ rows: [] })),
    listContests().catch(() => []),
    listProfiles(6).catch(() => []),
    isLoggedIn() ? getMyCheckins(90).catch(() => []) : Promise.resolve([]),
    submissionStats().catch(() => new Map()),
    getSettings().catch(() => ({ announcement: '' })),
  ]);

  const rows = problemPage.rows || [];
  const running = contests.filter((c) => contestStatus(c).key !== 'ended').slice(0, 2);
  const finished = contests.filter((c) => contestStatus(c).key === 'ended').slice(0, 1);
  const showContests = [...running, ...finished].slice(0, 2);
  const top = [...profiles].sort((a, b) => ratingOf(b) - ratingOf(a)).slice(0, 5);
  const lv = levelOf(state.profile?.exp);

  root.innerHTML = `
  <div class="container">
    ${settings?.announcement ? `<div class="site-notice"><b>公告</b><span>${esc(settings.announcement)}</span></div>` : ''}
    <section class="hero">
      <div class="hero__body">
        <span class="hero__kicker">● 今日已有 ${num(stats.todayCheckins)} 人打卡</span>
        <h1>把每一道题<br><em>刷成自己的底气</em></h1>
        <p>题库、比赛、在线评测与每日打卡一体化的算法练习社区。写下代码，让每一次提交都有回音。</p>
        <div class="hero__actions">
          <a class="btn btn--light btn--lg" href="#/problems">开始刷题</a>
          <a class="btn btn--outline btn--lg" href="#/create">+ 创建题目</a>
        </div>
        <div class="hero__stats">
          <div class="hero__stat"><b>${num(stats.problems)}</b><span>题库题目</span></div>
          <div class="hero__stat"><b>${compact(stats.submissions)}</b><span>累计提交</span></div>
          <div class="hero__stat"><b>${num(stats.contests)}</b><span>公开比赛</span></div>
          <div class="hero__stat"><b>${num(stats.users)}</b><span>注册用户</span></div>
        </div>
      </div>
      ${renderCheckinCard(checkins)}
    </section>

    <div class="stat-grid">
      <div class="stat"><div class="stat__icon stat__icon--blue">📚</div><div><b>${num(stats.problems)}</b><span>公开题目</span></div></div>
      <div class="stat"><div class="stat__icon stat__icon--green">✅</div><div><b>${compact(stats.submissions)}</b><span>累计评测</span></div></div>
      <div class="stat"><div class="stat__icon stat__icon--amber">🔥</div><div><b>${num(stats.todayCheckins)}</b><span>今日打卡</span></div></div>
      <div class="stat"><div class="stat__icon stat__icon--purple">🏁</div><div><b>${num(stats.contests)}</b><span>比赛场次</span></div></div>
    </div>

    <div class="home-grid">
      <div>
        <section class="section" style="margin-top:0">
          <div class="section__head">
            <h2 class="section__title">新手推荐</h2>
            <a class="section__more" href="#/problems">查看全部题库 →</a>
          </div>
          <div class="card card--pad">
            ${rows.length ? rows.map((p) => {
              const s = subStats.get(p.id) || { total: 0, ac: 0 };
              return `<div class="problem-mini">
                <div class="problem-mini__id">P${p.id}</div>
                <div class="problem-mini__body">
                  <a class="problem-mini__title" href="#/problem/${p.id}">${esc(p.title)}</a>
                  <div class="problem-mini__meta">
                    ${diffHtml(p.difficulty)}
                    <span>${(p.tags || []).slice(0, 2).map((t) => esc(t)).join(' · ') || '综合'}</span>
                    <span>通过 ${s.ac}/${s.total}</span>
                  </div>
                </div>
                <a class="btn btn--sm" href="#/problem/${p.id}">去做题</a>
              </div>`;
            }).join('') : `<div class="empty"><strong>题库还是空的</strong>去创建第一道题目吧</div>`}
          </div>
        </section>

        <section class="section">
          <div class="section__head">
            <h2 class="section__title">近期比赛</h2>
            <a class="section__more" href="#/contests">全部比赛 →</a>
          </div>
          <div class="card">
            ${showContests.length ? showContests.map((c) => {
              const st = contestStatus(c);
              return `<div class="contest-card">
                <div class="contest-card__top">
                  <a class="contest-card__title" href="#/contest/${c.id}">${esc(c.title)}</a>
                  <span class="pill ${st.cls}">${st.label}</span>
                </div>
                <div class="contest-card__time">${fmtDate(c.start_at)} → ${fmtDate(c.end_at)} · ${c.rule === 'oi' ? 'OI 赛制' : 'ICPC 赛制'} · ${(c.problems || []).length} 题</div>
              </div>`;
            }).join('') : `<div class="empty"><strong>暂无比赛</strong>比赛会在这里出现</div>`}
          </div>
        </section>
      </div>

      <aside>
        <section class="section" style="margin-top:0">
          <div class="section__head">
            <h2 class="section__title">排行榜</h2>
            <a class="section__more" href="#/rank">完整榜单 →</a>
          </div>
          <div class="card card--pad">
            ${top.length ? top.map((u, i) => `<div class="rank-mini">
              <div class="rank-mini__no ${i < 3 ? 'top' : ''}">${i + 1}</div>
              ${avatarHtml(u.username)}
              <a class="rank-mini__name" href="#/user/${encodeURIComponent(u.owner_id)}">${esc(u.username || '匿名同学')}</a>
              <div class="rank-mini__score">${ratingOf(u)}</div>
            </div>`).join('') : `<div class="empty" style="padding:20px 0"><strong>还没有排名</strong>登录并提交第一份代码</div>`}
          </div>
        </section>

        <section class="section">
          <div class="section__head"><h2 class="section__title">我的进度</h2></div>
          <div class="card card--pad">
            ${isLoggedIn() ? `
              <div style="display:flex;align-items:center;gap:14px;margin-bottom:14px">
                ${avatarHtml(displayName(state.session.user, state.profile), 'avatar--lg')}
                <div style="min-width:0">
                  <div style="font-weight:700;font-size:15px">${esc(displayName(state.session.user, state.profile))}</div>
                  <div style="font-size:12px;color:var(--muted)">Lv.${lv.level} · ${esc(lv.title)}</div>
                </div>
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
                <div><b style="font-size:19px;font-weight:800">${num(state.profile?.solved)}</b><div style="font-size:11.5px;color:var(--muted)">已通过题目</div></div>
                <div><b style="font-size:19px;font-weight:800">${num(state.profile?.submit_count)}</b><div style="font-size:11.5px;color:var(--muted)">累计提交</div></div>
                <div><b style="font-size:19px;font-weight:800">${num(state.profile?.exp)}</b><div style="font-size:11.5px;color:var(--muted)">经验值</div></div>
                <div><b style="font-size:19px;font-weight:800">${ratingOf(state.profile)}</b><div style="font-size:11.5px;color:var(--muted)">评分</div></div>
              </div>
              <div style="margin-top:14px">
                <div style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--muted);margin-bottom:5px">
                  <span>升级进度</span><span>${lv.next ? `${lv.exp}/${lv.next}` : '已满级'}</span>
                </div>
                <div style="height:6px;border-radius:99px;background:#eef1f8;overflow:hidden">
                  <div style="height:100%;width:${Math.round(lv.progress * 100)}%;background:linear-gradient(90deg,#2f6fed,#7c5cff)"></div>
                </div>
              </div>
              <a class="btn" href="#/user/me" style="width:100%;margin-top:14px">进入个人主页</a>
            ` : `
              <div class="empty" style="padding:14px 0">
                <strong>登录以记录进度</strong>
                <div style="margin-top:12px"><button class="btn btn--primary" id="home-login">立即登录</button></div>
              </div>`}
          </div>
        </section>
      </aside>
    </div>
  </div>`;

  const checkinBtn = root.querySelector('#btn-checkin');
  if (checkinBtn) {
    checkinBtn.addEventListener('click', async () => {
      if (!isLoggedIn()) { openLogin(); return; }
      checkinBtn.disabled = true;
      checkinBtn.innerHTML = '<span class="spinner"></span> 打卡中…';
      try {
        const r = await doCheckin();
        if (r.already) {
          toast('今天已经打过卡啦', 'ok');
        } else {
          toast(`打卡成功，经验 +${r.exp}，已连续 ${r.streak} 天`, 'ok');
        }
        await render(root);
      } catch (e) {
        checkinBtn.disabled = false;
        checkinBtn.textContent = '立即打卡';
        toast(e.message || '打卡失败，请稍后重试', 'err');
      }
    });
  }
  root.querySelector('#home-login')?.addEventListener('click', () => openLogin());
}
