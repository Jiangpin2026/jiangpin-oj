import { esc, num, fmtDate, timeAgo, isLoggedIn, toast, go, avatarHtml, state } from '../core.js';
import {
  getContest, listSubmissions, listContestSubmissions, registerContest,
  getMyRegistration, countRegistrations, getProblem,
} from '../data.js';
import { openLogin } from '../layout.js';
import { statusMeta } from '../judge.js';
import { contestStatus } from './contests.js';

const MONTHS = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];

function countdownText(target) {
  const diff = target - Date.now();
  if (diff <= 0) return '00:00:00';
  const d = Math.floor(diff / 86400000);
  const h = Math.floor((diff % 86400000) / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  const s = Math.floor((diff % 60000) / 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return (d > 0 ? `${d} 天 ` : '') + `${pad(h)}:${pad(m)}:${pad(s)}`;
}

function computeStandings(contest, problems, subs) {
  const start = new Date(contest.start_at).getTime();
  const labelOf = new Map((contest.problems || []).map((p) => [Number(p.problem_id), p.label]));
  const users = new Map();

  for (const sub of subs) {
    const key = sub.owner_id || 'unknown';
    let u = users.get(key);
    if (!u) {
      u = { owner_id: key, name: sub.owner_name || '匿名同学', per: new Map(), totalScore: 0 };
      users.set(key, u);
    }
    const pid = Number(sub.problem_id);
    let cell = u.per.get(pid);
    if (!cell) { cell = { wrong: 0, acAt: null, score: 0 }; u.per.set(pid, cell); }
    if (cell.acAt === null) {
      if (sub.status === 'AC') {
        cell.acAt = Math.max(0, Math.round((new Date(sub.created_at).getTime() - start) / 60000));
        cell.score = Math.max(cell.score, num(sub.score, 100));
      } else {
        cell.wrong += 1;
      }
    }
  }

  const rows = Array.from(users.values()).map((u) => {
    let solved = 0, penalty = 0, score = 0;
    for (const cell of u.per.values()) {
      score += cell.score;
      if (cell.acAt !== null) {
        solved += 1;
        penalty += cell.acAt + cell.wrong * 20;
      }
    }
    return { ...u, solved, penalty, score };
  });

  if (contest.rule === 'oi') {
    rows.sort((a, b) => b.score - a.score || a.penalty - b.penalty);
  } else {
    rows.sort((a, b) => b.solved - a.solved || a.penalty - b.penalty);
  }
  return { rows, labelOf };
}

export async function render(root, params) {
  const id = num(params.get('id'), 0);
  if (!id) { root.innerHTML = `<div class="container"><div class="empty">比赛不存在</div></div>`; return; }

  root.innerHTML = `<div class="container" style="padding:60px 0;text-align:center"><span class="spinner"></span></div>`;
  let contest;
  try {
    contest = await getContest(id);
  } catch (e) {
    root.innerHTML = `<div class="container"><div class="empty">${esc(e.message)}</div></div>`;
    return;
  }
  if (!contest) {
    root.innerHTML = `<div class="container"><div class="notfound"><b>404</b><p style="color:var(--muted)">比赛不存在</p><a class="btn btn--primary" href="#/contests">返回比赛列表</a></div></div>`;
    return;
  }

  const entries = contest.problems || [];
  const problemRows = await Promise.all(
    entries.map(async (e) => {
      const p = await getProblem(e.problem_id).catch(() => null);
      return p ? { ...p, label: e.label } : null;
    })
  );
  const problems = problemRows.filter(Boolean);
  const [regCount, myReg, subs] = await Promise.all([
    countRegistrations(id).catch(() => 0),
    getMyRegistration(id).catch(() => null),
    listContestSubmissions(id).catch(() => []),
  ]);

  const st = contestStatus(contest);
  const startMs = new Date(contest.start_at).getTime();
  const endMs = new Date(contest.end_at).getTime();
  const d = new Date(contest.start_at);

  root.innerHTML = `
  <div class="container">
    <div class="contest-head">
      <div class="contest-head__inner">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <span class="pill" style="background:rgba(255,255,255,.18);border-color:rgba(255,255,255,.3);color:#fff">${contest.rule === 'oi' ? 'OI 赛制' : 'ICPC 赛制'}</span>
          <span class="pill" style="background:rgba(255,255,255,.18);border-color:rgba(255,255,255,.3);color:#fff">${st.label}</span>
          <span class="pill" style="background:rgba(255,255,255,.18);border-color:rgba(255,255,255,.3);color:#fff">${regCount} 人报名</span>
        </div>
        <h1>${esc(contest.title)}</h1>
        <div style="font-size:13px;color:rgba(255,255,255,.86)">主办：${esc(contest.owner_name || 'Jiangpin 官方')} · ${d.getFullYear()} 年 ${MONTHS[d.getMonth()]}${d.getDate()} 日</div>
        <div class="contest-head__meta">
          <span>开始 <b>${fmtDate(contest.start_at)}</b></span>
          <span>结束 <b>${fmtDate(contest.end_at)}</b></span>
          <span>赛题 <b>${problems.length}</b> 道</span>
        </div>
        <div style="margin-top:18px;display:flex;align-items:center;gap:16px;flex-wrap:wrap">
          <div>
            <div style="font-size:11.5px;color:rgba(255,255,255,.7);letter-spacing:.5px">${st.key === 'upcoming' ? '距开始' : st.key === 'running' ? '距结束' : '已结束'}</div>
            <div class="countdown" id="countdown">${st.key === 'upcoming' ? countdownText(startMs) : st.key === 'running' ? countdownText(endMs) : '—'}</div>
          </div>
          ${st.key === 'ended'
            ? '<button class="btn btn--light" disabled>比赛已结束</button>'
            : (isLoggedIn()
              ? (myReg
                ? `<button class="btn btn--light" disabled>✓ 已报名</button>`
                : `<button class="btn btn--light" id="btn-register">报名参赛</button>`)
              : `<button class="btn btn--light" id="btn-register">登录后报名</button>`)}
          ${st.key === 'running' && problems.length ? `<a class="btn btn--outline" href="#/problem/${problems[0].id}?contest=${id}">开始作答</a>` : ''}
        </div>
      </div>
    </div>

    <div class="tabs" id="c-tabs">
      <button class="tab is-active" data-tab="problems">赛题</button>
      <button class="tab" data-tab="board">排行榜</button>
      <button class="tab" data-tab="mine">我的提交</button>
      <button class="tab" data-tab="about">比赛说明</button>
    </div>

    <div id="c-body"></div>
  </div>`;

  /* 倒计时 */
  const countdownEl = root.querySelector('#countdown');
  if (countdownEl && st.key !== 'ended') {
    const target = st.key === 'upcoming' ? startMs : endMs;
    const timer = setInterval(() => {
      if (!document.body.contains(countdownEl)) { clearInterval(timer); return; }
      countdownEl.textContent = countdownText(target);
    }, 1000);
  }

  /* 报名 */
  root.querySelector('#btn-register')?.addEventListener('click', async (e) => {
    if (!isLoggedIn()) { openLogin(); return; }
    if (st.key === 'ended') { toast('比赛已结束，报名通道已关闭', 'err'); return; }
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = '报名中…';
    try {
      await registerContest(id);
      toast('报名成功，祝你 AK', 'ok');
      btn.textContent = '✓ 已报名';
    } catch (err) {
      btn.disabled = false;
      btn.textContent = '报名参赛';
      toast(err.message || '报名失败', 'err');
    }
  });

  const body = root.querySelector('#c-body');
  const standings = computeStandings(contest, problems, subs);

  function paintProblems() {
    body.innerHTML = `
      <div class="card">
        <div class="table-wrap">
          <table class="tbl">
            <thead><tr><th style="width:60px">题号</th><th>题目</th><th style="width:130px">难度</th><th style="width:110px">通过人数</th><th style="width:100px"></th></tr></thead>
            <tbody>
              ${problems.map((p) => {
                const acCount = standings.rows.filter((r) => r.per.get(Number(p.id))?.acAt !== null && r.per.get(Number(p.id))).length;
                return `<tr>
                  <td><span class="pill pill--blue">${esc(p.label)}</span></td>
                  <td><a class="tbl__title" href="#/problem/${p.id}?contest=${id}">${esc(p.title)}</a>
                      <div style="font-size:11.5px;color:var(--muted)">${(p.tags || []).slice(0, 3).join(' · ')}</div></td>
                  <td>${esc(['', '入门', '普及−', '普及/提高−', '普及+/提高', '提高+/省选−', '省选/NOI−', 'NOI/NOI+'][num(p.difficulty, 1)])}</td>
                  <td class="num">${acCount} 人</td>
                  <td style="text-align:right"><a class="btn btn--sm" href="#/problem/${p.id}?contest=${id}">去做题</a></td>
                </tr>`;
              }).join('') || '<tr><td colspan="5" class="empty">这场比赛还没有配置赛题</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>`;
  }

  function paintBoard() {
    const labels = (contest.problems || []).map((p) => p.label);
    const rows = standings.rows;
    body.innerHTML = `
      <div class="card">
        <div class="table-wrap">
          <table class="tbl">
            <thead><tr>
              <th style="width:60px">排名</th><th>选手</th>
              <th style="width:90px">${contest.rule === 'oi' ? '总分' : '通过'}</th>
              <th style="width:90px">${contest.rule === 'oi' ? '评测数' : '罚时'}</th>
              ${labels.map((l) => `<th style="width:64px;text-align:center">${esc(l)}</th>`).join('')}
            </tr></thead>
            <tbody>
              ${rows.length ? rows.map((r, i) => `<tr>
                <td><span class="medal ${i < 3 ? 'medal--' + (i + 1) : ''}">${i + 1}</span></td>
                <td><span style="display:flex;align-items:center;gap:8px">${avatarHtml(r.name)}<span style="font-weight:600">${esc(r.name)}</span></span></td>
                <td class="num" style="font-weight:700;color:var(--brand)">${contest.rule === 'oi' ? r.score : r.solved}</td>
                <td class="num" style="color:var(--muted)">${contest.rule === 'oi' ? r.per.size : r.penalty}</td>
                ${(contest.problems || []).map((p) => {
                  const cell = r.per.get(Number(p.problem_id));
                  if (!cell) return '<td style="text-align:center;color:#cfd6e2">·</td>';
                  if (cell.acAt !== null) {
                    return `<td style="text-align:center;color:var(--green);font-weight:700;font-size:12px">+${cell.wrong || ''}<div style="font-size:10.5px;font-weight:500;color:var(--muted)">${cell.acAt}′</div></td>`;
                  }
                  return `<td style="text-align:center;color:var(--red);font-size:12px">−${cell.wrong}</td>`;
                }).join('')}
              </tr>`).join('') : `<tr><td colspan="${4 + labels.length}" class="empty"><strong>还没有人提交</strong>成为第一个登上榜单的选手</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
      <p style="font-size:12px;color:var(--muted);margin-top:10px">
        ${contest.rule === 'oi' ? 'OI 赛制：按总分排名，同分按评测次数少的优先。' : 'ICPC 赛制：按通过题数排名，通过题数相同时罚时（每题用时 + 每次错误 20 分钟）少的优先。'}
      </p>`;
  }

  async function paintMine() {
    if (!isLoggedIn()) {
      body.innerHTML = `<div class="card card--pad" style="text-align:center;padding:40px">
        <p style="color:var(--muted);margin:0 0 16px">登录后查看你在这场比赛中的提交</p>
        <button class="btn btn--primary" id="mine-login">登录</button></div>`;
      body.querySelector('#mine-login').onclick = () => openLogin();
      return;
    }
    body.innerHTML = `<div style="padding:30px;text-align:center"><span class="spinner"></span></div>`;
    const res = await listSubmissions({ contestId: id, mine: true, size: 30 }).catch(() => ({ rows: [] }));
    body.innerHTML = `<div class="card">${res.rows.length ? `
      <div class="table-wrap"><table class="tbl">
        <thead><tr><th>#</th><th>题目</th><th>状态</th><th>得分</th><th>耗时</th><th>时间</th></tr></thead>
        <tbody>${res.rows.map((r) => {
          const m = statusMeta(r.status);
          const label = (contest.problems || []).find((p) => Number(p.problem_id) === Number(r.problem_id))?.label || '?';
          return `<tr>
            <td class="tbl__id">R${r.id}</td>
            <td><a href="#/problem/${r.problem_id}?contest=${id}" style="font-weight:600">${esc(label)} 题</a></td>
            <td><span class="pill ${r.status === 'AC' ? 'pill--green' : 'pill--red'}">${m.short}</span></td>
            <td class="num">${num(r.score)}</td>
            <td class="num">${num(r.time_ms)} ms</td>
            <td style="color:var(--muted);font-size:12px">${timeAgo(r.created_at)}</td>
          </tr>`;
        }).join('')}</tbody>
      </table></div>` : `<div class="empty"><strong>还没有提交</strong>比赛进行中时提交的代码会自动计入赛绩</div>`}</div>`;
  }

  function paintAbout() {
    body.innerHTML = `<div class="card card--pad">
      <div class="prose">${contest.description ? esc(contest.description).replace(/\n/g, '<br>') : '<p style="color:var(--muted)">这场比赛没有额外说明。</p>'}</div>
      <div style="margin-top:18px;padding-top:16px;border-top:1px solid var(--border);font-size:12.5px;color:var(--muted);line-height:1.9">
        <div>比赛时间：${fmtDate(contest.start_at)} — ${fmtDate(contest.end_at)}</div>
        <div>赛制：${contest.rule === 'oi' ? 'OI（总分制）' : 'ICPC（罚时制）'}</div>
        <div>报名人数：${regCount} 人</div>
      </div>
    </div>`;
  }

  paintProblems();
  root.querySelectorAll('#c-tabs .tab').forEach((tab) => {
    tab.onclick = () => {
      root.querySelectorAll('#c-tabs .tab').forEach((t) => t.classList.toggle('is-active', t === tab));
      const k = tab.dataset.tab;
      if (k === 'problems') paintProblems();
      if (k === 'board') paintBoard();
      if (k === 'mine') paintMine();
      if (k === 'about') paintAbout();
    };
  });
}
