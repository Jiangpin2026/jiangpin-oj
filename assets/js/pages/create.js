import { esc, num, DIFFICULTIES, TAGS, isLoggedIn, toast, go } from '../core.js';
import { createProblem, myName } from '../data.js';
import { openLogin, openModal, loginGate, bindLoginGate, loadingBlock } from '../layout.js';
import { renderMarkdown } from '../markdown.js';

export async function render(root) {
  if (!isLoggedIn()) {
    root.innerHTML = `<div class="container" style="max-width:640px;margin-top:40px">
      ${loginGate('登录后才能创建题目', '创建题目需要绑定出题人身份，题目会展示在题库中供所有人练习。')}
    </div>`;
    bindLoginGate(root);
    return;
  }

  root.innerHTML = `
  <div class="container" style="max-width:900px">
    <div class="page-head">
      <div>
        <h1>创建题目</h1>
        <p>写清楚题面、输入输出格式与测试点，发布后即可在题库中被评测。</p>
      </div>
      <a class="btn" href="#/problems">返回题库</a>
    </div>

    <form class="card card--pad" id="create-form" style="padding:24px 26px">
      <div class="form-grid">
        <div class="form-row">
          <div class="field">
            <label>题目标题 <span class="req">*</span></label>
            <input class="input" id="f-title" placeholder="例如：区间求和" maxlength="60" />
          </div>
          <div class="field">
            <label>难度 <span class="req">*</span></label>
            <select class="select" id="f-diff" style="height:38px">
              ${DIFFICULTIES.map((d) => `<option value="${d.v}">${d.v} · ${esc(d.name)}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="field">
          <label>标签</label>
          <div class="chips" id="f-tags">
            ${TAGS.map((t) => `<button type="button" class="chip" data-tag="${esc(t)}">${esc(t)}</button>`).join('')}
          </div>
          <div class="desc">可多选，帮助其他人按知识点筛选。</div>
        </div>

        <div class="field">
          <label>题目描述 <span class="req">*</span></label>
          <textarea class="textarea" id="f-statement" style="min-height:150px" placeholder="描述题意，支持 Markdown：**加粗**、行内代码、- 列表、三反引号代码块"></textarea>
        </div>

        <div class="form-row">
          <div class="field">
            <label>输入格式</label>
            <textarea class="textarea" id="f-input" placeholder="例如：第一行一个整数 n…"></textarea>
          </div>
          <div class="field">
            <label>输出格式</label>
            <textarea class="textarea" id="f-output" placeholder="例如：输出一行一个整数…"></textarea>
          </div>
        </div>

        <div class="form-row">
          <div class="field">
            <label>提示 / 数据范围</label>
            <textarea class="textarea" id="f-hint" placeholder="例如：1 ≤ n ≤ 10^5"></textarea>
          </div>
          <div class="field">
            <label>时间限制（毫秒）</label>
            <input class="input" id="f-time" type="number" value="1000" min="500" max="10000" step="100" />
            <div class="desc">C++17 真实编译运行（g++），建议 1000–3000 ms。</div>
          </div>
        </div>

        <div class="field">
          <label>测试点 <span class="req">*</span></label>
          <div class="desc" style="margin-bottom:8px">第一个测试点会作为样例展示。输出需与期望输出逐行完全一致（行尾空格与末尾换行忽略）。</div>
          <div id="tests"></div>
          <div style="display:flex;gap:8px">
            <button type="button" class="btn btn--sm" id="add-test">+ 添加测试点</button>
            <button type="button" class="btn btn--sm" id="preview-btn">预览题面</button>
          </div>
        </div>
      </div>

      <div style="display:flex;align-items:center;justify-content:space-between;margin-top:22px;padding-top:18px;border-top:1px solid var(--border)">
        <span style="font-size:12px;color:var(--muted)">发布后题目即刻进入题库，出题人：${esc(myName() || '你')}</span>
        <div style="display:flex;gap:10px">
          <button type="reset" class="btn" id="reset-btn">重置</button>
          <button type="submit" class="btn btn--primary" id="submit-btn">发布题目</button>
        </div>
      </div>
    </form>
  </div>`;

  const testsBox = root.querySelector('#tests');
  let testSeq = 0;

  function addTest(init = { input: '', output: '' }) {
    testSeq += 1;
    const idx = testSeq;
    const el = document.createElement('div');
    el.className = 'testcase-edit';
    el.dataset.testId = String(idx);
    el.innerHTML = `
      <div class="testcase-edit__head">
        <span>测试点 <b class="tc-no"></b>${idx === 1 ? '（样例）' : ''}</span>
        <button type="button" class="btn btn--sm btn--ghost tc-del" style="color:var(--red)">删除</button>
      </div>
      <div class="testcase-edit__grid">
        <div class="field"><label style="font-size:12px;color:var(--muted)">输入</label>
          <textarea class="textarea textarea--code tc-in" style="min-height:74px" placeholder="留空表示无输入"></textarea></div>
        <div class="field"><label style="font-size:12px;color:var(--muted)">期望输出</label>
          <textarea class="textarea textarea--code tc-out" style="min-height:74px" placeholder="程序应输出的内容"></textarea></div>
      </div>`;
    el.querySelector('.tc-in').value = init.input;
    el.querySelector('.tc-out').value = init.output;
    el.querySelector('.tc-del').onclick = () => {
      if (testsBox.children.length <= 1) { toast('至少保留一个测试点', 'err'); return; }
      el.remove();
      renumber();
    };
    testsBox.appendChild(el);
    renumber();
  }

  function renumber() {
    Array.from(testsBox.children).forEach((el, i) => {
      el.querySelector('.tc-no').textContent = String(i + 1);
      el.querySelector('.testcase-edit__head span').innerHTML =
        `测试点 <b class="tc-no">${i + 1}</b>${i === 0 ? '（样例）' : ''}`;
    });
  }

  addTest({ input: '1 2', output: '3' });
  root.querySelector('#add-test').onclick = () => addTest();

  const selectedTags = new Set();
  root.querySelectorAll('#f-tags .chip').forEach((chip) => {
    chip.onclick = () => {
      const t = chip.dataset.tag;
      if (selectedTags.has(t)) { selectedTags.delete(t); chip.classList.remove('is-active'); }
      else { selectedTags.add(t); chip.classList.add('is-active'); }
    };
  });

  const collect = () => {
    const title = root.querySelector('#f-title').value.trim();
    const statement = root.querySelector('#f-statement').value.trim();
    const tests = Array.from(testsBox.children)
      .map((el) => ({
        input: el.querySelector('.tc-in').value,
        output: el.querySelector('.tc-out').value,
      }))
      .filter((t) => t.output.trim() !== '' || t.input.trim() !== '')
      .map((t, i) => ({ ...t, sample: i === 0 }));
    return {
      title,
      statement,
      tests,
      difficulty: num(root.querySelector('#f-diff').value, 1),
      input_format: root.querySelector('#f-input').value.trim(),
      output_format: root.querySelector('#f-output').value.trim(),
      hint: root.querySelector('#f-hint').value.trim(),
      time_limit: num(root.querySelector('#f-time').value, 1000),
      tags: Array.from(selectedTags),
    };
  };

  root.querySelector('#preview-btn').onclick = () => {
    const d = collect();
    openModal({
      title: d.title || '未命名题目',
      subtitle: `${DIFFICULTIES.find((x) => x.v === d.difficulty)?.name || ''} · 共 ${d.tests.length} 个测试点`,
      wide: true,
      body: `<div class="prose">
        ${renderMarkdown(d.statement || '*还没有填写题目描述*')}
        <h2>输入格式</h2><div>${renderMarkdown(d.input_format || '无')}</div>
        <h2>输出格式</h2><div>${renderMarkdown(d.output_format || '无')}</div>
        ${d.tests[0] ? `<h2>样例</h2><div class="sample">
          <div class="sample__box"><div class="sample__head"><span>输入</span></div><pre>${esc(d.tests[0].input)}</pre></div>
          <div class="sample__box"><div class="sample__head"><span>输出</span></div><pre>${esc(d.tests[0].output)}</pre></div>
        </div>` : ''}
        ${d.hint ? `<h2>提示</h2>${renderMarkdown(d.hint)}` : ''}
      </div>`,
    });
  };

  root.querySelector('#create-form').onsubmit = async (e) => {
    e.preventDefault();
    const data = collect();
    if (!data.title) { toast('请填写题目标题', 'err'); root.querySelector('#f-title').focus(); return; }
    if (!data.statement) { toast('请填写题目描述', 'err'); root.querySelector('#f-statement').focus(); return; }
    if (!data.tests.length) { toast('至少填写一个测试点', 'err'); return; }
    if (data.tests.some((t) => t.output.trim() === '')) { toast('每个测试点的期望输出不能为空', 'err'); return; }
    if (data.tests.length > 12) { toast('测试点最多 12 个', 'err'); return; }

    const btn = root.querySelector('#submit-btn');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> 发布中…';
    try {
      const p = await createProblem(data);
      toast('题目已发布', 'ok');
      go(`/problem/${p.id}`);
    } catch (err) {
      btn.disabled = false;
      btn.textContent = '发布题目';
      toast(err.message || '发布失败，请稍后重试', 'err');
    }
  };

  root.querySelector('#reset-btn').onclick = (e) => {
    e.preventDefault();
    if (!confirm('确定清空当前填写的内容吗？')) return;
    location.reload();
  };
}
