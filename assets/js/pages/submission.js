import { esc, fmtDate, timeAgo, go } from '../core.js';
import { getSubmission, getProblem } from '../data.js';
import { statusMeta } from '../judge.js';

function codeBlock(code) {
  const lines = String(code || '').split('\n');
  return `<div class="code-view code-view--numbered">${lines
    .map((line, i) => `<span class="code-line"><i>${i + 1}</i><b>${esc(line) || ' '}</b></span>`)
    .join('')}</div>`;
}

export async function render(root, params = new URLSearchParams()) {
  const id = params.get('id');
  root.innerHTML = `<div class="container"><div style="padding:60px;text-align:center"><span class="spinner"></span></div></div>`;

  let sub;
  try {
    sub = await getSubmission(id);
  } catch (e) {
    sub = null;
  }
  if (!sub) {
    root.innerHTML = `<div class="container"><div class="empty" style="margin-top:40px">
      <strong>提交记录不存在</strong>它可能已被删除
      <div style="margin-top:14px"><a class="btn" href="#/submissions">返回评测记录</a></div>
    </div></div>`;
    return;
  }

  const problem = await getProblem(sub.problem_id).catch(() => null);
  const meta = statusMeta(sub.status);
  const pct = sub.total ? Math.round((Number(sub.passed) / Number(sub.total)) * 100) : 0;

  root.innerHTML = `
    <div class="container">
      <div class="page-head">
        <div>
          <h1>提交 #${sub.id}</h1>
          <p>
            <a href="#/problem/${sub.problem_id}" style="color:var(--brand);font-weight:600">${esc(problem?.title || `题目 ${sub.problem_id}`)}</a>
            · ${esc(sub.owner_name || '匿名同学')} · ${esc(fmtDate(sub.created_at))}
          </p>
        </div>
        <div style="display:flex;gap:10px">
          <a class="btn" href="#/submissions?mine=1">我的提交</a>
          <button class="btn btn--primary" id="btn-redo">再做一次</button>
        </div>
      </div>

      <div class="sub-hero sub-hero--${meta.cls}">
        <div class="sub-hero__verdict">
          <b>${esc(meta.short)}</b>
          <span>${esc(meta.label)}</span>
        </div>
        <div class="sub-hero__stats">
          <div><small>测试点</small><b>${sub.passed ?? 0}/${sub.total ?? 0}</b></div>
          <div><small>耗时</small><b>${sub.time_ms ?? 0} ms</b></div>
          <div><small>语言</small><b>${sub.language === 'cpp' ? 'C++17' : esc(sub.language || 'C++')}</b></div>
          <div><small>得分</small><b>${sub.score ?? pct}</b></div>
        </div>
      </div>

      ${sub.message ? `<div class="sub-msg">${esc(sub.message)}</div>` : ''}

      <div class="card" style="margin-top:16px">
        <div class="card__head" style="display:flex;align-items:center;justify-content:space-between;padding:14px 18px 0">
          <h2 style="font-size:14px;margin:0">源代码</h2>
          <button class="chip" id="btn-copy-code" style="height:26px">复制代码</button>
        </div>
        <div style="padding:12px 18px 18px">
          ${codeBlock(sub.code)}
        </div>
      </div>

      <p style="margin-top:14px"><a class="link-btn" href="#/submissions">← 返回评测记录</a></p>
    </div>`;

  root.querySelector('#btn-redo').onclick = () => {
    try { sessionStorage.setItem('jiangpin.redo', sub.code || ''); } catch (_) { /* 忽略 */ }
    go(`/problem/${sub.problem_id}`);
  };

  const copyBtn = root.querySelector('#btn-copy-code');
  copyBtn.onclick = async () => {
    try {
      await navigator.clipboard.writeText(sub.code || '');
      copyBtn.textContent = '已复制';
    } catch {
      copyBtn.textContent = '复制失败';
    }
    setTimeout(() => { copyBtn.textContent = '复制代码'; }, 1500);
  };
}
