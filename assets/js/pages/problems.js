import { esc, num, diffHtml, diffInfo, DIFFICULTIES, TAGS, debounce, isLoggedIn, toast } from '../core.js';
import { listProblems, submissionStats, getSolvedIds, getFavoriteMap, randomProblemId } from '../data.js';

export async function render(root, params = new URLSearchParams()) {
  const opts = {
    page: num(params.get('page'), 1) || 1,
    keyword: params.get('q') || '',
    difficulty: num(params.get('diff'), 0),
    tag: params.get('tag') || '',
    size: 20,
  };

  root.innerHTML = `
    <div class="container">
      <div class="page-head">
        <div>
          <h1>题库</h1>
          <p>按难度与标签筛选，挑一道开始今天的练习。</p>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button class="btn" id="btn-random">🎲 随机跳题</button>
          <a class="btn btn--primary" href="#/create">+ 创建题目</a>
        </div>
      </div>

      <div class="filters">
        <div class="chips" id="diff-chips">
          <button class="chip ${!opts.difficulty ? 'is-active' : ''}" data-diff="0">全部难度</button>
          ${DIFFICULTIES.map((d) => `<button class="chip ${opts.difficulty === d.v ? 'is-active' : ''}" data-diff="${d.v}">${esc(d.name)}</button>`).join('')}
        </div>
        <div style="flex:1"></div>
        <button class="chip" id="btn-todo" title="只看我标记为待做的题">只看待做</button>
        <select class="select" id="tag-select">
          <option value="">全部标签</option>
          ${TAGS.map((t) => `<option value="${esc(t)}" ${opts.tag === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}
        </select>
        <input class="input" id="kw-input" style="width:210px;height:32px" placeholder="搜索题目标题" value="${esc(opts.keyword)}" />
      </div>

      <div id="dist-area"></div>

      <div class="card">
        <div id="list-area">
          <div style="padding:40px;text-align:center"><span class="spinner"></span></div>
        </div>
      </div>
    </div>`;

  const area = root.querySelector('#list-area');
  const kwInput = root.querySelector('#kw-input');
  const todoBtn = root.querySelector('#btn-todo');
  const distArea = root.querySelector('#dist-area');
  let statsMap = new Map();
  let solved = new Set();
  let favMap = new Map();
  let todoOnly = false;

  root.querySelector('#btn-random').onclick = async () => {
    const id = await randomProblemId();
    if (id) location.hash = `#/problem/${id}`;
    else toast('题库里还没有题目');
  };

  todoBtn.onclick = () => {
    if (!isLoggedIn()) return toast('登录后才能记录待做');
    todoOnly = !todoOnly;
    todoBtn.classList.toggle('is-active', todoOnly);
    load();
  };

  const buildQuery = () => {
    const q = new URLSearchParams();
    if (opts.keyword) q.set('q', opts.keyword);
    if (opts.difficulty) q.set('diff', String(opts.difficulty));
    if (opts.tag) q.set('tag', opts.tag);
    if (opts.page > 1) q.set('page', String(opts.page));
    return q.toString();
  };

  const syncUrl = () => {
    const q = buildQuery();
    const next = '#/problems' + (q ? '?' + q : '');
    if (location.hash !== next) history.replaceState(null, '', next);
  };

  async function load() {
    area.innerHTML = `<div style="padding:40px;text-align:center"><span class="spinner"></span></div>`;
    try {
      const [res, sm, favs, all] = await Promise.all([
        listProblems({ ...opts }),
        submissionStats(),
        getFavoriteMap(),
        listProblems({ page: 1, size: 200 }),
      ]);
      statsMap = sm;
      favMap = favs;
      solved = await getSolvedIds();
      paintDist(all.rows || []);
      paint(res);
      syncUrl();
    } catch (e) {
      area.innerHTML = `<div class="empty"><strong>题目加载失败</strong>${esc(e.message || '请稍后重试')}</div>`;
    }
  }

  /* 难度分布小条形图 */
  function paintDist(rows) {
    if (!rows.length) { distArea.innerHTML = ''; return; }
    const buckets = DIFFICULTIES.map((d) => ({ ...d, n: rows.filter((p) => Number(p.difficulty) === d.v).length }));
    const max = Math.max(1, ...buckets.map((b) => b.n));
    const total = rows.length;
    distArea.innerHTML = `
      <div class="dist">
        <span class="dist__label">难度分布 <b>${total}</b> 题</span>
        ${buckets.map((b) => `
          <div class="dist__item" title="${esc(b.name)}：${b.n} 题">
            <div class="dist__bar dist__bar--${b.cls}" style="height:${Math.max(6, Math.round((b.n / max) * 34))}px"></div>
            <span>${b.n}</span>
          </div>`).join('')}
        <span class="dist__legend">${DIFFICULTIES.map((d) => `<i class="dist__dot dist__dot--${d.cls}"></i>`).join('')}入门 → NOI</span>
      </div>`;
  }

  function paint(res) {
    let rows = res.rows;
    if (todoOnly) rows = rows.filter((p) => favMap.get(Number(p.id)) === 'todo');
    const total = todoOnly ? rows.length : res.total;
    const pages = Math.max(1, Math.ceil(total / opts.size));
    const start = (opts.page - 1) * opts.size;

    if (!rows.length) {
      area.innerHTML = todoOnly
        ? `<div class="empty"><strong>待做清单是空的</strong>在题目页点「加入待做」，之后就能在这里按顺序刷</div>`
        : `<div class="empty"><strong>没有匹配的题目</strong>换个筛选条件试试，或者自己创建一道</div>`;
      return;
    }

    const pageBtns = [];
    const maxShow = 7;
    let from = Math.max(1, opts.page - 3);
    let to = Math.min(pages, from + maxShow - 1);
    from = Math.max(1, to - maxShow + 1);
    for (let p = from; p <= to; p++) {
      pageBtns.push(`<button data-page="${p}" class="${p === opts.page ? 'is-active' : ''}">${p}</button>`);
    }

    area.innerHTML = `
      <div class="table-wrap">
        <table class="tbl">
          <thead>
            <tr>
              <th style="width:56px">状态</th>
              <th style="width:80px">题号</th>
              <th>题目</th>
              <th style="width:120px">难度</th>
              <th style="width:180px">标签</th>
              <th style="width:96px">通过率</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((p) => {
              const s = statsMap.get(p.id) || { total: 0, ac: 0 };
              const rate = s.total ? Math.round((s.ac / s.total) * 100) : 0;
              const done = solved.has(Number(p.id));
              return `<tr>
                <td>${done ? '<span class="pill pill--green" style="padding:0 7px;height:20px">✓</span>' : '<span style="color:#c8cfdd">—</span>'}</td>
                <td class="tbl__id">P${p.id}</td>
                <td><a class="tbl__title" href="#/problem/${p.id}">${esc(p.title)}</a>
                  ${favMap.get(Number(p.id)) === 'todo' ? '<span class="tag tag--todo">待做</span>' : ''}
                  ${favMap.get(Number(p.id)) === 'star' ? '<span class="tag tag--star">★</span>' : ''}
                </td>
                <td>${diffHtml(p.difficulty)}</td>
                <td>${(p.tags || []).slice(0, 3).map((t) => `<span class="tag">${esc(t)}</span>`).join('') || '<span style="color:#c8cfdd">—</span>'}</td>
                <td class="num" style="color:${rate >= 60 ? 'var(--green)' : rate > 0 ? 'var(--amber)' : 'var(--muted)'};font-weight:600">${rate}%<span style="color:var(--muted);font-weight:400;font-size:11.5px"> · ${s.ac}/${s.total}</span></td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;padding:6px 14px 0;font-size:12px;color:var(--muted)">
        <span>${todoOnly ? `待做清单共 ${total} 道题` : `共 ${total} 道题 · 第 ${start + 1}-${Math.min(start + opts.size, total)} 条`}</span>
        ${isLoggedIn() ? `<span>已通过 ${solved.size} 题</span>` : '<span>登录后可记录通过状态</span>'}
      </div>
      ${todoOnly ? '' : `<div class="pager">
        <button data-page="${opts.page - 1}" ${opts.page <= 1 ? 'disabled' : ''}>上一页</button>
        ${pageBtns.join('')}
        <button data-page="${opts.page + 1}" ${opts.page >= pages ? 'disabled' : ''}>下一页</button>
      </div>`}`;

    area.querySelectorAll('[data-page]').forEach((b) => {
      b.onclick = () => {
        const p = num(b.dataset.page, 1);
        if (p === opts.page || p < 1 || p > pages) return;
        opts.page = p;
        load();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      };
    });
  }

  root.querySelectorAll('#diff-chips .chip').forEach((chip) => {
    chip.onclick = () => {
      opts.difficulty = num(chip.dataset.diff, 0);
      opts.page = 1;
      root.querySelectorAll('#diff-chips .chip').forEach((c) => c.classList.toggle('is-active', c === chip));
      load();
    };
  });

  root.querySelector('#tag-select').onchange = (e) => {
    opts.tag = e.target.value;
    opts.page = 1;
    load();
  };

  kwInput.addEventListener('input', debounce(() => {
    opts.keyword = kwInput.value.trim();
    opts.page = 1;
    load();
  }, 320));

  await load();
}
