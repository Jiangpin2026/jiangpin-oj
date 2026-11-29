import { esc, num, timeAgo, fmtDate, isLoggedIn, toast } from '../core.js';
import { listSubmissions, myUid } from '../data.js';
import { cloud } from '../core.js';
import { openModal, openLogin } from '../layout.js';
import { statusMeta, LANGUAGE } from '../judge.js';

const STATUS_FILTERS = [
  ['', '全部状态'],
  ['AC', 'AC 通过'],
  ['WA', 'WA 答案错误'],
  ['TLE', 'TLE 超时'],
  ['RE', 'RE 运行错误'],
];

export async function render(root, params) {
  const mine = params.get('mine') === '1' || params.get('mine') === 'true';
  const problemId = num(params.get('problem'), 0);
  let status = params.get('status') || '';
  let page = num(params.get('page'), 1) || 1;

  root.innerHTML = `
    <div class="container">
      <div class="page-head">
        <div>
          <h1>评测记录</h1>
          <p>每一次提交都会留下痕迹，包括那些没通过的。</p>
        </div>
        <div class="chips">
          <a class="chip ${!mine ? 'is-active' : ''}" href="#/submissions${problemId ? `?problem=${problemId}` : ''}">全部提交</a>
          <a class="chip ${mine ? 'is-active' : ''}" href="#/submissions?mine=1">我的提交</a>
        </div>
      </div>
      <div class="filters">
        <div class="chips" id="s-chips">
          ${STATUS_FILTERS.map(([k, v]) => `<button class="chip ${status === k ? 'is-active' : ''}" data-status="${k}">${v}</button>`).join('')}
        </div>
        <div style="flex:1"></div>
        ${problemId ? `<span class="pill pill--blue">只看 P${problemId}</span>` : ''}
      </div>
      <div class="card"><div id="s-area"><div style="padding:44px;text-align:center"><span class="spinner"></span></div></div></div>
    </div>`;

  const area = root.querySelector('#s-area');

  async function load() {
    area.innerHTML = `<div style="padding:44px;text-align:center"><span class="spinner"></span></div>`;
    if (mine && !isLoggedIn()) {
      area.innerHTML = `<div class="empty"><strong>登录后查看自己的提交</strong>
        <div style="margin-top:14px"><button class="btn btn--primary" id="s-login">登录</button></div></div>`;
      area.querySelector('#s-login').onclick = () => openLogin();
      return;
    }

    let res;
    try {
      let q = cloud.database.from('submissions').select('*', { count: 'exact' });
      if (mine) q = q.eq('owner_id', myUid());
      if (problemId) q = q.eq('problem_id', problemId);
      if (status) q = q.eq('status', status);
      const from = (page - 1) * 20;
      const r = await q.order('id', { ascending: false }).range(from, from + 19);
      if (r.error) throw new Error(r.error.message);
      res = { rows: r.data || [], total: r.count ?? 0 };
    } catch (e) {
      area.innerHTML = `<div class="empty"><strong>加载失败</strong>${esc(e.message)}</div>`;
      return;
    }

    const ids = [...new Set(res.rows.map((r) => r.problem_id))];
    let titles = new Map();
    if (ids.length) {
      const pr = await cloud.database.from('problems').select('id, title').in('id', ids);
      if (!pr.error) titles = new Map((pr.data || []).map((p) => [Number(p.id), p.title]));
    }

    const pages = Math.max(1, Math.ceil(res.total / 20));
    area.innerHTML = res.rows.length ? `
      <div class="table-wrap">
        <table class="tbl">
          <thead><tr>
            <th style="width:80px">提交号</th><th>题目</th><th style="width:170px">用户</th>
            <th style="width:130px">状态</th><th style="width:80px">得分</th>
            <th style="width:90px">耗时</th><th style="width:90px">语言</th><th style="width:110px">时间</th>
          </tr></thead>
          <tbody>
            ${res.rows.map((r) => {
              const m = statusMeta(r.status);
              const cls = r.status === 'AC' ? 'pill--green' : r.status === 'WA' ? 'pill--red' : r.status === 'JUDGING' ? 'pill--blue' : 'pill--amber';
              return `<tr data-sub="${r.id}" style="cursor:pointer">
                <td class="tbl__id"><a href="#/submission/${r.id}" style="color:var(--brand);font-weight:600">R${r.id}</a></td>
                <td><a class="tbl__title" href="#/problem/${r.problem_id}">${esc(titles.get(Number(r.problem_id)) || `P${r.problem_id}`)}</a></td>
                <td>${esc(r.owner_name || '匿名同学')}</td>
                <td><span class="pill ${cls}">${m.short} · ${m.text}</span></td>
                <td class="num">${num(r.score)}</td>
                <td class="num">${num(r.time_ms)} ms</td>
                <td style="color:var(--muted);font-size:12px">${esc(r.language === 'cpp' ? 'C++' : (r.language || 'C++'))}</td>
                <td style="color:var(--muted);font-size:12px">${timeAgo(r.created_at)}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
      <div class="pager">
        <button data-go="${page - 1}" ${page <= 1 ? 'disabled' : ''}>上一页</button>
        <span style="font-size:12.5px;color:var(--muted);padding:0 8px">第 ${page} / ${pages} 页 · 共 ${res.total} 条</span>
        <button data-go="${page + 1}" ${page >= pages ? 'disabled' : ''}>下一页</button>
      </div>` : `<div class="empty"><strong>没有符合条件的提交</strong>去题库挑一道题试试吧</div>`;

    area.querySelectorAll('[data-sub]').forEach((tr) => {
      tr.onclick = (e) => {
        if (e.target.closest('a')) return; // 点链接就跳转，不弹窗
        const row = res.rows.find((r) => String(r.id) === tr.dataset.sub);
        showDetail(row, titles.get(Number(row.problem_id)));
      };
    });
    area.querySelectorAll('[data-go]').forEach((b) => {
      b.onclick = () => {
        const p = num(b.dataset.go, 1);
        if (p < 1 || p > pages || p === page) return;
        page = p;
        load();
      };
    });
  }

  function showDetail(r, title) {
    const m = statusMeta(r.status);
    const cls = r.status === 'AC' ? 'verdict--ac' : r.status === 'WA' ? 'verdict--wa' : r.status === 'TLE' ? 'verdict--tle' : 'verdict--re';
    openModal({
      title: `提交 R${r.id}`,
      subtitle: `${title || 'P' + r.problem_id} · ${esc(r.owner_name || '匿名同学')} · ${fmtDate(r.created_at)}`,
      wide: true,
      body: `
        <div class="verdict ${cls}" style="margin-bottom:14px">
          <div class="verdict__icon">${r.status === 'AC' ? '🎉' : r.status === 'WA' ? '❌' : r.status === 'TLE' ? '⏱' : '⚠️'}</div>
          <div><b>${m.label} · ${m.text}</b>
            <small>得分 ${num(r.score)} · 通过 ${num(r.passed)}/${num(r.total)} · 耗时 ${num(r.time_ms)} ms</small>
            ${r.message ? `<small style="display:block;opacity:.9">${esc(r.message)}</small>` : ''}
          </div>
        </div>
        <div style="font-size:12px;color:var(--muted);margin-bottom:6px">代码（${esc(r.language === 'cpp' ? 'C++' : (r.language || 'C++'))}）</div>
        <pre style="background:#f7f9fd;border:1px solid var(--border);border-radius:10px;padding:14px;overflow:auto;max-height:46vh;font-family:var(--mono);font-size:12.5px;line-height:1.7;margin:0">${esc(r.code || '')}</pre>`,
    });
  }

  root.querySelectorAll('#s-chips .chip').forEach((chip) => {
    chip.onclick = () => {
      status = chip.dataset.status;
      page = 1;
      root.querySelectorAll('#s-chips .chip').forEach((c) => c.classList.toggle('is-active', c === chip));
      load();
    };
  });

  await load();
}
