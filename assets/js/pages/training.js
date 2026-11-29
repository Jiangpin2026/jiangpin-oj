import { esc, num, diffHtml, diffInfo, isLoggedIn, go } from '../core.js';
import { listProblemSets, getProblemSet, listProblems, getSolvedIds } from '../data.js';

/* 把题单里的题目 id 映射成题目行 */
async function loadProblemMap() {
  const page = await listProblems({ page: 1, size: 200 }).catch(() => ({ rows: [] }));
  const map = new Map();
  for (const p of page.rows || []) map.set(Number(p.id), p);
  return map;
}

export async function render(root, params = new URLSearchParams()) {
  const id = params.get('id');
  if (id) return renderDetail(root, id);
  return renderList(root);
}

/* ==================== 列表 ==================== */
async function renderList(root) {
  root.innerHTML = `
    <div class="container">
      <div class="page-head">
        <div>
          <h1>题单</h1>
          <p>按主题刷题，比乱序做题更容易形成体系。每个题单都有进度记录。</p>
        </div>
        <a class="btn" href="#/problems">去题库挑题</a>
      </div>
      <div id="set-area"><div style="padding:40px;text-align:center"><span class="spinner"></span></div></div>
    </div>`;

  const area = root.querySelector('#set-area');
  let sets = [];
  let solved = new Set();
  let problemMap = new Map();

  try {
    [sets, solved, problemMap] = await Promise.all([
      listProblemSets(),
      isLoggedIn() ? getSolvedIds() : Promise.resolve(new Set()),
      loadProblemMap(),
    ]);
  } catch (e) {
    area.innerHTML = `<div class="empty"><strong>题单加载失败</strong>${esc(e.message || '请稍后重试')}</div>`;
    return;
  }

  if (!sets.length) {
    area.innerHTML = `<div class="empty"><strong>还没有题单</strong>管理员可以在这里整理训练计划</div>`;
    return;
  }

  area.innerHTML = `
    <div class="set-grid">
      ${sets.map((s) => {
        const ids = (s.problem_ids || []).map(Number);
        const done = ids.filter((i) => solved.has(i)).length;
        const pct = ids.length ? Math.round((done / ids.length) * 100) : 0;
        return `<a class="set-card" href="#/training/${s.id}">
          <div class="set-card__head">
            <span class="set-card__title">${esc(s.title)}</span>
            ${diffHtml(s.level || 1)}
          </div>
          <p class="set-card__desc">${esc(s.description || '')}</p>
          <div class="set-card__meta">
            <span>${ids.length} 道题</span>
            <span>${esc(s.owner_name || 'Jiangpin 官方')}</span>
            <span style="margin-left:auto;color:${pct === 100 ? 'var(--green)' : 'var(--muted)'};font-weight:600">
              ${done}/${ids.length}${pct === 100 ? ' · 已完成' : ''}
            </span>
          </div>
          <div class="set-bar"><i style="width:${pct}%"></i></div>
        </a>`;
      }).join('')}
    </div>`;
}

/* ==================== 详情 ==================== */
async function renderDetail(root, id) {
  root.innerHTML = `<div class="container"><div style="padding:60px;text-align:center"><span class="spinner"></span></div></div>`;

  let set;
  try {
    set = await getProblemSet(id);
  } catch (e) {
    set = null;
  }
  if (!set) {
    root.innerHTML = `<div class="container"><div class="empty" style="margin-top:40px">
      <strong>题单不存在</strong>它可能已被删除
      <div style="margin-top:14px"><a class="btn" href="#/training">返回题单列表</a></div>
    </div></div>`;
    return;
  }

  const [problemMap, solved] = await Promise.all([
    loadProblemMap(),
    isLoggedIn() ? getSolvedIds() : Promise.resolve(new Set()),
  ]);

  const ids = (set.problem_ids || []).map(Number);
  const rows = ids.map((pid) => problemMap.get(pid)).filter(Boolean);
  const done = rows.filter((p) => solved.has(Number(p.id))).length;
  const pct = rows.length ? Math.round((done / rows.length) * 100) : 0;
  const next = rows.find((p) => !solved.has(Number(p.id)));

  root.innerHTML = `
    <div class="container">
      <div class="set-hero">
        <div class="set-hero__main">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <h1 class="set-hero__title">${esc(set.title)}</h1>
            ${diffHtml(set.level || 1)}
          </div>
          <p class="set-hero__desc">${esc(set.description || '')}</p>
          <div class="set-hero__meta">
            <span>共 <b>${rows.length}</b> 题</span>
            <span>已通过 <b style="color:var(--green)">${done}</b></span>
            <span>进度 <b>${pct}%</b></span>
            <span>整理：${esc(set.owner_name || 'Jiangpin 官方')}</span>
          </div>
        </div>
        <div class="set-hero__side">
          <div class="set-ring" style="--pct:${pct}">
            <b>${pct}%</b>
            <small>完成度</small>
          </div>
          ${next
            ? `<a class="btn btn--primary" href="#/problem/${next.id}">${done ? '继续下一题' : '开始练习'}</a>`
            : `<a class="btn" href="#/problems">全部完成，去题库</a>`}
        </div>
      </div>

      <div class="card" style="margin-top:16px">
        <div class="table-wrap">
          <table class="tbl">
            <thead><tr>
              <th style="width:56px">状态</th>
              <th style="width:76px">题号</th>
              <th>题目</th>
              <th style="width:120px">难度</th>
              <th style="width:180px">标签</th>
            </tr></thead>
            <tbody>
              ${rows.map((p) => {
                const ok = solved.has(Number(p.id));
                return `<tr>
                  <td>${ok ? '<span class="pill pill--green" style="padding:0 7px;height:20px">✓</span>' : '<span style="color:#c8cfdd">—</span>'}</td>
                  <td class="tbl__id">P${p.id}</td>
                  <td><a class="tbl__title" href="#/problem/${p.id}">${esc(p.title)}</a></td>
                  <td>${diffHtml(p.difficulty)}</td>
                  <td>${(p.tags || []).slice(0, 3).map((t) => `<span class="tag">${esc(t)}</span>`).join('') || '<span style="color:#c8cfdd">—</span>'}</td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
      ${ids.length > rows.length ? `<p class="admin-hint" style="margin-top:10px">有 ${ids.length - rows.length} 道题已下架或被删除，未显示。</p>` : ''}
      <p style="margin-top:14px"><a class="link-btn" href="#/training">← 返回题单列表</a></p>
    </div>`;
}
