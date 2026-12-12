/* 管理后台：仅管理员可见 */
import {
  esc, num, toast, isAdmin, roleOf, levelOf, diffHtml, DIFFICULTIES, TAGS,
  fmtDate, timeAgo, avatarHtml, state, localMode, go, isLoggedIn,
} from '../core.js';
import { openModal, confirmDialog, applySiteName } from '../layout.js';
import {
  adminListProblems, adminListContests, adminListSubmissions, adminListSolutions,
  adminListProfiles, updateRow, deleteRow, getSettings, saveSettings, getAdminOverview,
  getGlobalStats, ensureProfile, claimAdmin,
} from '../data.js';
import { resetLocalData } from '../localdb.js';
import { judgeBaseUrl, setJudgeBaseUrl, setRuntimeJudgeBase } from '../config.js';

const TABS = [
  { key: 'overview', label: '概览' },
  { key: 'problems', label: '题目管理' },
  { key: 'contests', label: '比赛管理' },
  { key: 'users', label: '用户与权限' },
  { key: 'submissions', label: '评测记录' },
  { key: 'solutions', label: '题解管理' },
  { key: 'settings', label: '站点设置' },
];

const STATUS_TEXT = { public: '公开', private: '隐藏' };
const VERDICT = { AC: '通过', WA: '答案错误', TLE: '超时', RE: '运行错误', CE: '编译错误', PENDING: '判题中' };

