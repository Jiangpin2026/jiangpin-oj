import { esc, num, ratingOf, levelOf, avatarHtml, isLoggedIn, state } from '../core.js';
import { listProfiles, myUid } from '../data.js';

export async function render(root) {
  root.innerHTML = `
    <div class="container">
      <div class="page-head">
        <div><h1>排行榜</h1><p>评分 = 通过题数 × 32 + 经验值加成，实时更新。</p></div>
      </div>
      <div class="card"><div id="r-area"><div style="padding:44px;text-align:center"><span class="spinner"></span></div></div></div>
    </div>`;

  const area = root.querySelector('#r-area');
  const rows = await listProfiles(50).catch(() => []);
  const sorted = [...rows].sort((a, b) => ratingOf(b) - ratingOf(a) || num(b.solved) - num(a.solved));
  const me = isLoggedIn() ? myUid() : null;

  if (!sorted.length) {
    area.innerHTML = `<div class="empty"><strong>榜单还空着</strong>成为第一个被记录的人</div>`;
    return;
  }

  area.innerHTML = `
    <div class="table-wrap">
      <table class="tbl">
        <thead><tr>
          <th style="width:70px">排名</th><th>用户</th><th style="width:150px">等级</th>
          <th style="width:90px">评分</th><th style="width:100px">通过题目</th><th style="width:90px">经验</th><th style="width:100px">连续打卡</th>
        </tr></thead>
        <tbody>
          ${sorted.map((u, i) => {
            const lv = levelOf(u.exp);
            const isMe = me && u.owner_id === me;
            return `<tr style="${isMe ? 'background:#f2f7ff' : ''}">
              <td><span class="medal ${i < 3 ? 'medal--' + (i + 1) : ''}">${i + 1}</span></td>
              <td>
                <a href="#/user/${encodeURIComponent(u.owner_id)}" style="display:flex;align-items:center;gap:9px">
                  ${avatarHtml(u.username)}
                  <span style="font-weight:600">${esc(u.username || '匿名同学')}${isMe ? ' <span class="pill pill--blue" style="height:18px;font-size:10.5px">我</span>' : ''}</span>
                </a>
              </td>
              <td><span class="pill pill--gray">Lv.${lv.level} ${esc(lv.title)}</span></td>
              <td class="num" style="font-weight:700;color:var(--brand);font-size:14px">${ratingOf(u)}</td>
              <td class="num">${num(u.solved)}</td>
              <td class="num" style="color:var(--muted)">${num(u.exp)}</td>
              <td class="num" style="color:var(--muted)">${num(u.streak)} 天</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>`;
}
