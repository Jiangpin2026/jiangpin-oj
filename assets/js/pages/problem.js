import {
  esc, num, diffHtml, diffInfo, timeAgo, fmtDate, isLoggedIn, state, isAdmin,
  displayName, toast, avatarHtml, go,
} from '../core.js';
import {
  getProblem, createSubmission, updateSubmission, listSubmissions,
  listSolutions, createSolution, submissionStats, getSolvedIds,
  updateProfile, ensureProfile, myName, myUid, getSettings, myBestScore,
  getFavoriteMap, toggleFavorite, listComments, createComment, deleteComment,
  listProblemSets, setProblemInSet, createProblemSet,
} from '../data.js';
import { openLogin, openModal } from '../layout.js';
import { renderMarkdown } from '../markdown.js';
import { judge, runCode, judgeChannel, LANGUAGE, CODE_TEMPLATE, statusMeta, JudgeUnavailable } from '../judge.js';

export async function render(root, params) {
  const id = num(params.get('id') || params.id, 0);
  if (!id) { root.innerHTML = notFound(); return; }

  root.innerHTML = `<div class="container" style="padding:60px 0;text-align:center"><span class="spinner"></span></div>`;
  let problem;
  try {
    problem = await getProblem(id);
  } catch (e) {
    root.innerHTML = `<div class="container"><div class="empty"><strong>题目加载失败</strong>${esc(e.message)}</div></div>`;
    return;
  }
  if (!problem) { root.innerHTML = notFound(); return; }

  const contestId = num(params.get('contest'), 0) || null;
  const tests = Array.isArray(problem.tests) ? problem.tests : [];
  const samples = tests.filter((t) => t.sample !== false).slice(0, 2);
  const [statsMap, solutions, favMap, comments, settings, myBest] = await Promise.all([
    submissionStats().catch(() => new Map()),
    listSolutions(id).catch(() => []),
    getFavoriteMap().catch(() => new Map()),
    listComments(id).catch(() => []),
    getSettings().catch(() => null),
    myBestScore(id).catch(() => 0),
  ]);
  const stat = statsMap.get(id) || { total: 0, ac: 0 };
  const rate = stat.total ? Math.round((stat.ac / stat.total) * 100) : 0;
  const solved = isLoggedIn() ? await getSolvedIds() : new Set();
  const passed = solved.has(Number(id));

  /* 题解解锁门槛：本题提交得分 ≥ settings.solution_unlock_score 才能看别人的题解。
   * 自己写过题解、管理员、或站点把门槛设成 0 时不受限制。
   * 云端还有 RLS 兜底（can_view_solution），前端这层只负责提示进度。 */
  const unlockScore = Math.max(0, num(settings?.solution_unlock_score, 60));
  const wroteOwn = isLoggedIn() && solutions.some((s) => String(s.owner_id) === String(myUid()));
  const gate = {
    score: unlockScore,
    best: num(myBest, 0),
    unlocked: unlockScore <= 0 || isAdmin() || wroteOwn || (isLoggedIn() && num(myBest, 0) >= unlockScore),
  };

  root.innerHTML = `
  <div class="container">
    <div class="problem-layout">
      <div>
        <div class="card card--pad">
          <div class="problem-head">
            <div>
              <h1>P${problem.id} ${esc(problem.title)}</h1>
              <div class="problem-meta">
                ${diffHtml(problem.difficulty)}
                <span class="problem-meta__item">⏱ 时间限制 ${num(problem.time_limit, 1000)} ms</span>
                <span class="problem-meta__item">💾 内存限制 ${num(problem.memory_limit, 128)} MB</span>
                <span class="problem-meta__item">📊 通过率 ${rate}%（${stat.ac}/${stat.total}）</span>
                ${passed ? '<span class="pill pill--green">✓ 已通过</span>' : ''}
              </div>
              <div style="margin-top:10px">
                ${(problem.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}
                <span style="font-size:12px;color:var(--muted)">出题人：${esc(problem.owner_name || 'Jiangpin 官方')}</span>
              </div>
            </div>
            <div class="problem-actions">
              <button class="chip ${favMap.get(Number(id)) === 'todo' ? 'is-active' : ''}" id="btn-todo">
                ${favMap.get(Number(id)) === 'todo' ? '✓ 已在待做' : '加入待做'}
              </button>
              <button class="chip ${favMap.get(Number(id)) === 'star' ? 'is-active' : ''}" id="btn-star">
                ${favMap.get(Number(id)) === 'star' ? '★ 已收藏' : '☆ 收藏'}
              </button>
              <button class="chip" id="btn-set" title="把这道题收进训练题单">＋ 加入题单</button>
            </div>
          </div>

          <div class="tabs" id="prob-tabs">
            <button class="tab is-active" data-tab="statement">题目描述</button>
            <button class="tab" data-tab="solutions">${gate.unlocked
              ? `题解 <span style="color:var(--muted)">${solutions.length}</span>`
              : '题解 <span class="tab__lock" title="提交得分达到 ' + gate.score + ' 分解锁">🔒</span>'}</button>
            <button class="tab" data-tab="records">提交记录</button>
            <button class="tab" data-tab="discuss">讨论 <span style="color:var(--muted)">${comments.length}</span></button>
          </div>

          <div id="tab-body">
            <div class="prose" id="pane-statement">
              ${renderMarkdown(problem.statement || '')}
              <h2>输入格式</h2>
              <div>${renderMarkdown(problem.input_format || '无')}</div>
              <h2>输出格式</h2>
              <div>${renderMarkdown(problem.output_format || '无')}</div>
              ${samples.length ? `<h2>样例</h2>${samples.map((s, i) => `
                <div class="sample">
                  <div class="sample__box">
                    <div class="sample__head"><span>输入 #${i + 1}</span>
                      <span class="sample__tools">
                        <button class="sample__copy" data-run="${i}" title="在 IDE 里用这组样例运行代码">▶ 运行</button>
                        <button class="sample__copy" data-copy="${i}-in">复制</button>
                      </span>
                    </div>
                    <pre>${esc(s.input)}</pre>
                  </div>
                  <div class="sample__box">
                    <div class="sample__head"><span>输出 #${i + 1}</span><button class="sample__copy" data-copy="${i}-out">复制</button></div>
                    <pre>${esc(s.output)}</pre>
                  </div>
                </div>`).join('')}` : ''}
              ${problem.hint ? `<h2>提示</h2>${renderMarkdown(problem.hint)}` : ''}
              <h2>评测说明</h2>
              <p style="color:var(--text-2);font-size:13px">
                本题共有 <b>${tests.length}</b> 个测试点，按顺序评测，一旦出现非通过结果即停止。
                评测语言为 <b>${esc(LANGUAGE.name)}</b>，使用 <code>${esc(LANGUAGE.compiler)}</code> 编译；
                从标准输入读入，向标准输出打印，不要输出多余提示文字。
              </p>
            </div>
            <div id="pane-solutions" style="display:none"></div>
            <div id="pane-records" style="display:none"></div>
            <div id="pane-discuss" style="display:none"></div>
          </div>
        </div>
      </div>

      <aside class="submit-panel">
        <div class="card card--pad">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px">
            <h3 style="margin:0;font-size:15px;font-weight:700">提交代码</h3>
            <span class="pill pill--gray">P${problem.id}</span>
          </div>
          <div class="editor">
            <div class="editor__top">
              <span class="editor__lang"><b style="font-weight:700">C++</b> <span style="color:var(--muted);font-weight:400">· ${esc(LANGUAGE.note)}</span></span>
              <button class="chip" id="btn-template" style="height:24px;font-size:11.5px">插入模板</button>
            </div>
            <div class="editor__body">
              <div class="editor__gutter" id="gutter">1</div>
              <textarea class="editor__code" id="code" spellcheck="false" placeholder="在此粘贴或输入代码…"></textarea>
            </div>
            <div class="editor__foot">
              <span class="editor__foot-meta">${tests.length} 个测试点<span class="editor__foot-limit"> · 限时 ${num(problem.time_limit, 1000)} ms</span></span>
              <span style="display:flex;gap:8px">
                <button class="btn btn--sm" id="btn-run">▶ 运行</button>
                <button class="btn btn--primary btn--sm" id="btn-submit">提交评测</button>
              </span>
            </div>
          </div>

          <div class="ide" id="ide-panel" hidden>
            <div class="ide__head">
              <b>IDE 调试</b>
              <button class="ide__close" id="ide-close" title="收起">收起</button>
            </div>
            <div class="ide__tabs" id="ide-tabs">
              ${samples.map((_s, i) => `<button class="ide__tab ${i === 0 ? 'is-active' : ''}" data-sample="${i}">样例 ${i + 1}</button>`).join('')}
              <button class="ide__tab ${samples.length ? '' : 'is-active'}" data-sample="custom">自定义</button>
            </div>
            <div class="ide__field">
              <label>标准输入 <i>可直接改，不写进提交记录</i></label>
              <textarea class="ide__stdin" id="ide-input" spellcheck="false" placeholder="程序的标准输入，留空表示无输入"></textarea>
            </div>
            <div class="ide__row">
              <span class="ide__status" id="ide-status">运行只做本地调试，不计入提交记录</span>
              <button class="btn btn--primary btn--sm" id="ide-run">运行</button>
            </div>
            <div class="ide__out" id="ide-out">
              <div class="ide__empty">点「运行」查看程序输出</div>
            </div>
          </div>
          ${judgeChannel() === 'public'
            ? `<p class="judge-note">本站在纯静态环境下运行，评测由 <b>Judge0 公共评测机</b>（GCC 14.1）完成，
                 代码会发送到 ce.judge0.com；请勿提交含敏感信息的代码。</p>`
            : ''}
          <div id="result-area" style="margin-top:12px"></div>
          <div class="hint-box" style="margin-top:12px">
            <b>C++17</b>：用 <code>cin</code> / <code>scanf</code> 读入，<code>cout</code> / <code>printf</code> 输出。
            开启 <code>ios::sync_with_stdio(false)</code> 可显著提速，注意行末不要输出多余空格。
          </div>
        </div>
      </aside>
    </div>
  </div>`;

  /* ---------- 样例复制 ---------- */
  root.querySelectorAll('[data-copy]').forEach((btn) => {
    btn.onclick = async () => {
      const [idx, kind] = btn.dataset.copy.split('-');
      const text = kind === 'in' ? samples[Number(idx)].input : samples[Number(idx)].output;
      try {
        await navigator.clipboard.writeText(text);
        btn.textContent = '已复制';
        setTimeout(() => (btn.textContent = '复制'), 1400);
      } catch {
        toast('复制失败，请手动选择', 'err');
      }
    };
  });

  /* ---------- 编辑器 ---------- */
  const codeEl = root.querySelector('#code');
  const gutter = root.querySelector('#gutter');
  const syncGutter = () => {
    const lines = codeEl.value.split('\n').length;
    gutter.innerHTML = Array.from({ length: lines }, (_, i) => i + 1).join('<br>');
  };
  codeEl.addEventListener('input', syncGutter);
  codeEl.addEventListener('scroll', () => { gutter.scrollTop = codeEl.scrollTop; });
  codeEl.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const s = codeEl.selectionStart;
      const t = codeEl.selectionEnd;
      codeEl.value = codeEl.value.slice(0, s) + '  ' + codeEl.value.slice(t);
      codeEl.selectionStart = codeEl.selectionEnd = s + 2;
      syncGutter();
    }
  });
  root.querySelector('#btn-template').onclick = () => {
    codeEl.value = CODE_TEMPLATE;
    syncGutter();
    codeEl.focus();
  };

  // 从「提交详情」点「再做一次」带过来的代码
  try {
    const redo = sessionStorage.getItem('jiangpin.redo');
    if (redo) {
      codeEl.value = redo;
      sessionStorage.removeItem('jiangpin.redo');
    }
  } catch (_) { /* 忽略隐私模式报错 */ }
  syncGutter();

  /* ---------- IDE 调试（运行样例 / 自定义输入） ---------- */
  const idePanel = root.querySelector('#ide-panel');
  const ideInput = root.querySelector('#ide-input');
  const ideOut = root.querySelector('#ide-out');
  const ideStatus = root.querySelector('#ide-status');
  const ideRunBtn = root.querySelector('#ide-run');
  const ideTabs = root.querySelectorAll('#ide-tabs .ide__tab');
  let ideSample = samples.length ? 0 : 'custom';
  let ideRunning = false;

  /* 与判题机同一套归一化：忽略行尾空格与末尾空行 */
  const normOut = (t) => String(t ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/, ''))
    .join('\n')
    .replace(/\n+$/, '');

  if (samples.length) ideInput.value = samples[0].input || '';

  function selectSample(key, force = true) {
    ideSample = key;
    ideTabs.forEach((t) => t.classList.toggle('is-active', String(t.dataset.sample) === String(key)));
    const smp = key === 'custom' ? null : samples[Number(key)];
    if (smp && (force || !ideInput.value.trim())) ideInput.value = smp.input || '';
  }

  function openIde(key) {
    idePanel.hidden = false;
    if (key !== undefined && key !== null) selectSample(key, true);
    else if (!ideInput.value.trim() && samples.length) selectSample(ideSample, true);
  }

  function renderIdeOut(r) {
    if (r.compileError) {
      ideStatus.textContent = '编译错误 · 看下面的编译器输出';
      ideStatus.className = 'ide__status is-bad';
      ideOut.innerHTML = `<pre class="ide__pre is-err">${esc(r.compileError)}</pre>`;
      return;
    }
    const meta = { OK: ['运行完成', 'is-ok'], TLE: ['运行超时', 'is-warn'], RE: ['运行错误', 'is-bad'] };
    const [label, cls] = meta[r.status] || ['运行完成', 'is-ok'];
    let cmp = '';
    const smp = ideSample === 'custom' ? null : samples[Number(ideSample)];
    if (smp) {
      const same = normOut(smp.output) === normOut(r.output);
      cmp = same
        ? '<span class="ide__cmp is-ok">✓ 与样例输出一致</span>'
        : '<span class="ide__cmp is-bad">✗ 与样例输出不一致</span>';
    }
    ideStatus.className = `ide__status ${cls}`;
    ideStatus.innerHTML = `${label} · ${num(r.time, 0)} ms${r.provider === 'judge0' ? ' · 公共评测机' : ''}${cmp ? ' ' + cmp : ''}`;
    ideOut.innerHTML = `
      <pre class="ide__pre${r.output ? '' : ' is-empty'}">${r.output ? esc(r.output) : '（无输出）'}</pre>
      ${r.stderr ? `<div class="ide__stderr"><b>stderr</b><pre class="ide__pre is-err">${esc(r.stderr)}</pre></div>` : ''}`;
  }

  async function runIde() {
    if (ideRunning) return;
    const code = codeEl.value;
    if (!code.trim()) { toast('先写点代码再运行', 'err'); codeEl.focus(); return; }
    ideRunning = true;
    ideRunBtn.disabled = true;
    ideRunBtn.innerHTML = '<span class="spinner"></span> 运行中';
    ideStatus.textContent = '正在编译运行…';
    ideStatus.className = 'ide__status';
    ideOut.innerHTML = '<div class="ide__empty"><span class="spinner"></span> 正在编译运行…</div>';
    try {
      const r = await runCode(code, ideInput.value, { timeLimit: num(problem.time_limit, 1000) });
      renderIdeOut(r);
    } catch (e) {
      ideStatus.textContent = '运行失败';
      ideStatus.className = 'ide__status is-bad';
      ideOut.innerHTML = `<pre class="ide__pre is-err">${esc(e.message || '请稍后重试')}</pre>`;
    } finally {
      ideRunning = false;
      ideRunBtn.disabled = false;
      ideRunBtn.textContent = '运行';
    }
  }

  root.querySelector('#btn-run').onclick = () => { openIde(); runIde(); };
  root.querySelector('#ide-close').onclick = () => { idePanel.hidden = true; };
  ideRunBtn.onclick = () => runIde();
  ideTabs.forEach((t) => { t.onclick = () => selectSample(t.dataset.sample); });
  ideInput.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); runIde(); }
  });
  root.querySelectorAll('[data-run]').forEach((btn) => {
    btn.onclick = () => { openIde(btn.dataset.run); runIde(); };
  });

  /* ---------- Tab 切换 ---------- */
  const panes = {
    statement: root.querySelector('#pane-statement'),
    solutions: root.querySelector('#pane-solutions'),
    records: root.querySelector('#pane-records'),
    discuss: root.querySelector('#pane-discuss'),
  };
  const loaded = { solutions: false, records: false, discuss: false };

  root.querySelectorAll('#prob-tabs .tab').forEach((tab) => {
    tab.onclick = async () => {
      root.querySelectorAll('#prob-tabs .tab').forEach((t) => t.classList.toggle('is-active', t === tab));
      Object.entries(panes).forEach(([k, el]) => { el.style.display = k === tab.dataset.tab ? '' : 'none'; });
      if (tab.dataset.tab === 'solutions' && !loaded.solutions) {
        loaded.solutions = true;
        await paintSolutions();
      }
      if (tab.dataset.tab === 'records' && !loaded.records) {
        loaded.records = true;
        await paintRecords();
      }
      if (tab.dataset.tab === 'discuss' && !loaded.discuss) {
        loaded.discuss = true;
        await paintDiscuss();
      }
    };
  });

  /* ---------- 待做 / 收藏 ---------- */
  const todoBtn = root.querySelector('#btn-todo');
  const starBtn = root.querySelector('#btn-star');

  async function applyFav(kind, btn, onText, offText) {
    if (!isLoggedIn()) {
      toast('登录后才能收藏题目');
      openLogin();
      return;
    }
    try {
      const r = await toggleFavorite(id, kind);
      const isOn = r.on && r.kind === kind;
      btn.classList.toggle('is-active', isOn);
      btn.textContent = isOn ? onText : offText;
      toast(isOn ? '已加入' + (kind === 'todo' ? '待做' : '收藏') : '已移出');
    } catch (e) {
      toast(e.message || '操作失败');
    }
  }

  todoBtn.onclick = () => applyFav('todo', todoBtn, '✓ 已在待做', '加入待做');
  starBtn.onclick = () => applyFav('star', starBtn, '★ 已收藏', '☆ 收藏');

  /* ---------- 加入题单 ---------- */
  root.querySelector('#btn-set').onclick = () => {
    if (!isLoggedIn()) { toast('登录后才能加入题单'); openLogin(); return; }
    openSetPicker();
  };

  async function openSetPicker() {
    let sets = [];
    let loadErr = '';
    try { sets = await listProblemSets(); } catch (e) { loadErr = e.message || '题单加载失败'; }
    const my = String(myUid() || '');

    openModal({
      title: '加入题单',
      subtitle: `P${problem.id} ${problem.title}`,
      body: `
        ${loadErr ? `<p class="form-msg is-err" style="color:#b32b30;font-size:12px;margin:0 0 10px">${esc(loadErr)}</p>` : ''}
        <p class="set-pick__hint">点一下即加入，再点一下移出；官方题单只有管理员能改。</p>
        <div class="set-pick" id="set-list">
          ${sets.length ? sets.map((set) => {
            const ids = (Array.isArray(set.problem_ids) ? set.problem_ids : []).map(Number);
            const has = ids.includes(Number(id));
            const official = !set.owner_id;
            const mine = !official && String(set.owner_id) === my;
            const locked = official && !isAdmin();
            return `<button type="button" class="set-pick__row ${has ? 'is-on' : ''}" data-set="${set.id}" data-locked="${locked ? 1 : 0}">
              <span class="set-pick__check">${has ? '✓' : ''}</span>
              <span class="set-pick__main">
                <b>${esc(set.title)}</b>
                <i><span class="set-pick__count">${ids.length}</span> 题 · ${official ? '官方题单' : mine ? '我的题单' : esc(set.owner_name || '他人题单')}${locked ? ' · 仅管理员可改' : ''}</i>
              </span>
            </button>`;
          }).join('') : `<div class="empty" style="padding:16px 0">还没有题单，在下面新建一个</div>`}
        </div>
        <div class="set-new">
          <input class="input" id="set-new-title" maxlength="40" placeholder="新建题单，例如：我的 DP 练习" />
          <button class="btn btn--primary btn--sm" id="set-new-btn">新建并加入</button>
        </div>`,
      onMount(modal, close) {
        modal.querySelectorAll('.set-pick__row').forEach((row) => {
          row.onclick = async () => {
            if (row.dataset.locked === '1') {
              toast('官方题单只有管理员能修改，可以在下面新建一个自己的题单');
              return;
            }
            if (row.dataset.busy) return;
            const setId = Number(row.dataset.set);
            const on = !row.classList.contains('is-on');
            row.dataset.busy = '1';
            row.classList.add('is-busy');
            try {
              const updated = await setProblemInSet(setId, id, on);
              row.classList.toggle('is-on', on);
              row.querySelector('.set-pick__check').textContent = on ? '✓' : '';
              const countEl = row.querySelector('.set-pick__count');
              if (countEl && Array.isArray(updated.problem_ids)) countEl.textContent = String(updated.problem_ids.length);
              toast(on ? '已加入题单' : '已移出题单', 'ok');
            } catch (e) {
              toast(e.message || '操作失败，请稍后重试', 'err');
            } finally {
              delete row.dataset.busy;
              row.classList.remove('is-busy');
            }
          };
        });

        modal.querySelector('#set-new-btn').onclick = async (e) => {
          const btn = e.currentTarget;
          const title = modal.querySelector('#set-new-title').value.trim();
          if (!title) { toast('先给题单起个名字', 'err'); modal.querySelector('#set-new-title').focus(); return; }
          btn.disabled = true;
          btn.textContent = '创建中…';
          try {
            const set = await createProblemSet({
              title,
              description: '',
              level: num(problem.difficulty, 1),
              problem_ids: [Number(id)],
            });
            toast(`已新建题单「${title}」并加入本题`, 'ok');
            close();
            if (set?.id) setTimeout(() => go(`/training/${set.id}`), 400);
          } catch (err) {
            btn.disabled = false;
            btn.textContent = '新建并加入';
            toast(err.message || '新建失败', 'err');
          }
        };
      },
    });
  }

  /* ---------- 讨论区 ---------- */
  async function paintDiscuss() {
    const pane = panes.discuss;
    pane.innerHTML = `<div style="padding:26px;text-align:center"><span class="spinner"></span></div>`;
    const list = await listComments(id).catch(() => []);
    const myUid = state.session?.user?.id;

    pane.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;margin:6px 0 14px">
        <div style="font-size:13px;color:var(--muted)">共 ${list.length} 条讨论 · 说说你的思路或踩过的坑</div>
      </div>
      <div class="comment-form">
        <textarea class="textarea" id="comment-input" rows="3" placeholder="写点对这道题的看法…（支持 Markdown 片段）"></textarea>
        <div style="display:flex;justify-content:flex-end;margin-top:8px">
          <button class="btn btn--primary btn--sm" id="btn-comment">发表</button>
        </div>
      </div>
      <div class="comment-list">
        ${list.length ? list.map((c) => `
          <div class="comment">
            ${avatarHtml(c.owner_name || '匿名')}
            <div class="comment__body">
              <div class="comment__head">
                <b>${esc(c.owner_name || '匿名同学')}</b>
                <span>${esc(timeAgo(c.created_at))}</span>
                ${myUid && c.owner_id === myUid ? `<button class="link-btn link-btn--danger" data-del="${c.id}">删除</button>` : ''}
              </div>
              <div class="comment__text">${renderMarkdown(c.content || '')}</div>
            </div>
          </div>`).join('') : `<div class="empty" style="padding:26px 0">还没有人发言，来做第一个</div>`}
      </div>`;

    pane.querySelector('#btn-comment').onclick = async () => {
      const input = pane.querySelector('#comment-input');
      const text = input.value.trim();
      if (!text) return toast('先写点内容');
      if (!isLoggedIn()) { toast('登录后才能发言'); openLogin(); return; }
      try {
        await createComment(id, text);
        toast('已发表', 'ok');
        await paintDiscuss();
      } catch (e) {
        toast(e.message || '发表失败');
      }
    };

    pane.querySelectorAll('[data-del]').forEach((btn) => {
      btn.onclick = async () => {
        try {
          await deleteComment(Number(btn.dataset.del));
          toast('已删除');
          await paintDiscuss();
        } catch (e) {
          toast(e.message || '删除失败');
        }
      };
    });
  }

  /* 锁定提示：显示门槛、当前最高分与进度条 */
  function solutionsLockHtml() {
    const total = Math.max(1, gate.score);
    const pct = Math.min(100, Math.round((gate.best / total) * 100));
    const need = Math.max(0, gate.score - gate.best);
    const logged = isLoggedIn();
    return `
      <div class="sol-lock">
        <div class="sol-lock__icon">🔒</div>
        <h3 class="sol-lock__title">${logged ? '题解还没解锁' : '登录并提交后可见题解'}</h3>
        <p class="sol-lock__desc">
          本题提交得分达到 <b>${gate.score}</b> 分后，才能查看别人写的题解${logged ? '' : '。先登录，把代码交上去试试'}。
        </p>
        ${logged ? `
          <div class="sol-lock__bar"><i style="width:${pct}%"></i></div>
          <div class="sol-lock__meta">
            <span>你当前最高 <b>${gate.best}</b> 分</span>
            <span>${need > 0 ? `还差 ${need} 分解锁` : '已达标'}</span>
          </div>` : ''}
        <div class="sol-lock__actions">
          ${logged
            ? '<button class="btn btn--primary" id="sol-go">去提交代码</button>'
            : '<button class="btn btn--primary" id="sol-login">登录后提交</button>'}
          ${logged ? `<a class="btn btn--ghost" href="#/submissions?mine=1&problem=${id}">我的提交记录</a>` : ''}
        </div>
        <p class="sol-lock__note">没解锁时仍能看到自己写过的题解；管理员不受限制。</p>
      </div>`;
  }

  function bindLockActions(pane) {
    pane.querySelector('#sol-go')?.addEventListener('click', () => {
      root.querySelector('.submit-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setTimeout(() => root.querySelector('#code')?.focus(), 350);
    });
    pane.querySelector('#sol-login')?.addEventListener('click', () => openLogin());
  }

  /* 解锁后把标签上的锁换回篇数，并重画（如果在看题解页） */
  function refreshSolutionsTab() {
    const tab = root.querySelector('#prob-tabs .tab[data-tab="solutions"]');
    if (!tab) return;
    tab.innerHTML = gate.unlocked
      ? `题解 <span style="color:var(--muted)">${solutions.length}</span>`
      : `题解 <span class="tab__lock" title="提交得分达到 ${gate.score} 分解锁">🔒</span>`;
  }

  async function paintSolutions() {
    const pane = panes.solutions;
    if (!gate.unlocked) {
      pane.innerHTML = solutionsLockHtml();
      bindLockActions(pane);
      return;
    }
    pane.innerHTML = `<div style="padding:26px;text-align:center"><span class="spinner"></span></div>`;
    const list = await listSolutions(id).catch(() => []);
    if (!gate.unlocked) {
      pane.innerHTML = solutionsLockHtml();
      bindLockActions(pane);
      return;
    }
    pane.innerHTML = `
      ${isAdmin() && gate.score > 0 && gate.best < gate.score ? `
        <div class="sol-admin-note">你是管理员，可以看到全部题解；普通用户需要本题得分 ≥ <b>${gate.score}</b> 分。</div>` : ''}
      <div style="display:flex;align-items:center;justify-content:space-between;margin:6px 0 14px">
        <div style="font-size:13px;color:var(--muted)">共 ${list.length} 篇题解</div>
        <button class="btn btn--sm" id="btn-new-solution">写题解</button>
      </div>
      ${list.length ? list.map((s) => `
        <div class="card card--pad" style="margin-bottom:12px">
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">
            ${avatarHtml(s.owner_name || '匿名')}
            <div>
              <div style="font-weight:650;font-size:13.5px">${esc(s.title)}</div>
              <div style="font-size:11.5px;color:var(--muted)">${esc(s.owner_name || '匿名同学')} · ${timeAgo(s.created_at)}</div>
            </div>
          </div>
          <div class="prose" style="font-size:13.5px">${renderMarkdown(s.content)}</div>
        </div>`).join('') : `<div class="empty"><strong>还没有题解</strong>成为第一个分享思路的人</div>`}`;

    pane.querySelector('#btn-new-solution').onclick = () => {
      if (!isLoggedIn()) { openLogin(); return; }
      openModal({
        title: '写一篇题解',
        subtitle: `P${problem.id} ${problem.title}`,
        wide: true,
        body: `
          <div class="field"><label>标题</label><input class="input" id="sol-title" placeholder="例如：前缀和 + 二分，O(n log n)" /></div>
          <div class="field" style="margin-top:12px">
            <label>正文（支持 Markdown）</label>
            <textarea class="textarea textarea--code" id="sol-content" style="min-height:220px" placeholder="思路、复杂度分析、易错点…"></textarea>
          </div>
          <div style="display:flex;justify-content:flex-end;margin-top:14px">
            <button class="btn btn--primary" id="sol-save">发布题解</button>
          </div>`,
        onMount(modal, close) {
          modal.querySelector('#sol-save').onclick = async (e) => {
            const btn = e.currentTarget;
            const title = modal.querySelector('#sol-title').value.trim();
            const content = modal.querySelector('#sol-content').value.trim();
            if (!title || !content) return toast('标题和正文都要填写', 'err');
            btn.disabled = true;
            btn.textContent = '发布中…';
            try {
              await createSolution({ problem_id: id, title, content, owner_name: myName() });
              toast('题解已发布', 'ok');
              close();
              loaded.solutions = false;
              await paintSolutions();
            } catch (err) {
              btn.disabled = false;
              btn.textContent = '发布题解';
              toast(err.message || '发布失败', 'err');
            }
          };
        },
      });
    };
  }

  async function paintRecords() {
    const pane = panes.records;
    pane.innerHTML = `<div style="padding:26px;text-align:center"><span class="spinner"></span></div>`;
    const res = await listSubmissions({ problemId: id, size: 15 }).catch(() => ({ rows: [], total: 0 }));
    pane.innerHTML = res.rows.length ? `
      <div class="table-wrap"><table class="tbl">
        <thead><tr><th>#</th><th>用户</th><th>状态</th><th>得分</th><th>耗时</th><th>时间</th></tr></thead>
        <tbody>
          ${res.rows.map((r) => {
            const m = statusMeta(r.status);
            return `<tr>
              <td class="tbl__id">R${r.id}</td>
              <td>${esc(r.owner_name || '匿名同学')}</td>
              <td><span class="pill ${r.status === 'AC' ? 'pill--green' : r.status === 'WA' ? 'pill--red' : 'pill--amber'}">${m.short} ${m.text}</span></td>
              <td class="num">${num(r.score)}</td>
              <td class="num">${num(r.time_ms)} ms</td>
              <td style="color:var(--muted);font-size:12px">${timeAgo(r.created_at)}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table></div>
      <div style="text-align:right;padding-top:12px"><a class="section__more" href="#/submissions?problem=${id}">查看全部 ${res.total} 条记录 →</a></div>
    ` : `<div class="empty"><strong>还没有人提交</strong>你可以成为第一个</div>`;
  }

  /* ---------- 提交评测 ---------- */
  const resultArea = root.querySelector('#result-area');
  const submitBtn = root.querySelector('#btn-submit');
  let judging = false;

  function renderResult(result, pending) {
    if (pending) {
      resultArea.innerHTML = `<div class="verdict" style="background:#f7f9fd;border-color:var(--border);color:var(--text-2)">
        <div class="verdict__icon"><span class="spinner"></span></div>
        <div><b>正在评测…</b><small>${esc(pending)}</small></div>
      </div>`;
      return;
    }
    const m = statusMeta(result.status);
    /* 实际走了公共评测（静态托管兜底）时补一条说明，避免用户不知情 */
    if (result.provider === 'judge0' && !root.querySelector('.judge-note')) {
      const note = document.createElement('p');
      note.className = 'judge-note';
      note.innerHTML = '当前环境没有自建评测服务，本次评测由 <b>Judge0 公共评测机</b>（GCC 14.1）完成，代码会发送到 ce.judge0.com。';
      resultArea.parentNode.insertBefore(note, resultArea);
    }
    resultArea.innerHTML = `
      <div class="verdict verdict--${m.cls}">
        <div class="verdict__icon">${result.status === 'AC' ? '🎉' : result.status === 'WA' ? '❌' : result.status === 'TLE' ? '⏱' : '⚠️'}</div>
        <div style="flex:1;min-width:0">
          <b>${m.label} · ${m.text}</b>
          <small>通过 ${result.passed}/${result.total} 个测试点 · 得分 ${result.score} · 耗时 ${result.time} ms${result.provider === 'judge0' ? ' · 公共评测机' : ''}</small>
          ${result.message ? `<small style="display:block;margin-top:3px;opacity:.9">${esc(result.message)}</small>` : ''}
          <div class="testcases">
            ${(result.results || []).map((r, i) => {
              const rm = statusMeta(r.status);
              return `<span class="tc tc--${rm.cls}" title="测试点 ${i + 1}：${rm.text}">${i + 1}</span>`;
            }).join('')}
          </div>
        </div>
      </div>
      ${result.status === 'WA' && result.failed ? `
        <div class="sample" style="grid-template-columns:1fr;margin-top:10px">
          <div class="sample__box"><div class="sample__head"><span>该测试点输入</span></div><pre>${esc(result.failed.input)}</pre></div>
          <div class="sample__box"><div class="sample__head"><span>期望输出</span></div><pre>${esc(result.failed.expected)}</pre></div>
          <div class="sample__box"><div class="sample__head"><span>你的输出</span></div><pre>${esc(result.failed.output || '(无输出)')}</pre></div>
        </div>` : ''}
      ${result.status === 'CE' && result.compileError ? `
        <div class="sample" style="grid-template-columns:1fr;margin-top:10px">
          <div class="sample__box"><div class="sample__head"><span>编译器输出</span></div><pre style="color:#b32b30">${esc(result.compileError)}</pre></div>
        </div>` : ''}
      <div style="margin-top:10px;display:flex;gap:8px">
        <a class="btn btn--sm" href="#/submissions?mine=1&problem=${id}">我的提交记录</a>
        ${result.status !== 'AC' ? '<button class="btn btn--sm" id="btn-retry">再试一次</button>' : ''}
      </div>`;
    resultArea.querySelector('#btn-retry')?.addEventListener('click', () => codeEl.focus());
  }

  submitBtn.onclick = async () => {
    if (judging) return;
    if (!isLoggedIn()) { toast('请先登录后再提交', 'err'); openLogin(); return; }
    const code = codeEl.value;
    if (!code.trim()) { toast('代码不能为空', 'err'); return; }
    if (!tests.length) { toast('该题目未配置测试点，暂时无法评测', 'err'); return; }

    judging = true;
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span class="spinner"></span> 评测中';
    renderResult(null, '正在创建评测记录…');

    let subId = null;
    try {
      const wasSolved = solved.has(Number(id));
      const sub = await createSubmission({
        problem_id: id,
        contest_id: contestId,
        owner_name: myName(),
        language: 'cpp',
        code,
        status: 'JUDGING',
        total: tests.length,
        message: '',
      });
      subId = sub?.id || null;

      const result = await judge(code, tests, {
        timeLimit: num(problem.time_limit, 1000),
        onProgress(passedCount, totalCount) {
          renderResult(null, `正在评测测试点 ${Math.min(passedCount + 2, totalCount)} / ${totalCount}…`);
        },
      });

      const failedIndex = result.results.findIndex((r) => r.status !== 'AC');
      if (failedIndex >= 0) {
        result.failed = {
          input: tests[failedIndex].input,
          expected: tests[failedIndex].output,
          output: result.results[failedIndex].output || '',
          status: result.results[failedIndex].status,
        };
      }

      if (subId) {
        await updateSubmission(subId, {
          status: result.status,
          score: result.score,
          passed: result.passed,
          total: result.total,
          time_ms: result.time,
          message: result.message || '',
        }).catch((e) => console.warn('[Jiangpin] 评测结果写入失败', e.message));
      }

      renderResult(result);

      /* 得分够了就地解锁题解，不用刷新页面 */
      gate.best = Math.max(gate.best, num(result.score, 0));
      if (!gate.unlocked && gate.score > 0 && gate.best >= gate.score) {
        gate.unlocked = true;
        refreshSolutionsTab();
        if (loaded.solutions) await paintSolutions();
        toast(`得分 ${gate.best}，已解锁本题题解`, 'ok');
      }

      // 更新个人统计
      try {
        const p = state.profile || (await ensureProfile());
        if (p) {
          const firstAc = result.status === 'AC' && !wasSolved;
          await updateProfile({
            submit_count: num(p.submit_count) + 1,
            exp: num(p.exp) + (result.status === 'AC' ? 20 + num(problem.difficulty) * 8 : 2),
            solved: num(p.solved) + (firstAc ? 1 : 0),
          });
          if (firstAc) {
            state.solvedIds?.add(Number(id));
            toast('恭喜，首次通过该题！', 'ok');
          }
        }
      } catch (e) {
        console.warn('[Jiangpin] 统计更新失败', e.message);
      }

      submissionStats(true);
      loaded.records = false;
    } catch (e) {
      const unavailable = e instanceof JudgeUnavailable;
      resultArea.innerHTML = unavailable
        ? `<div class="verdict verdict--tle"><div class="verdict__icon">⚙️</div>
            <div><b>判题服务未启动</b><small>${esc(e.message)}</small></div></div>`
        : `<div class="verdict verdict--re"><div class="verdict__icon">⚠️</div>
            <div><b>评测失败</b><small>${esc(e.message || '请稍后重试')}</small></div></div>`;
      if (subId) {
        updateSubmission(subId, { status: 'CE', message: e.message || '评测异常' }).catch(() => {});
      }
    } finally {
      judging = false;
      submitBtn.disabled = false;
      submitBtn.textContent = '提交评测';
    }
  };
}

function notFound() {
  return `<div class="container"><div class="notfound">
    <b>404</b><p style="color:var(--muted)">题目不存在或已被删除</p>
    <a class="btn btn--primary" href="#/problems">返回题库</a>
  </div></div>`;
}