function toLocalInput(iso) {
  const d = new Date(iso || Date.now());
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function fromLocalInput(v) {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

function contestPhase(c) {
  const now = Date.now();
  const s = new Date(c.start_at).getTime();
  const e = new Date(c.end_at).getTime();
  if (now < s) return { key: 'upcoming', text: '未开始' };
  if (now > e) return { key: 'ended', text: '已结束' };
  return { key: 'running', text: '进行中' };
}

/* ==================== 入口 ==================== */
export async function render(root, params) {
  if (!isAdmin()) {
    root.innerHTML = `<div class="container"><div class="notfound" style="padding:70px 0">
      <b>403</b>
      <p style="color:var(--muted)">这个页面只有管理员可以访问</p>
      ${isLoggedIn() ? `
        <div class="claim-box">
          <p class="claim-box__hint">
            站点还没有管理员时，<b>首个注册的账号会自动成为管理员</b>。<br />
            如果已经有管理员了，但你的账号还没权限，可以输入管理员启动码激活。
          </p>
          <div class="claim-box__row">
            <input class="input" id="claim-code" placeholder="管理员启动码，例如 JP-XXXX-XXXX" autocomplete="off" />
            <button class="btn btn--primary" id="claim-btn">激活管理员</button>
          </div>
          <div class="claim-box__status" id="claim-status"></div>
        </div>` : '<p style="color:var(--muted);margin-top:6px">请先登录再激活管理员</p>'}
      <a class="btn btn--primary" href="#/">回到首页</a>
    </div></div>`;

    const btn = root.querySelector('#claim-btn');
    const input = root.querySelector('#claim-code');
    const status = root.querySelector('#claim-status');
    if (btn) {
      btn.onclick = async () => {
        btn.disabled = true;
        status.textContent = '正在激活…';
        try {
          const { ok, reason } = await claimAdmin(input.value);
          if (!ok) {
            status.textContent = reason === 'BAD_CODE'
              ? '启动码不正确，或已经被使用过'
              : '激活失败，请刷新页面重试';
            return;
          }
          await ensureProfile();
          toast('已设为管理员，正在进入后台', 'ok');
          await render(root, params);
        } catch (e) {
          status.textContent = `激活失败：${e.message || e}`;
        } finally {
          btn.disabled = false;
        }
      };
    }
    return;
  }

  const tab = TABS.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'overview';

  root.innerHTML = `
    <div class="container admin">
      <div class="admin__head">
        <div>
          <h1 class="admin__title">管理后台</h1>
          <p class="admin__sub">当前身份：<b>${esc(state.profile?.username || '管理员')}</b>
            <span class="pill pill--blue">管理员</span>
            ${localMode ? '<span class="pill pill--amber">本地演示</span>' : ''}
          </p>
        </div>
        <div class="admin__head-act">
          <a class="btn" href="#/">返回站点</a>
        </div>
      </div>
      <div class="admin__tabs">
        ${TABS.map((t) => `<a class="admin__tab ${t.key === tab ? 'is-active' : ''}" href="#/admin?tab=${t.key}">${t.label}</a>`).join('')}
      </div>
      <div class="admin__body" id="admin-body">
        <div class="admin-loading">正在加载…</div>
      </div>
    </div>`;

  const box = root.querySelector('#admin-body');
  const renderers = {
    overview: renderOverview,
    problems: renderProblems,
    contests: renderContests,
    users: renderUsers,
    submissions: renderSubmissions,
    solutions: renderSolutions,
    settings: renderSettings,
  };
  try {
    await renderers[tab](box);
  } catch (e) {
    box.innerHTML = `<div class="admin-empty">加载失败：${esc(e.message)}</div>`;
  }
}

/* ==================== 概览 ==================== */
async function renderOverview(box) {
  const [o, stats, subs] = await Promise.all([
    getAdminOverview(),
    getGlobalStats(),
    adminListSubmissions(8),
  ]);

  const cards = [
    { label: '题目总数', value: o.problems, extra: `隐藏 ${o.hidden}`, href: '#/admin?tab=problems' },
    { label: '注册用户', value: o.users, extra: `管理员 ${o.admins}`, href: '#/admin?tab=users' },
    { label: '提交总数', value: o.submissions, extra: `通过 ${o.accepted}`, href: '#/admin?tab=submissions' },
    { label: '比赛', value: o.contests, extra: `进行中 ${o.runningContests}`, href: '#/admin?tab=contests' },
    { label: '今日打卡', value: o.todayCheckins, extra: `全站用户 ${stats.users}`, href: '#/' },
  ];

  box.innerHTML = `
    <div class="stat-grid">
      ${cards.map((c) => `
        <a class="stat-card" href="${c.href}">
          <span class="stat-card__label">${c.label}</span>
          <b class="stat-card__value">${c.value}</b>
          <span class="stat-card__extra">${c.extra}</span>
        </a>`).join('')}
    </div>

    <div class="admin-cols">
      <section class="admin-panel">
        <h2 class="admin-panel__title">最近提交</h2>
        <div class="admin-list">
          ${subs.length ? subs.map((s) => `
            <div class="admin-list__row">
              <span class="admin-list__main">
                <b>${esc(s.owner_name || '匿名')}</b>
                <span class="muted">提交了题目 #${s.problem_id}</span>
              </span>
              <span class="vt vt--${String(s.status).toLowerCase()}">${VERDICT[s.status] || s.status}</span>
              <span class="admin-list__time">${timeAgo(s.created_at)}</span>
            </div>`).join('') : '<div class="admin-empty">暂无提交</div>'}
        </div>
      </section>

      <section class="admin-panel">
        <h2 class="admin-panel__title">权限矩阵</h2>
        <div class="perm-table">
          <div class="perm-table__head"><span>操作</span><span>游客</span><span>用户</span><span>管理员</span></div>
          ${[
            ['浏览题库 / 比赛', 1, 1, 1],
            ['提交代码 / 打卡', 0, 1, 1],
            ['创建题目 / 比赛', 0, 1, 1],
            ['编辑自己的内容', 0, 1, 1],
            ['编辑他人内容', 0, 0, 1],
            ['隐藏 / 删除题目', 0, 0, 1],
            ['调整用户角色', 0, 0, 1],
            ['站点设置', 0, 0, 1],
          ].map(([name, g, u, a]) => `
            <div class="perm-table__row">
              <span>${name}</span>
              <span>${g ? '✓' : '—'}</span>
              <span>${u ? '✓' : '—'}</span>
              <span>${a ? '✓' : '—'}</span>
            </div>`).join('')}
        </div>
      </section>
    </div>

    <section class="admin-panel">
      <h2 class="admin-panel__title">快捷操作</h2>
      <div class="admin-quick">
        <button class="btn btn--primary" data-quick="problem">新建题目</button>
        <button class="btn" data-quick="contest">新建比赛</button>
        <button class="btn" data-quick="users">管理用户权限</button>
        <button class="btn" data-quick="settings">修改站点公告</button>
      </div>
    </section>`;

  box.querySelectorAll('[data-quick]').forEach((btn) => {
    btn.onclick = () => {
      const map = { problem: '#/admin?tab=problems', contest: '#/admin?tab=contests', users: '#/admin?tab=users', settings: '#/admin?tab=settings' };
      go(map[btn.dataset.quick]);
    };
  });
}

/* ==================== 题目管理 ==================== */
async function renderProblems(box) {
  let rows = await adminListProblems();

  const paint = () => {
    box.innerHTML = `
      <div class="admin-toolbar">
        <input class="input" id="adm-q" placeholder="搜索标题或 ID" value="${esc(box.dataset.q || '')}" style="max-width:280px" />
        <span class="admin-toolbar__count">共 ${rows.length} 道</span>
        <button class="btn btn--primary" id="adm-new">新建题目</button>
      </div>
      <div class="admin-tablewrap">
        <table class="admin-table">
          <thead><tr>
            <th style="width:60px">ID</th><th>标题</th><th style="width:110px">难度</th>
            <th style="width:150px">标签</th><th style="width:80px">状态</th><th style="width:110px">出题人</th>
            <th style="width:150px">操作</th>
          </tr></thead>
          <tbody>
            ${rows.map((p) => `
              <tr>
                <td class="mono">${p.id}</td>
                <td><a href="#/problem/${p.id}" class="admin-link">${esc(p.title)}</a></td>
                <td>${diffHtml(p.difficulty)}</td>
                <td class="muted">${(p.tags || []).slice(0, 3).map(esc).join(' · ') || '—'}</td>
                <td><span class="pill ${p.status === 'public' ? 'pill--green' : 'pill--gray'}">${STATUS_TEXT[p.status] || p.status}</span></td>
                <td class="muted">${esc(p.owner_name || '官方')}</td>
                <td>
                  <button class="link-btn" data-act="edit" data-id="${p.id}">编辑</button>
                  <button class="link-btn" data-act="toggle" data-id="${p.id}">${p.status === 'public' ? '隐藏' : '公开'}</button>
                  <button class="link-btn link-btn--danger" data-act="del" data-id="${p.id}">删除</button>
                </td>
              </tr>`).join('') || '<tr><td colspan="7" class="admin-empty">没有匹配的题目</td></tr>'}
          </tbody>
        </table>
      </div>`;

    box.querySelector('#adm-q').oninput = (e) => {
      const kw = e.target.value.trim().toLowerCase();
      box.dataset.q = e.target.value;
      const all = box._all || rows;
      const filtered = kw ? all.filter((p) => String(p.id) === kw || p.title.toLowerCase().includes(kw)) : all;
      const keep = rows;
      rows = filtered;
      paint();
      rows = keep;
    };

    box.querySelector('#adm-new').onclick = () => openProblemEditor(null, rows, async () => {
      rows = await adminListProblems();
      paint();
    });

    box.querySelectorAll('[data-act]').forEach((btn) => {
      const id = Number(btn.dataset.id);
      const row = rows.find((r) => Number(r.id) === id);
      btn.onclick = async () => {
        try {
          if (btn.dataset.act === 'edit') {
            openProblemEditor(row, rows, async () => { rows = await adminListProblems(); paint(); });
          } else if (btn.dataset.act === 'toggle') {
            await updateRow('problems', id, { status: row.status === 'public' ? 'private' : 'public' });
            toast(row.status === 'public' ? '题目已隐藏' : '题目已公开', 'ok');
            rows = await adminListProblems();
            paint();
          } else if (btn.dataset.act === 'del') {
            const ok = await confirmDialog('删除题目', `确定删除「${row.title}」吗？该题的所有提交记录会保留但无法再访问。删除后不可恢复。`, '确认删除');
            if (!ok) return;
            await deleteRow('problems', id);
            toast('题目已删除', 'ok');
            rows = await adminListProblems();
            paint();
          }
        } catch (e) {
          toast(e.message || '操作失败', 'err');
        }
      };
    });
  };

  box._all = rows;
  paint();
}

function openProblemEditor(problem, allProblems, done) {
  const isNew = !problem;
  const p = problem || {
    title: '', difficulty: 1, tags: [], statement: '', input_format: '', output_format: '',
    hint: '', tests: [{ input: '', output: '', sample: true }], status: 'public', time_limit: 1000,
  };

  const body = `
    <div class="field"><label>标题</label><input class="input" id="e-title" value="${esc(p.title)}" placeholder="例如：区间求和" /></div>
    <div class="grid-2" style="margin-top:12px">
      <div class="field"><label>难度</label>
        <select class="input" id="e-diff">
          ${DIFFICULTIES.map((d) => `<option value="${d.v}" ${Number(p.difficulty) === d.v ? 'selected' : ''}>${d.name}</option>`).join('')}
        </select>
      </div>
      <div class="field"><label>状态</label>
        <select class="input" id="e-status">
          <option value="public" ${p.status === 'public' ? 'selected' : ''}>公开</option>
          <option value="private" ${p.status !== 'public' ? 'selected' : ''}>隐藏</option>
        </select>
      </div>
    </div>
    <div class="field" style="margin-top:12px"><label>标签（用逗号分隔）</label>
      <input class="input" id="e-tags" value="${esc((p.tags || []).join(','))}" placeholder="动态规划,贪心" />
    </div>
    <div class="field" style="margin-top:12px"><label>题面（支持 Markdown）</label>
      <textarea class="textarea" id="e-statement" style="min-height:150px">${esc(p.statement || '')}</textarea>
    </div>
    <div class="grid-2" style="margin-top:12px">
      <div class="field"><label>输入格式</label><textarea class="textarea" id="e-in" style="min-height:80px">${esc(p.input_format || '')}</textarea></div>
      <div class="field"><label>输出格式</label><textarea class="textarea" id="e-out" style="min-height:80px">${esc(p.output_format || '')}</textarea></div>
    </div>
    <div class="field" style="margin-top:12px"><label>数据范围 / 提示</label>
      <textarea class="textarea" id="e-hint" style="min-height:70px">${esc(p.hint || '')}</textarea>
    </div>
    <div class="field" style="margin-top:16px">
      <label>测试点</label>
      <div id="e-tests" class="testcase-list"></div>
      <button class="btn btn--sm" id="e-add-test" type="button" style="margin-top:8px">+ 添加测试点</button>
    </div>`;

  const { el } = openModal({
    title: isNew ? '新建题目' : `编辑题目 #${p.id}`,
    subtitle: '修改后立即生效，测试点会用于在线评测',
    body,
    wide: true,
    onMount(modal, close) {
      const list = modal.querySelector('#e-tests');

      const paintTests = () => {
        const tests = list._data || (list._data = (p.tests || []).map((t) => ({ ...t })));
        list.innerHTML = tests.map((t, i) => `
          <div class="testcase" data-i="${i}">
            <div class="testcase__head">
              <b>测试点 #${i + 1}</b>
              <label class="testcase__sample"><input type="checkbox" data-sample ${t.sample ? 'checked' : ''}/> 样例</label>
              <button class="link-btn link-btn--danger" data-del="${i}" type="button">移除</button>
            </div>
            <div class="testcase__cols">
              <textarea class="textarea" data-in placeholder="输入">${esc(t.input)}</textarea>
              <textarea class="textarea" data-out placeholder="期望输出">${esc(t.output)}</textarea>
            </div>
          </div>`).join('') || '<div class="admin-empty">至少需要一个测试点</div>';

        list.querySelectorAll('[data-del]').forEach((b) => {
          b.onclick = () => {
            const idx = Number(b.dataset.del);
            collect();
            tests.splice(idx, 1);
            list._data = tests;
            paintTests();
          };
        });
        list.querySelectorAll('[data-in],[data-out],[data-sample]').forEach((el) => {
          el.onchange = () => collect();
        });
      };

      const collect = () => {
        const tests = [...list.querySelectorAll('.testcase')].map((el) => ({
          input: el.querySelector('[data-in]').value,
          output: el.querySelector('[data-out]').value,
          sample: el.querySelector('[data-sample]').checked,
        }));
        list._data = tests;
        return tests;
      };

      paintTests();

      modal.querySelector('#e-add-test').onclick = () => {
        collect();
        (list._data || []).push({ input: '', output: '', sample: false });
        paintTests();
      };

      const footer = document.createElement('div');
      footer.className = 'modal__foot';
      footer.innerHTML = `
        <button class="btn" data-x="cancel">取消</button>
        <button class="btn btn--primary" data-x="save">${isNew ? '创建题目' : '保存修改'}</button>`;
      modal.appendChild(footer);

      footer.querySelector('[data-x="cancel"]').onclick = close;
      footer.querySelector('[data-x="save"]').onclick = async () => {
        const title = modal.querySelector('#e-title').value.trim();
        if (!title) return toast('请填写题目标题', 'err');
        const tests = collect();
        if (!tests.some((t) => t.input.trim() && t.output.trim())) return toast('至少需要一个填好的测试点', 'err');

        const patch = {
          title,
          difficulty: Number(modal.querySelector('#e-diff').value),
          status: modal.querySelector('#e-status').value,
          tags: modal.querySelector('#e-tags').value.split(',').map((s) => s.trim()).filter(Boolean),
          statement: modal.querySelector('#e-statement').value,
          input_format: modal.querySelector('#e-in').value,
          output_format: modal.querySelector('#e-out').value,
          hint: modal.querySelector('#e-hint').value,
          tests: tests.map((t, i) => ({ ...t, sample: i === 0 ? true : t.sample })),
        };

        const btn = footer.querySelector('[data-x="save"]');
        btn.disabled = true;
        btn.textContent = '保存中…';
        try {
          if (isNew) {
            const { createProblem } = await import('../data.js');
            await createProblem(patch);
          } else {
            await updateRow('problems', p.id, patch);
          }
          toast(isNew ? '题目已创建' : '题目已更新', 'ok');
          close();
          done && done();
        } catch (e) {
          btn.disabled = false;
          btn.textContent = '保存';
          toast(e.message || '保存失败', 'err');
        }
      };
    },
  });
  return el;
}

/* ==================== 比赛管理 ==================== */
async function renderContests(box) {
  let rows = await adminListContests();

  const paint = () => {
    box.innerHTML = `
      <div class="admin-toolbar">
        <span class="admin-toolbar__count">共 ${rows.length} 场比赛</span>
        <button class="btn btn--primary" id="adm-new">新建比赛</button>
      </div>
      <div class="admin-tablewrap">
        <table class="admin-table">
          <thead><tr>
            <th style="width:60px">ID</th><th>标题</th><th style="width:90px">状态</th>
            <th style="width:150px">开始</th><th style="width:150px">结束</th><th style="width:70px">题数</th>
            <th style="width:150px">操作</th>
          </tr></thead>
          <tbody>
            ${rows.map((c) => {
              const ph = contestPhase(c);
              return `<tr>
                <td class="mono">${c.id}</td>
                <td><a class="admin-link" href="#/contest/${c.id}">${esc(c.title)}</a></td>
                <td><span class="pill ${ph.key === 'running' ? 'pill--green' : ph.key === 'upcoming' ? 'pill--blue' : 'pill--gray'}">${ph.text}</span></td>
                <td class="muted">${fmtDate(c.start_at)}</td>
                <td class="muted">${fmtDate(c.end_at)}</td>
                <td class="mono">${(c.problems || []).length}</td>
                <td>
                  <button class="link-btn" data-act="edit" data-id="${c.id}">编辑</button>
                  <button class="link-btn link-btn--danger" data-act="del" data-id="${c.id}">删除</button>
                </td>
              </tr>`;
            }).join('') || '<tr><td colspan="7" class="admin-empty">还没有比赛</td></tr>'}
          </tbody>
        </table>
      </div>`;

    box.querySelector('#adm-new').onclick = () => openContestEditor(null, async () => {
      rows = await adminListContests();
      paint();
    });

    box.querySelectorAll('[data-act]').forEach((btn) => {
      const id = Number(btn.dataset.id);
      const row = rows.find((r) => Number(r.id) === id);
      btn.onclick = async () => {
        try {
          if (btn.dataset.act === 'edit') {
            openContestEditor(row, async () => { rows = await adminListContests(); paint(); });
          } else if (btn.dataset.act === 'del') {
            const ok = await confirmDialog('删除比赛', `确定删除「${row.title}」吗？报名与赛绩会一并失效。`, '确认删除');
            if (!ok) return;
            await deleteRow('contests', id);
            toast('比赛已删除', 'ok');
            rows = await adminListContests();
            paint();
          }
        } catch (e) {
          toast(e.message || '操作失败', 'err');
        }
      };
    });
  };

  paint();
}

function openContestEditor(contest, done) {
  const isNew = !contest;
  const c = contest || {
    title: '', description: '', rule: 'icpc',
    start_at: new Date().toISOString(),
    end_at: new Date(Date.now() + 3 * 3600000).toISOString(),
    problems: [],
  };
  const ids = (c.problems || []).map((p) => p.problem_id).join(', ');

  const { el } = openModal({
    title: isNew ? '新建比赛' : `编辑比赛 #${c.id}`,
    subtitle: '赛题会按填写顺序自动编号 A、B、C…',
    body: `
      <div class="field"><label>比赛标题</label><input class="input" id="c-title" value="${esc(c.title)}" /></div>
      <div class="field" style="margin-top:12px"><label>比赛说明</label>
        <textarea class="textarea" id="c-desc" style="min-height:90px">${esc(c.description || '')}</textarea>
      </div>
      <div class="grid-2" style="margin-top:12px">
        <div class="field"><label>开始时间</label><input class="input" type="datetime-local" id="c-start" value="${toLocalInput(c.start_at)}" /></div>
        <div class="field"><label>结束时间</label><input class="input" type="datetime-local" id="c-end" value="${toLocalInput(c.end_at)}" /></div>
      </div>
      <div class="field" style="margin-top:12px"><label>赛制</label>
        <select class="input" id="c-rule">
          <option value="icpc" ${c.rule === 'icpc' ? 'selected' : ''}>ICPC（按题数 + 罚时）</option>
          <option value="ioi" ${c.rule === 'ioi' ? 'selected' : ''}>IOI（按总分）</option>
        </select>
      </div>
      <div class="field" style="margin-top:12px"><label>赛题 ID（用逗号分隔，按顺序编号）</label>
        <input class="input" id="c-problems" value="${esc(ids)}" placeholder="1, 2, 3, 5" />
      </div>`,
    onMount(modal, close) {
      const footer = document.createElement('div');
      footer.className = 'modal__foot';
      footer.innerHTML = `<button class="btn" data-x="cancel">取消</button>
        <button class="btn btn--primary" data-x="save">${isNew ? '创建比赛' : '保存'}</button>`;
      modal.appendChild(footer);
      footer.querySelector('[data-x="cancel"]').onclick = close;

      footer.querySelector('[data-x="save"]').onclick = async () => {
        const title = modal.querySelector('#c-title').value.trim();
        if (!title) return toast('请填写比赛标题', 'err');
        const start = modal.querySelector('#c-start').value;
        const end = modal.querySelector('#c-end').value;
        if (!start || !end) return toast('请填写开始和结束时间', 'err');
        if (new Date(end) <= new Date(start)) return toast('结束时间必须晚于开始时间', 'err');

        const labels = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
        const problems = modal.querySelector('#c-problems').value
          .split(',').map((s) => s.trim()).filter(Boolean)
          .map((v, i) => ({ problem_id: Number(v), label: labels[i] || String(i + 1) }));

        const patch = {
          title,
          description: modal.querySelector('#c-desc').value,
          rule: modal.querySelector('#c-rule').value,
          start_at: fromLocalInput(start),
          end_at: fromLocalInput(end),
          problems,
          status: 'public',
        };

        const btn = footer.querySelector('[data-x="save"]');
        btn.disabled = true;
        btn.textContent = '保存中…';
        try {
          if (isNew) {
            const { createContest } = await import('../data.js');
            await createContest(patch);
          } else {
            await updateRow('contests', c.id, patch);
          }
          toast(isNew ? '比赛已创建' : '比赛已更新', 'ok');
          close();
          done && done();
        } catch (e) {
          btn.disabled = false;
          btn.textContent = '保存';
          toast(e.message || '保存失败', 'err');
        }
      };
    },
  });
  return el;
}

/* ==================== 用户与权限 ==================== */
async function renderUsers(box) {
  let rows = await adminListProfiles();
  const meId = state.session?.user?.id;

  const paint = () => {
    box.innerHTML = `
      <div class="admin-toolbar">
        <input class="input" id="u-q" placeholder="搜索昵称" style="max-width:260px" />
        <span class="admin-toolbar__count">共 ${rows.length} 位用户 · ${rows.filter((r) => r.role === 'admin').length} 位管理员</span>
      </div>
      <div class="admin-note">管理员拥有全部数据权限：可编辑或删除任何题目、比赛、题解与评测记录，也可调整其他用户的角色。普通用户只能管理自己创建的内容。</div>
      <div class="admin-tablewrap">
        <table class="admin-table">
          <thead><tr>
            <th style="width:56px">ID</th><th>昵称</th><th style="width:100px">角色</th>
            <th style="width:80px">经验</th><th style="width:80px">通过</th><th style="width:80px">提交</th>
            <th style="width:80px">连续打卡</th><th style="width:190px">操作</th>
          </tr></thead>
          <tbody>
            ${rows.map((u) => `
              <tr>
                <td class="mono">${u.id}</td>
                <td>
                  <a class="admin-link" href="#/user/${encodeURIComponent(u.owner_id)}">${esc(u.username || '未命名')}</a>
                  ${u.owner_id === meId ? '<span class="pill pill--blue" style="margin-left:6px">我</span>' : ''}
                </td>
                <td><span class="pill ${u.role === 'admin' ? 'pill--amber' : 'pill--gray'}">${roleOf(u) === 'admin' ? '管理员' : '普通用户'}</span></td>
                <td class="mono">${num(u.exp)}</td>
                <td class="mono">${num(u.solved)}</td>
                <td class="mono">${num(u.submit_count)}</td>
                <td class="mono">${num(u.streak)}</td>
                <td>
                  <button class="link-btn" data-act="edit" data-id="${u.id}">编辑</button>
                  <button class="link-btn" data-act="role" data-id="${u.id}">${u.role === 'admin' ? '取消管理员' : '设为管理员'}</button>
                  ${u.owner_id === meId ? '' : `<button class="link-btn link-btn--danger" data-act="del" data-id="${u.id}">删除</button>`}
                </td>
              </tr>`).join('') || '<tr><td colspan="8" class="admin-empty">没有用户</td></tr>'}
          </tbody>
        </table>
      </div>`;

    box.querySelector('#u-q').oninput = (e) => {
      const kw = e.target.value.trim().toLowerCase();
      box.querySelectorAll('tbody tr').forEach((tr) => {
        tr.style.display = tr.textContent.toLowerCase().includes(kw) ? '' : 'none';
      });
    };

    box.querySelectorAll('[data-act]').forEach((btn) => {
      const id = Number(btn.dataset.id);
      const row = rows.find((r) => Number(r.id) === id);
      btn.onclick = async () => {
        try {
          if (btn.dataset.act === 'role') {
            const next = row.role === 'admin' ? 'user' : 'admin';
            if (next === 'user') {
              const adminCount = rows.filter((r) => r.role === 'admin').length;
              if (adminCount <= 1) {
                toast('这是最后一位管理员，取消后将没人能管理站点', 'err');
                return;
              }
            }
            if (row.owner_id === meId && next === 'user') {
              const ok = await confirmDialog('取消自己的管理员权限', '取消后你将无法再进入管理后台，需要其他管理员重新授予。确定继续吗？', '确定取消');
              if (!ok) return;
            }
            await updateRow('profiles', id, { role: next });
            toast(next === 'admin' ? '已设为管理员' : '已取消管理员', 'ok');
            rows = await adminListProfiles();
            paint();
          } else if (btn.dataset.act === 'edit') {
            openUserEditor(row, async () => { rows = await adminListProfiles(); paint(); });
          } else if (btn.dataset.act === 'del') {
            const ok = await confirmDialog('删除用户资料', `确定删除「${row.username}」的资料吗？该用户的提交记录不会被删除。`, '确认删除');
            if (!ok) return;
            await deleteRow('profiles', id);
            toast('用户资料已删除', 'ok');
            rows = await adminListProfiles();
            paint();
          }
        } catch (e) {
          toast(e.message || '操作失败', 'err');
        }
      };
    });
  };

  paint();
}

function openUserEditor(user, done) {
  const { el } = openModal({
    title: `编辑用户 #${user.id}`,
    subtitle: '仅修改资料字段，不影响登录方式',
    body: `
      <div class="field"><label>昵称</label><input class="input" id="u-name" value="${esc(user.username || '')}" /></div>
      <div class="field" style="margin-top:12px"><label>简介</label>
        <textarea class="textarea" id="u-bio" style="min-height:80px">${esc(user.bio || '')}</textarea>
      </div>
      <div class="grid-2" style="margin-top:12px">
        <div class="field"><label>经验值</label><input class="input" type="number" id="u-exp" value="${num(user.exp)}" /></div>
        <div class="field"><label>通过题数</label><input class="input" type="number" id="u-solved" value="${num(user.solved)}" /></div>
      </div>
      <div class="field" style="margin-top:12px"><label>角色</label>
        <select class="input" id="u-role">
          <option value="user" ${user.role !== 'admin' ? 'selected' : ''}>普通用户</option>
          <option value="admin" ${user.role === 'admin' ? 'selected' : ''}>管理员</option>
        </select>
      </div>`,
    onMount(modal, close) {
      const footer = document.createElement('div');
      footer.className = 'modal__foot';
      footer.innerHTML = `<button class="btn" data-x="cancel">取消</button><button class="btn btn--primary" data-x="save">保存</button>`;
      modal.appendChild(footer);
      footer.querySelector('[data-x="cancel"]').onclick = close;
      footer.querySelector('[data-x="save"]').onclick = async () => {
        try {
          await updateRow('profiles', user.id, {
            username: modal.querySelector('#u-name').value.trim() || user.username,
            bio: modal.querySelector('#u-bio').value,
            exp: Number(modal.querySelector('#u-exp').value) || 0,
            solved: Number(modal.querySelector('#u-solved').value) || 0,
            role: modal.querySelector('#u-role').value,
          });
          toast('用户资料已更新', 'ok');
          close();
          done && done();
        } catch (e) {
          toast(e.message || '保存失败', 'err');
        }
      };
    },
  });
  return el;
}

/* ==================== 评测记录 ==================== */
async function renderSubmissions(box) {
  let rows = await adminListSubmissions(200);
  let filter = 'ALL';

  const paint = () => {
    const list = filter === 'ALL' ? rows : rows.filter((r) => r.status === filter);
    box.innerHTML = `
      <div class="admin-toolbar">
        <div class="admin-chips">
          ${['ALL', 'AC', 'WA', 'TLE', 'RE', 'CE'].map((s) => `
            <button class="admin-chip ${filter === s ? 'is-active' : ''}" data-f="${s}">${s === 'ALL' ? '全部' : VERDICT[s]}</button>`).join('')}
        </div>
        <span class="admin-toolbar__count">最近 ${list.length} 条</span>
      </div>
      <div class="admin-tablewrap">
        <table class="admin-table">
          <thead><tr>
            <th style="width:70px">ID</th><th style="width:140px">用户</th><th style="width:70px">题目</th>
            <th style="width:100px">结果</th><th style="width:80px">得分</th><th style="width:90px">耗时</th>
            <th>时间</th><th style="width:120px">操作</th>
          </tr></thead>
          <tbody>
            ${list.map((s) => `
              <tr>
                <td class="mono">${s.id}</td>
                <td>${esc(s.owner_name || '匿名')}</td>
                <td><a class="admin-link mono" href="#/problem/${s.problem_id}">#${s.problem_id}</a></td>
                <td><span class="vt vt--${String(s.status).toLowerCase()}">${VERDICT[s.status] || s.status}</span></td>
                <td class="mono">${num(s.score)}</td>
                <td class="mono">${num(s.time_ms)} ms</td>
                <td class="muted">${fmtDate(s.created_at)}</td>
                <td>
                  <button class="link-btn" data-act="view" data-id="${s.id}">代码</button>
                  <button class="link-btn link-btn--danger" data-act="del" data-id="${s.id}">删除</button>
                </td>
              </tr>`).join('') || '<tr><td colspan="8" class="admin-empty">暂无记录</td></tr>'}
          </tbody>
        </table>
      </div>`;

    box.querySelectorAll('[data-f]').forEach((b) => {
      b.onclick = () => { filter = b.dataset.f; paint(); };
    });

    box.querySelectorAll('[data-act]').forEach((btn) => {
      const id = Number(btn.dataset.id);
      const row = rows.find((r) => Number(r.id) === id);
      btn.onclick = async () => {
        if (btn.dataset.act === 'view') {
          openModal({
            title: `提交 #${row.id} 的代码`,
            subtitle: `${row.owner_name || '匿名'} · 题目 #${row.problem_id} · 结果 ${VERDICT[row.status] || row.status}`,
            wide: true,
            body: `<pre class="code-view">${esc(row.code || '')}</pre>`,
          });
        } else {
          const ok = await confirmDialog('删除提交记录', `确定删除提交 #${row.id} 吗？通过率统计会随之变化。`, '确认删除');
          if (!ok) return;
          try {
            await deleteRow('submissions', id);
            toast('记录已删除', 'ok');
            rows = await adminListSubmissions(200);
            paint();
          } catch (e) {
            toast(e.message || '删除失败', 'err');
          }
        }
      };
    });
  };

  paint();
}

/* ==================== 题解管理 ==================== */
async function renderSolutions(box) {
  let rows = await adminListSolutions();

  const paint = () => {
    box.innerHTML = `
      <div class="admin-toolbar">
        <span class="admin-toolbar__count">共 ${rows.length} 篇题解</span>
      </div>
      <div class="admin-tablewrap">
        <table class="admin-table">
          <thead><tr>
            <th style="width:60px">ID</th><th style="width:80px">题目</th><th>标题</th>
            <th style="width:120px">作者</th><th style="width:70px">点赞</th><th style="width:150px">时间</th>
            <th style="width:120px">操作</th>
          </tr></thead>
          <tbody>
            ${rows.map((s) => `
              <tr>
                <td class="mono">${s.id}</td>
                <td><a class="admin-link mono" href="#/problem/${s.problem_id}">#${s.problem_id}</a></td>
                <td>${esc(s.title)}</td>
                <td class="muted">${esc(s.owner_name || '匿名')}</td>
                <td class="mono">${num(s.likes)}</td>
                <td class="muted">${fmtDate(s.created_at)}</td>
                <td>
                  <button class="link-btn" data-act="view" data-id="${s.id}">查看</button>
                  <button class="link-btn link-btn--danger" data-act="del" data-id="${s.id}">删除</button>
                </td>
              </tr>`).join('') || '<tr><td colspan="7" class="admin-empty">暂无题解</td></tr>'}
          </tbody>
        </table>
      </div>`;

    box.querySelectorAll('[data-act]').forEach((btn) => {
      const id = Number(btn.dataset.id);
      const row = rows.find((r) => Number(r.id) === id);
      btn.onclick = async () => {
        if (btn.dataset.act === 'view') {
          openModal({
            title: row.title,
            subtitle: `题目 #${row.problem_id} · ${row.owner_name || '匿名'}`,
            wide: true,
            body: `<pre class="code-view" style="white-space:pre-wrap">${esc(row.content)}</pre>`,
          });
        } else {
          const ok = await confirmDialog('删除题解', `确定删除「${row.title}」吗？`, '确认删除');
          if (!ok) return;
          try {
            await deleteRow('solutions', id);
            toast('题解已删除', 'ok');
            rows = await adminListSolutions();
            paint();
          } catch (e) {
            toast(e.message || '删除失败', 'err');
          }
        }
      };
    });
  };

  paint();
}

/* ==================== 站点设置 ==================== */
async function renderSettings(box) {
  const s = await getSettings();

  box.innerHTML = `
    <section class="admin-panel">
      <h2 class="admin-panel__title">站点信息</h2>
      <div class="field"><label>站点名称</label><input class="input" id="s-name" value="${esc(s.site_name || '')}" /></div>
      <div class="field" style="margin-top:12px"><label>首页公告（留空则不显示）</label>
        <textarea class="textarea" id="s-ann" style="min-height:100px">${esc(s.announcement || '')}</textarea>
      </div>
      <label class="check-row" style="margin-top:12px">
        <input type="checkbox" id="s-reg" ${s.allow_register ? 'checked' : ''} />
        <span>允许新用户注册</span>
      </label>
      <div class="field" style="margin-top:14px;max-width:280px">
        <label>题解解锁分数</label>
        <input class="input" id="s-sol-score" type="number" min="0" max="100" step="10"
          value="${num(s.solution_unlock_score, 60)}" />
        <span class="desc">本题提交得分达到该分数后，用户才能查看别人的题解（0 = 不限制，所有人可见）。</span>
      </div>
      <div style="margin-top:16px"><button class="btn btn--primary" id="s-save">保存设置</button></div>
    </section>

    <section class="admin-panel">
      <h2 class="admin-panel__title">判题服务</h2>
      <p class="admin-hint">
        留空表示使用<b>同源</b>判题接口（<code>/api/judge</code>），也就是站点服务自带的评测能力，推荐保持留空。<br />
        如果要指向单独部署的判题服务，填它的完整地址，例如 <code>https://judge.example.com</code>。<br />
        这是<b>站点级设置</b>：只有管理员能改，保存后对所有用户生效（不用每个人各自设置）。
      </p>
      <div class="field">
        <label>判题服务地址</label>
        <input class="input" id="s-judge" placeholder="https://judge.example.com（留空=同源）" value="${esc(s.judge_base_url || judgeBaseUrl())}" />
      </div>
      <div class="admin-quick" style="margin-top:12px">
        <button class="btn" id="s-judge-save">保存地址</button>
        <button class="btn" id="s-judge-test">测试连通性</button>
        <span id="s-judge-status" style="font-size:12.5px;color:var(--muted);align-self:center"></span>
      </div>
    </section>

    <section class="admin-panel">
      <h2 class="admin-panel__title">数据维护</h2>
      <p class="admin-hint">${localMode
        ? '当前是本地演示模式，所有数据保存在这台设备的浏览器 localStorage 中。重置会恢复到初始的 10 道题、3 场比赛与 6 位用户。'
        : '线上环境的数据维护会影响真实用户，请谨慎操作。'}</p>
      <div class="admin-quick">
        <button class="btn" id="d-export">导出数据（JSON）</button>
        ${localMode ? '<button class="btn btn--danger" id="d-reset">重置演示数据</button>' : ''}
      </div>
    </section>`;

  box.querySelector('#s-save').onclick = async () => {
    const btn = box.querySelector('#s-save');
    btn.disabled = true;
    btn.textContent = '保存中…';
    try {
      const name = box.querySelector('#s-name').value.trim() || 'Jiangpin练习站';
      const scoreRaw = box.querySelector('#s-sol-score').value.trim();
      const solScore = Math.max(0, Math.min(100, Number(scoreRaw === '' ? 60 : scoreRaw) || 0));
      await saveSettings({
        site_name: name,
        announcement: box.querySelector('#s-ann').value,
        allow_register: box.querySelector('#s-reg').checked,
        solution_unlock_score: solScore,
      });
      applySiteName(name);
      document.title = `${document.title.split(' · ')[0]} · ${name}`;
      toast('站点设置已保存', 'ok');
    } catch (e) {
      toast(e.message || '保存失败', 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = '保存设置';
    }
  };

  box.querySelector('#s-judge-save').onclick = async () => {
    const url = box.querySelector('#s-judge').value.trim().replace(/\/+$/, '');
    const statusEl = box.querySelector('#s-judge-status');
    try {
      await saveSettings({ judge_base_url: url });
      setJudgeBaseUrl('');           // 清掉本机调试覆盖，统一切到站点配置
      setRuntimeJudgeBase(url);
      statusEl.textContent = url ? '已保存，全站生效' : '已恢复为同源判题，全站生效';
      toast('判题服务地址已保存', 'ok');
    } catch (e) {
      statusEl.textContent = `保存失败：${e.message || e}`;
      toast(e.message || '保存失败', 'err');
    }
  };

  box.querySelector('#s-judge-test').onclick = async () => {
    const status = box.querySelector('#s-judge-status');
    status.textContent = '正在检测…';
    try {
      const url = box.querySelector('#s-judge').value.trim().replace(/\/+$/, '');
      const res = await fetch(url ? `${url}/api/health` : '/api/health', { cache: 'no-store' });
      const data = await res.json();
      const judge = data.judge || data;
      status.textContent = res.ok
        ? `✅ 可用 · ${judge.provider || 'unknown'} · ${judge.compiler || ''}`
        : `❌ 返回 ${res.status}`;
    } catch (e) {
      status.textContent = `❌ 无法连接：${e.message || e}`;
    }
  };

  box.querySelector('#d-export').onclick = () => {
    const raw = localStorage.getItem('codevalley.localdb.v2');
    if (!raw) return toast('当前没有本地数据可导出', 'err');
    const blob = new Blob([raw], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `jiangpin-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast('已导出', 'ok');
  };

  const reset = box.querySelector('#d-reset');
  if (reset) {
    reset.onclick = async () => {
      const ok = await confirmDialog('重置演示数据', '所有本地修改（新建的题目、提交记录、打卡）都会丢失，恢复为初始演示数据。确定继续吗？', '确认重置');
      if (!ok) return;
      resetLocalData();
      toast('已重置，正在刷新…', 'ok');
      setTimeout(() => location.reload(), 500);
    };
  }
}
