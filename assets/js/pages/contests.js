import { esc, num, fmtDate, timeAgo, isLoggedIn, toast, go, state } from '../core.js';
import { listContests, listProblems, createContest, myName } from '../data.js';
import { openLogin, openModal } from '../layout.js';

export function contestStatus(c) {
  const now = Date.now();
  const start = new Date(c.start_at).getTime();
  const end = new Date(c.end_at).getTime();
  if (now < start) return { key: 'upcoming', label: '即将开始', cls: 'pill--blue', order: 1 };
  if (now <= end) return { key: 'running', label: '进行中', cls: 'pill--green', order: 0 };
  return { key: 'ended', label: '已结束', cls: 'pill--gray', order: 2 };
}

const MONTHS = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];

export async function render(root, params) {
  const filter = params.get('filter') || 'all';
  root.innerHTML = `
    <div class="container">
      <div class="page-head">
        <div>
          <h1>比赛</h1>
          <p>报名参赛，在限定时间里把手速与思路一起交上去。</p>
        </div>
        <button class="btn btn--primary" id="btn-new-contest">+ 创建比赛</button>
      </div>
      <div class="filters">
        <div class="chips" id="c-chips">
          ${[['all', '全部'], ['running', '进行中'], ['upcoming', '即将开始'], ['ended', '已结束']]
            .map(([k, v]) => `<button class="chip ${filter === k ? 'is-active' : ''}" data-filter="${k}">${v}</button>`).join('')}
        </div>
      </div>
      <div class="contest-list" id="contest-list">
        <div style="padding:44px;text-align:center"><span class="spinner"></span></div>
      </div>
    </div>`;

  const listEl = root.querySelector('#contest-list');
  const all = await listContests().catch(() => []);

  function paint() {
    const rows = all
      .filter((c) => filter === 'all' || contestStatus(c).key === filter)
      .sort((a, b) => contestStatus(a).order - contestStatus(b).order || new Date(b.start_at) - new Date(a.start_at));

    if (!rows.length) {
      listEl.innerHTML = `<div class="card"><div class="empty"><strong>这里还没有比赛</strong>点右上角创建一场，或者稍后再来看看</div></div>`;
      return;
    }

    listEl.innerHTML = rows.map((c) => {
      const st = contestStatus(c);
      const d = new Date(c.start_at);
      const count = (c.problems || []).length;
      return `<div class="card contest-row">
        <div class="contest-row__date">
          <b>${d.getDate()}</b><span>${MONTHS[d.getMonth()]}</span>
        </div>
        <div>
          <h3><a href="#/contest/${c.id}">${esc(c.title)}</a></h3>
          <div class="contest-row__meta">
            <span>${fmtDate(c.start_at)} → ${fmtDate(c.end_at)}</span>
            <span>${c.rule === 'oi' ? 'OI 赛制' : 'ICPC 赛制'}</span>
            <span>${count} 道题</span>
            <span>主办：${esc(c.owner_name || 'Jiangpin 官方')}</span>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:10px">
          <span class="pill ${st.cls}">${st.label}</span>
          <a class="btn btn--sm" href="#/contest/${c.id}">${st.key === 'running' ? '进入比赛' : '查看详情'}</a>
        </div>
      </div>`;
    }).join('');
  }
  paint();

  root.querySelectorAll('#c-chips .chip').forEach((chip) => {
    chip.onclick = () => {
      filter = chip.dataset.filter;
      root.querySelectorAll('#c-chips .chip').forEach((c) => c.classList.toggle('is-active', c === chip));
      history.replaceState(null, '', '#/contests' + (filter === 'all' ? '' : `?filter=${filter}`));
      paint();
    };
  });

  root.querySelector('#btn-new-contest').onclick = async () => {
    if (!isLoggedIn()) { openLogin(); return; }
    const problems = await listProblems({ size: 50 }).catch(() => ({ rows: [] }));
    openModal({
      title: '创建比赛',
      subtitle: '填写基本信息并勾选题目，即可发起一场公开赛',
      wide: true,
      body: `
        <div class="form-row">
          <div class="field"><label>比赛名称 <span class="req">*</span></label>
            <input class="input" id="c-title" placeholder="例如：Jiangpin 月赛 #1" /></div>
          <div class="field"><label>赛制</label>
            <select class="select" id="c-rule" style="height:38px">
              <option value="icpc">ICPC（罚时制）</option>
              <option value="oi">OI（总分制）</option>
            </select></div>
        </div>
        <div class="form-row" style="margin-top:14px">
          <div class="field"><label>开始时间 <span class="req">*</span></label>
            <input class="input" id="c-start" type="datetime-local" /></div>
          <div class="field"><label>结束时间 <span class="req">*</span></label>
            <input class="input" id="c-end" type="datetime-local" /></div>
        </div>
        <div class="field" style="margin-top:14px"><label>比赛说明</label>
          <textarea class="textarea" id="c-desc" placeholder="赛制说明、注意事项…"></textarea></div>
        <div class="field" style="margin-top:14px">
          <label>选择赛题 <span class="req">*</span></label>
          <div style="max-height:220px;overflow:auto;border:1px solid var(--border);border-radius:10px;padding:6px">
            ${(problems.rows || []).map((p) => `<label style="display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:7px;font-size:13px;cursor:pointer">
              <input type="checkbox" value="${p.id}" class="c-prob" />
              <span style="color:var(--muted);font-family:var(--mono);font-size:12px">P${p.id}</span>
              <span>${esc(p.title)}</span>
            </label>`).join('') || '<div style="padding:14px;color:var(--muted);font-size:13px">题库为空</div>'}
          </div>
        </div>
        <div style="display:flex;justify-content:flex-end;margin-top:16px">
          <button class="btn btn--primary" id="c-save">创建比赛</button>
        </div>`,
      onMount(modal, close) {
        const now = new Date();
        const fmtLocal = (d) => {
          const p = (n) => String(n).padStart(2, '0');
          return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
        };
        modal.querySelector('#c-start').value = fmtLocal(now);
        modal.querySelector('#c-end').value = fmtLocal(new Date(now.getTime() + 2 * 3600 * 1000));

        modal.querySelector('#c-save').onclick = async (e) => {
          const btn = e.currentTarget;
          const title = modal.querySelector('#c-title').value.trim();
          const start = modal.querySelector('#c-start').value;
          const end = modal.querySelector('#c-end').value;
          const selected = Array.from(modal.querySelectorAll('.c-prob:checked')).map((c) => Number(c.value));
          if (!title) return toast('请填写比赛名称', 'err');
          if (!start || !end) return toast('请选择起止时间', 'err');
          if (new Date(end) <= new Date(start)) return toast('结束时间必须晚于开始时间', 'err');
          if (!selected.length) return toast('至少选择一道赛题', 'err');

          btn.disabled = true;
          btn.textContent = '创建中…';
          try {
            const c = await createContest({
              title,
              description: modal.querySelector('#c-desc').value.trim(),
              rule: modal.querySelector('#c-rule').value,
              start_at: new Date(start).toISOString(),
              end_at: new Date(end).toISOString(),
              problems: selected.map((pid, i) => ({ problem_id: pid, label: String.fromCharCode(65 + i) })),
            });
            toast('比赛已创建', 'ok');
            close();
            go(`/contest/${c.id}`);
          } catch (err) {
            btn.disabled = false;
            btn.textContent = '创建比赛';
            toast(err.message || '创建失败', 'err');
          }
        };
      },
    });
  };
}
