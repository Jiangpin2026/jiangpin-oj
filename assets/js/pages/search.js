import { esc, diffHtml, timeAgo, levelOf, avatarHtml, isLoggedIn } from '../core.js';
import { searchAll } from '../data.js';

export async function render(root, params = new URLSearchParams()) {
  const kw = (params.get('q') || '').trim();

  root.innerHTML = `
    <div class="container">
      <div class="page-head">
        <div>
          <h1>搜索</h1>
          <p>${kw ? `关键词「${esc(kw)}」的搜索结果` : '输入关键词，一次搜题目、比赛、题单和用户。'}</p>
        </div>
      </div>
      <form class="search search--page" id="page-search" autocomplete="off">
        <input id="page-search-input" type="search" placeholder="输入关键词后回车" value="${esc(kw)}" />
        <button class="btn btn--primary" type="submit">搜索</button>
      </form>
      <div id="result-area"><div style="padding:36px;text-align:center"><span class="spinner"></span></div></div>
    </div>`;

  const input = root.querySelector('#page-search-input');
  root.querySelector('#page-search').onsubmit = (e) => {
    e.preventDefault();
    const q = input.value.trim();
    location.hash = q ? `#/search?q=${encodeURIComponent(q)}` : '#/search';
  };

  const area = root.querySelector('#result-area');
  if (!kw) {
    area.innerHTML = `<div class="empty"><strong>想看点什么？</strong>
      试试搜「二分」「动态规划」，或者直接去 <a href="#/problems" style="color:var(--brand)">题库</a> 翻一翻。</div>`;
    input.focus();
    return;
  }

  let data;
  try {
    data = await searchAll(kw);
  } catch (e) {
    area.innerHTML = `<div class="empty"><strong>搜索失败</strong>${esc(e.message || '请稍后重试')}</div>`;
    return;
  }

  const total = data.problems.length + data.contests.length + data.users.length + data.sets.length;
  if (!total) {
    area.innerHTML = `<div class="empty"><strong>没有找到「${esc(kw)}」</strong>换个关键词，或者自己创建一道题</div>`;
    return;
  }

  const section = (title, count, body) => (count
    ? `<section class="search-block"><h2 class="search-block__title">${title}<span>${count}</span></h2>${body}</section>`
    : '');

  area.innerHTML = `
    ${section('题目', data.problems.length, `
      <div class="table-wrap"><table class="tbl">
        <tbody>${data.problems.map((p) => `<tr>
          <td class="tbl__id" style="width:80px">P${p.id}</td>
          <td><a class="tbl__title" href="#/problem/${p.id}">${esc(p.title)}</a></td>
          <td style="width:120px">${diffHtml(p.difficulty)}</td>
          <td style="width:200px">${(p.tags || []).slice(0, 3).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</td>
        </tr>`).join('')}</tbody>
      </table></div>`)}

    ${section('题单', data.sets.length, `
      <div class="search-list">${data.sets.map((s) => `<a class="search-row" href="#/training/${s.id}">
        <b>${esc(s.title)}</b>
        <span>${(s.problem_ids || []).length} 道题</span>
      </a>`).join('')}</div>`)}

    ${section('比赛', data.contests.length, `
      <div class="search-list">${data.contests.map((c) => `<a class="search-row" href="#/contest/${c.id}">
        <b>${esc(c.title)}</b>
        <span>${esc(timeAgo(c.start_at))}开始</span>
      </a>`).join('')}</div>`)}

    ${section('用户', data.users.length, `
      <div class="search-list">${data.users.map((u) => {
        const lv = levelOf(u.exp);
        return `<a class="search-row" href="#/user/${encodeURIComponent(u.owner_id)}">
          ${avatarHtml(u.username)}
          <b>${esc(u.username)}</b>
          <span>Lv.${lv.level} ${esc(lv.title)} · 通过 ${u.solved ?? 0} 题</span>
        </a>`;
      }).join('')}</div>`)}
  `;
}
