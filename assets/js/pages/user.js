import { esc, num, ratingOf, levelOf, avatarHtml, isLoggedIn, state, toast, timeAgo } from '../core.js';
import { cloud } from '../core.js';
import { getProfileByOwner, myUid, updateProfile } from '../data.js';
import { openLogin, openModal, loginGate, bindLoginGate } from '../layout.js';
import { statusMeta } from '../judge.js';

function dayKey(d) {
  const t = new Date(d);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}

function heatmapHtml(doneSet) {
  const cells = [];
  const today = new Date();
  const start = new Date(today);
  start.setDate(today.getDate() - 83);
  // 对齐到周日，保证每列是一周
  start.setDate(start.getDate() - start.getDay());
  const cursor = new Date(start);
  while (cursor <= today) {
    const key = dayKey(cursor);
    cells.push(`<div class="heat-cell ${doneSet.has(key) ? 'l3' : ''}" title="${key}${doneSet.has(key) ? ' 已打卡' : ''}"></div>`);
    cursor.setDate(cursor.getDate() + 1);
  }
  return `<div class="heatmap">${cells.join('')}</div>`;
}

export async function render(root, params) {
  const owner = params.get('owner') || 'me';
  const self = owner === 'me';
  if (self && !isLoggedIn()) {
    root.innerHTML = `<div class="container" style="max-width:560px;margin-top:40px">${loginGate('登录后查看个人主页', '打卡记录、通过题目与提交历史都会保存在你的账号下。')}</div>`;
    bindLoginGate(root);
    return;
  }
  const uid = self ? myUid() : owner;

  root.innerHTML = `<div class="container" style="padding:60px 0;text-align:center"><span class="spinner"></span></div>`;

  const profile = await getProfileByOwner(uid).catch(() => null);
  if (!profile) {
    root.innerHTML = `<div class="container"><div class="notfound"><b>404</b><p style="color:var(--muted)">没有找到这位用户的资料</p><a class="btn btn--primary" href="#/rank">看看排行榜</a></div></div>`;
    return;
  }

  const [checkinsRes, subsRes] = await Promise.all([
    cloud.database.from('checkins').select('day').eq('owner_id', uid).order('day', { ascending: false }).limit(200),
    cloud.database.from('submissions').select('*').eq('owner_id', uid).order('id', { ascending: false }).limit(12),
  ]);
  const checkins = checkinsRes.error ? [] : checkinsRes.data || [];
  const subs = subsRes.error ? [] : subsRes.data || [];
  const doneSet = new Set(checkins.map((c) => String(c.day).slice(0, 10)));
  const lv = levelOf(profile.exp);
  const name = profile.username || (self ? state.session?.user?.name : '') || '匿名同学';

  root.innerHTML = `
    <div class="container">
      <div class="card profile-head" style="margin-top:26px">
        ${avatarHtml(name, 'avatar--lg')}
        <div style="flex:1;min-width:0">
          <h1>${esc(name)} <span class="pill pill--blue">Lv.${lv.level} ${esc(lv.title)}</span></h1>
          <p class="profile-head__bio">${esc(profile.bio || '这个人很懒，还没有写简介。')}</p>
          <div class="profile-stats">
            <div><b>${ratingOf(profile)}</b><span>评分</span></div>
            <div><b>${num(profile.solved)}</b><span>通过题目</span></div>
            <div><b>${num(profile.submit_count)}</b><span>累计提交</span></div>
            <div><b>${num(profile.exp)}</b><span>经验值</span></div>
            <div><b>${num(profile.streak)} 天</b><span>连续打卡</span></div>
          </div>
        </div>
        ${self ? `<button class="btn" id="edit-profile">编辑资料</button>` : ''}
      </div>

      <div class="home-grid" style="grid-template-columns:1.5fr 1fr">
        <div>
          <section class="section" style="margin-top:22px">
            <div class="section__head"><h2 class="section__title">最近提交</h2>
              <a class="section__more" href="#/submissions${self ? '?mine=1' : ''}">全部记录 →</a></div>
            <div class="card">
              ${subs.length ? `<div class="table-wrap"><table class="tbl">
                <thead><tr><th>题目</th><th style="width:120px">状态</th><th style="width:80px">得分</th><th style="width:110px">时间</th></tr></thead>
                <tbody>${subs.map((s) => {
                  const m = statusMeta(s.status);
                  return `<tr>
                    <td><a class="tbl__title" href="#/problem/${s.problem_id}">P${s.problem_id}</a></td>
                    <td><span class="pill ${s.status === 'AC' ? 'pill--green' : s.status === 'WA' ? 'pill--red' : 'pill--amber'}">${m.short}</span></td>
                    <td class="num">${num(s.score)}</td>
                    <td style="color:var(--muted);font-size:12px">${timeAgo(s.created_at)}</td>
                  </tr>`;
                }).join('')}</tbody>
              </table></div>` : `<div class="empty"><strong>还没有提交记录</strong>${self ? '去题库挑一道题开始吧' : ''}</div>`}
            </div>
          </section>
        </div>

        <aside>
          <section class="section" style="margin-top:22px">
            <div class="section__head"><h2 class="section__title">打卡热力图</h2></div>
            <div class="card card--pad">
              ${heatmapHtml(doneSet)}
              <div class="heat-legend">少 <span class="heat-cell"></span><span class="heat-cell l3"></span> 多 · 共 ${checkins.length} 天</div>
            </div>
          </section>

          <section class="section">
            <div class="section__head"><h2 class="section__title">等级进度</h2></div>
            <div class="card card--pad">
              <div style="display:flex;justify-content:space-between;font-size:12.5px;color:var(--muted);margin-bottom:7px">
                <span>Lv.${lv.level} ${esc(lv.title)}</span><span>${lv.next ? `${lv.exp} / ${lv.next}` : '已满级'}</span>
              </div>
              <div style="height:8px;border-radius:99px;background:#eef1f8;overflow:hidden">
                <div style="height:100%;width:${Math.round(lv.progress * 100)}%;background:linear-gradient(90deg,#2f6fed,#7c5cff)"></div>
              </div>
              <p style="font-size:11.5px;color:var(--muted);margin:12px 0 0;line-height:1.7">
                通过题目 +${'20 + 难度 × 8'} 经验，每日打卡经验随连续天数递增。
              </p>
            </div>
          </section>
        </aside>
      </div>
    </div>`;

  root.querySelector('#edit-profile')?.addEventListener('click', () => {
    openModal({
      title: '编辑个人资料',
      body: `
        <div class="field"><label>昵称</label><input class="input" id="pf-name" maxlength="20" value="${esc(profile.username || '')}" /></div>
        <div class="field" style="margin-top:12px"><label>简介</label>
          <textarea class="textarea" id="pf-bio" maxlength="120" placeholder="一句话介绍自己">${esc(profile.bio || '')}</textarea></div>
        <div style="display:flex;justify-content:flex-end;margin-top:16px">
          <button class="btn btn--primary" id="pf-save">保存</button>
        </div>`,
      onMount(modal, close) {
        modal.querySelector('#pf-save').onclick = async (e) => {
          const btn = e.currentTarget;
          const username = modal.querySelector('#pf-name').value.trim();
          const bio = modal.querySelector('#pf-bio').value.trim();
          if (!username) return toast('昵称不能为空', 'err');
          btn.disabled = true;
          btn.textContent = '保存中…';
          try {
            await updateProfile({ username, bio });
            toast('资料已更新', 'ok');
            close();
            render(root, params);
          } catch (err) {
            btn.disabled = false;
            btn.textContent = '保存';
            toast(err.message || '保存失败', 'err');
          }
        };
      },
    });
  });
}
