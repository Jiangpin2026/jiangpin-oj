/* 本地演示种子数据：仅在本地预览 / 云端不可达时使用 */
import { buildSolutions } from './solutions-seed.js';

const DAY = 86400000;

function dayKey(offsetDays = 0) {
  const d = new Date(Date.now() - offsetDays * DAY);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function seedData() {
  const now = Date.now();
  const at = (minutesAgo) => new Date(now - minutesAgo * 60000).toISOString();

  /* ---------------- 题目 ---------------- */
  const problems = [
    {
      id: 1, title: 'A+B Problem', difficulty: 1, tags: ['模拟', '数学'],
      statement: '输入两个整数 a 和 b，输出它们的和。\n\n这是所有 OJ 的起点——先把输入输出流程跑通，再去追求更漂亮的解法。\n\n> 小提示：本题用来熟悉 cin 与 cout 的用法。',
      input_format: '一行两个整数 a 和 b，用空格分隔。',
      output_format: '输出一个整数，表示 a 与 b 的和。',
      hint: '−10^9 ≤ a, b ≤ 10^9，答案在 64 位整数范围内。',
      tests: [
        { input: '1 2', output: '3', sample: true },
        { input: '-5 8', output: '3' },
        { input: '1000000000 1000000000', output: '2000000000' },
        { input: '0 0', output: '0' },
      ],
    },
    {
      id: 2, title: '数字反转', difficulty: 2, tags: ['字符串', '模拟'],
      statement: '给定一个整数 n，把它的十进制数字顺序反转后输出，并去掉反转后多余的前导零。\n\n如果 n 是负数，先输出负号，再把绝对值部分反转。\n\n例如：-450 的绝对值是 450，反转后是 054，去掉前导零得到 54，最终输出 -54。',
      input_format: '一行一个整数 n。',
      output_format: '输出一行，表示反转后的整数。',
      hint: '−10^9 ≤ n ≤ 10^9。注意 1000 反转后是 1，而不是 0001。',
      tests: [
        { input: '123', output: '321', sample: true },
        { input: '1000', output: '1' },
        { input: '-450', output: '-54' },
        { input: '7', output: '7' },
      ],
    },
    {
      id: 3, title: '数列求和', difficulty: 2, tags: ['前缀和', '模拟'],
      statement: '给定 n 个整数，求它们的总和。\n\n数据规模不大，循环累加即可。注意总和可能超过 32 位整数范围，C++ 的 long long 足够容纳本题的答案，可以直接累加。',
      input_format: '第一行一个整数 n（1 ≤ n ≤ 10^5）。\n第二行 n 个整数，用空格分隔。',
      output_format: '输出一个整数，表示所有数之和。',
      hint: '单个数的绝对值不超过 10^9，但总和可能很大。',
      tests: [
        { input: '5\n1 2 3 4 5', output: '15', sample: true },
        { input: '1\n-7', output: '-7' },
        { input: '3\n1000000000 1000000000 1000000000', output: '3000000000' },
      ],
    },
    {
      id: 4, title: '判断素数', difficulty: 2, tags: ['数学', '数论'],
      statement: '给定一个正整数 n，判断它是否为素数。\n\n素数是指大于 1 且只能被 1 和它本身整除的整数。\n\n试除到 sqrt(n) 即可，注意特判 n ≤ 1 的情况。',
      input_format: '一行一个整数 n。',
      output_format: '如果 n 是素数输出 YES，否则输出 NO。',
      hint: '1 ≤ n ≤ 10^9。',
      tests: [
        { input: '7', output: 'YES', sample: true },
        { input: '1', output: 'NO' },
        { input: '97', output: 'YES' },
        { input: '1000000007', output: 'YES' },
        { input: '561', output: 'NO' },
      ],
    },
    {
      id: 5, title: '斐波那契数列', difficulty: 3, tags: ['递推', '动态规划'],
      statement: '斐波那契数列满足：F(1)=F(2)=1，当 n ≥ 3 时 F(n)=F(n−1)+F(n−2)。\n\n请求出 F(n) 对 1000000007 取模的结果。\n\n递推即可，每一步相加后立即取模，避免数值过大。',
      input_format: '一行一个整数 n。',
      output_format: '输出一个整数，表示 F(n) mod 1000000007。',
      hint: '1 ≤ n ≤ 10^6。',
      tests: [
        { input: '1', output: '1', sample: true },
        { input: '2', output: '1' },
        { input: '10', output: '55' },
        { input: '45', output: '1134903170' },
        { input: '100', output: '687995182' },
      ],
    },
    {
      id: 6, title: '最大子段和', difficulty: 4, tags: ['动态规划', '贪心'],
      statement: '给出一个长度为 n 的序列 a，请选出一段连续且非空的子段，使得这段的和最大，输出这个最大和。\n\n注意序列里可能有负数，答案也可能是负数。',
      input_format: '第一行一个整数 n（1 ≤ n ≤ 10^5）。\n第二行 n 个整数 a_i，用空格分隔。',
      output_format: '输出一个整数，表示最大子段和。',
      hint: '−10^4 ≤ a_i ≤ 10^4。若所有数均为负数，答案是其中最大的那个（不能不选）。',
      tests: [
        { input: '9\n-2 1 -3 4 -1 2 1 -5 4', output: '6', sample: true },
        { input: '3\n-1 -2 -3', output: '-1' },
        { input: '1\n5', output: '5' },
      ],
    },
    {
      id: 7, title: '括号匹配', difficulty: 3, tags: ['栈', '字符串'],
      statement: '给定一个只包含 ()[]{} 六种字符的字符串 s，判断其中的括号是否合法匹配。\n\n合法匹配指：每个左括号都有类型相同的右括号与之配对，且嵌套顺序正确。例如 ([{}]) 合法，(]) 不合法。\n\n合法输出 YES，否则输出 NO。',
      input_format: '一行一个字符串 s，不含空格。',
      output_format: '合法输出 YES，否则输出 NO。',
      hint: '1 ≤ |s| ≤ 10^5。',
      tests: [
        { input: '()[]{}', output: 'YES', sample: true },
        { input: '(]', output: 'NO' },
        { input: '([{}])', output: 'YES' },
        { input: '(((', output: 'NO' },
      ],
    },
    {
      id: 8, title: '二分查找', difficulty: 3, tags: ['二分'],
      statement: '给定一个长度为 n 的升序整数序列和 q 次询问。每次询问给出一个整数 x，请输出 x 在序列中第一次出现的下标（下标从 1 开始）；如果不存在，输出 -1。\n\n直接扫描会超时，试试二分。',
      input_format: '第一行两个整数 n 和 q。\n第二行 n 个升序整数。\n第三行 q 个整数，表示每次询问的 x。',
      output_format: '输出一行 q 个整数，用空格分隔。',
      hint: '1 ≤ n, q ≤ 10^5。',
      tests: [
        { input: '5 3\n1 3 5 7 9\n3 8 9', output: '2 -1 5', sample: true },
        { input: '1 1\n7\n7', output: '1' },
        { input: '4 2\n1 2 3 4\n5 1', output: '-1 1' },
      ],
    },
    {
      id: 9, title: '数字字符统计', difficulty: 1, tags: ['字符串', '枚举'],
      statement: '输入一行字符串（可能包含空格），统计其中数字字符 0 到 9 的个数。',
      input_format: '一行字符串 s。',
      output_format: '输出一个整数，表示数字字符的个数。',
      hint: '字符串长度不超过 10^5。',
      tests: [
        { input: 'a1b2c3', output: '3', sample: true },
        { input: 'abc', output: '0' },
        { input: '2026', output: '4' },
      ],
    },
    {
      id: 10, title: '区间求和', difficulty: 3, tags: ['前缀和'],
      statement: '给定 n 个整数和 q 次询问，每次询问一个区间 [l, r]，求该区间内所有元素之和。\n\n询问次数较多，建议使用前缀和把每次询问降到 O(1)。',
      input_format: '第一行两个整数 n 和 q。\n第二行 n 个整数。\n接下来 q 行，每行两个整数 l 和 r（1 ≤ l ≤ r ≤ n）。',
      output_format: '对每次询问输出一行一个整数。',
      hint: '1 ≤ n, q ≤ 10^5。',
      tests: [
        { input: '5 2\n1 2 3 4 5\n1 3\n2 5', output: '6\n14', sample: true },
        { input: '3 1\n10 20 30\n1 3', output: '60' },
        { input: '2 2\n-5 5\n1 1\n2 2', output: '-5\n5' },
      ],
    },
  ].map((p) => ({
    ...p,
    time_limit: 1000,
    memory_limit: 128,
    status: 'public',
    owner_id: null,
    owner_name: 'Jiangpin 官方',
    created_at: at(60 * 24 * 7),
  }));

  /* ---------------- 比赛 ---------------- */
  const contests = [
    {
      id: 1, title: 'Jiangpin 月赛 #1',
      description: '本场比赛为 ICPC 赛制，共 6 题，预计时长 5 天。\n排名按通过题数降序，同题数按罚时升序。比赛期间在题面页的提交会自动计入赛绩。',
      rule: 'icpc',
      start_at: new Date(now - 2 * 3600000).toISOString(),
      end_at: new Date(now + 5 * DAY).toISOString(),
      problems: [
        { problem_id: 1, label: 'A' }, { problem_id: 2, label: 'B' },
        { problem_id: 3, label: 'C' }, { problem_id: 5, label: 'D' },
        { problem_id: 8, label: 'E' }, { problem_id: 10, label: 'F' },
      ],
      status: 'public', owner_id: null, owner_name: 'Jiangpin 官方', created_at: at(60 * 40),
    },
    {
      id: 2, title: '新手村欢迎赛',
      description: '面向刚注册的新人，四道纯热身题，不排名也不影响评分，只为了让你熟悉Jiangpin的提交流程。',
      rule: 'icpc',
      start_at: new Date(now - 7 * DAY).toISOString(),
      end_at: new Date(now - 6 * DAY).toISOString(),
      problems: [
        { problem_id: 1, label: 'A' }, { problem_id: 2, label: 'B' },
        { problem_id: 9, label: 'C' }, { problem_id: 4, label: 'D' },
      ],
      status: 'public', owner_id: null, owner_name: 'Jiangpin 官方', created_at: at(60 * 24 * 9),
    },
    {
      id: 3, title: 'Jiangpin 周赛 #2',
      description: '周赛测试场，四道题涵盖前缀和、动态规划、栈与二分，适合用来检验一周的练习成果。',
      rule: 'icpc',
      start_at: new Date(now + 2 * DAY).toISOString(),
      end_at: new Date(now + 2 * DAY + 3 * 3600000).toISOString(),
      problems: [
        { problem_id: 3, label: 'A' }, { problem_id: 7, label: 'B' },
        { problem_id: 6, label: 'C' }, { problem_id: 10, label: 'D' },
      ],
      status: 'public', owner_id: null, owner_name: 'Jiangpin 官方', created_at: at(60 * 20),
    },
  ];

  /* ---------------- 用户 ---------------- */
  const profileSeeds = [
    { owner_id: 'seed_chenxggu', username: '陈小谷', bio: '每天一道水题，保持手感。', exp: 2480, solved: 87, submit_count: 214, streak: 23, role: 'user', offset: 420 },
    { owner_id: 'seed_linqiubai', username: '林秋白', bio: '动态规划爱好者，正在攻克图论。', exp: 1720, solved: 61, submit_count: 158, streak: 11, role: 'user', offset: 300 },
    { owner_id: 'seed_zhaoyiming', username: '赵一鸣', bio: '大二集训队，目标省一。', exp: 980, solved: 38, submit_count: 96, streak: 6, role: 'user', offset: 174 },
    { owner_id: 'seed_suwan', username: '苏晩', bio: '前端写累了就来刷两道。', exp: 560, solved: 19, submit_count: 55, streak: 14, role: 'user', offset: 96 },
    { owner_id: 'seed_hezhiyuan', username: '何知远', bio: '刚学会二分，请多指教。', exp: 240, solved: 7, submit_count: 21, streak: 4, role: 'user', offset: 48 },
    { owner_id: 'seed_admin', username: '谷主', bio: '站点管理员，负责题目审核与赛事安排。', exp: 5200, solved: 142, submit_count: 331, streak: 61, role: 'admin', offset: 720 },
  ];

  const profiles = profileSeeds.map((p, i) => ({
    id: i + 1,
    owner_id: p.owner_id,
    username: p.username,
    bio: p.bio,
    exp: p.exp,
    solved: p.solved,
    submit_count: p.submit_count,
    streak: p.streak,
    role: p.role,
    last_checkin: dayKey(0),
    created_at: at(p.offset * 24 * 60),
  }));

  /* 本地体验账号（默认即为管理员，方便直接试后台） */
  profiles.push({
    id: profiles.length + 1,
    owner_id: 'local-user',
    username: '本地体验',
    bio: '这是本地预览账号，数据只保存在这台设备的浏览器里。',
    exp: 860, solved: 12, submit_count: 34, streak: 2,
    role: 'admin',
    last_checkin: dayKey(1),
    created_at: at(60 * 24 * 5),
  });

  /* ---------------- 题解 ---------------- */
  const solutions = buildSolutions(at);

  /* ---------------- 提交记录 ---------------- */
  const submissionPlans = [
    { uid: 'seed_chenxggu', name: '陈小谷', ac: [1, 2, 3, 4, 5, 6, 8], wa: [7, 7, 10] },
    { uid: 'seed_linqiubai', name: '林秋白', ac: [1, 2, 4, 6, 10], wa: [5] },
    { uid: 'seed_zhaoyiming', name: '赵一鸣', ac: [1, 2, 9], wa: [3] },
    { uid: 'seed_suwan', name: '苏晩', ac: [1, 9], wa: [] },
    { uid: 'seed_hezhiyuan', name: '何知远', ac: [1], wa: [2, 2] },
    { uid: 'seed_admin', name: '谷主', ac: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], wa: [] },
  ];

  const sampleCode = {
    1: '#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    long long a, b;\n    cin >> a >> b;\n    cout << a + b << "\\n";\n    return 0;\n}',
    2: '#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    string s;\n    cin >> s;\n    bool neg = s[0] == \'-\';\n    if (neg) s = s.substr(1);\n    reverse(s.begin(), s.end());\n    int i = 0;\n    while (i + 1 < (int)s.size() && s[i] == \'0\') i++;\n    cout << (neg ? "-" : "") << s.substr(i) << "\\n";\n    return 0;\n}',
    default: '#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n\n    int n;\n    cin >> n;\n    cout << n << "\\n";\n    return 0;\n}',
  };

  const submissions = [];
  let sid = 1;
  let minutes = 30;
  for (const plan of submissionPlans) {
    for (const pid of plan.wa) {
      submissions.push({
        id: sid++, owner_id: plan.uid, owner_name: plan.name,
        problem_id: pid, contest_id: null, language: 'cpp',
        code: sampleCode[pid] || sampleCode.default,
        status: 'WA', score: 0, passed: 0, total: 4, time_ms: 3,
        message: '第一个测试点未通过', created_at: at(minutes),
      });
      minutes += 47;
    }
    for (const pid of plan.ac) {
      submissions.push({
        id: sid++, owner_id: plan.uid, owner_name: plan.name,
        problem_id: pid, contest_id: pid <= 3 ? 1 : null, language: 'cpp',
        code: sampleCode[pid] || sampleCode.default,
        status: 'AC', score: 100, passed: 4, total: 4, time_ms: 2,
        message: null, created_at: at(minutes),
      });
      minutes += 31;
    }
  }

  /* ---------------- 打卡 ---------------- */
  const checkins = [];
  let cid = 1;
  for (const p of profileSeeds) {
    const span = Math.min(p.streak, 30);
    for (let d = 0; d < span; d++) {
      checkins.push({
        id: cid++, owner_id: p.owner_id, owner_name: p.username,
        day: dayKey(d), streak: span - d, exp: 10 + Math.min(span - d - 1, 10) * 2,
        created_at: new Date(now - d * DAY).toISOString(),
      });
    }
  }

  /* 本地体验账号：昨天、前天已打卡，今天留给用户手动打卡 */
  for (let d = 2; d >= 1; d--) {
    const streakAtThatDay = 3 - d;
    checkins.push({
      id: cid++,
      owner_id: 'local-user',
      owner_name: '本地体验',
      day: dayKey(d),
      streak: streakAtThatDay,
      exp: 10 + Math.min(streakAtThatDay - 1, 10) * 2,
      created_at: new Date(now - d * DAY).toISOString(),
    });
  }

  /* ---------------- 报名 ---------------- */
  const contestRegs = [
    { id: 1, contest_id: 1, owner_id: 'seed_chenxggu', owner_name: '陈小谷', created_at: at(3600) },
    { id: 2, contest_id: 1, owner_id: 'seed_linqiubai', owner_name: '林秋白', created_at: at(3200) },
    { id: 3, contest_id: 1, owner_id: 'seed_admin', owner_name: '谷主', created_at: at(3000) },
    { id: 4, contest_id: 3, owner_id: 'seed_suwan', owner_name: '苏晩', created_at: at(600) },
  ];

  /* ---------------- 题单 ---------------- */
  const problemSets = [
    {
      id: 1, title: '新手入门：先把手感找回来', level: 1,
      description: '四道最基础的题目，覆盖输入输出、字符串、枚举与判断。做完这组，你就能顺畅地使用本站的评测。',
      problem_ids: [1, 9, 2, 4],
      owner_id: null, owner_name: 'Jiangpin 官方', created_at: at(60 * 24 * 12),
    },
    {
      id: 2, title: '前缀和与二分：把 O(n²) 降下来', level: 3,
      description: '区间查询与有序查找的两个基本套路。三道题都要求你把单次询问做到 O(1) 或 O(log n)。',
      problem_ids: [10, 8, 3],
      owner_id: null, owner_name: 'Jiangpin 官方', created_at: at(60 * 24 * 9),
    },
    {
      id: 3, title: '动态规划：从递推到状态设计', level: 4,
      description: '先写递推，再想状态。斐波那契是热身，最大子段和是经典的一维 DP 入门。',
      problem_ids: [5, 6],
      owner_id: null, owner_name: 'Jiangpin 官方', created_at: at(60 * 24 * 6),
    },
    {
      id: 4, title: '字符串与栈：括号与反转', level: 3,
      description: '字符串处理的两类常见考法：模拟反转与括号匹配。都会用到栈或双指针。',
      problem_ids: [2, 7, 9],
      owner_id: null, owner_name: 'Jiangpin 官方', created_at: at(60 * 24 * 3),
    },
  ];

  /* ---------------- 收藏 / 待做 ---------------- */
  const favorites = [
    { id: 1, owner_id: 'seed_chenxggu', problem_id: 6, kind: 'todo', created_at: at(300) },
    { id: 2, owner_id: 'seed_chenxggu', problem_id: 8, kind: 'star', created_at: at(260) },
    { id: 3, owner_id: 'seed_linqiubai', problem_id: 10, kind: 'todo', created_at: at(200) },
    { id: 4, owner_id: 'seed_suwan', problem_id: 7, kind: 'todo', created_at: at(150) },
  ];

  /* ---------------- 题目讨论 ---------------- */
  const comments = [
    { id: 1, problem_id: 1, owner_id: 'seed_hezhiyuan', owner_name: '何知远', content: '第一次用 C++ 提交，`cin >> a >> b` 记得加 `#include <bits/stdc++.h>`，不然编译不过。', created_at: at(500) },
    { id: 2, problem_id: 1, owner_id: 'seed_chenxggu', owner_name: '陈小谷', content: '这题数据范围到 1e9，用 int 也没问题，但养成习惯用 long long 更稳。', created_at: at(420) },
    { id: 3, problem_id: 2, owner_id: 'seed_suwan', owner_name: '苏晩', content: '负数的处理容易漏：先取绝对值反转，最后再把负号补回去。', created_at: at(380) },
    { id: 4, problem_id: 6, owner_id: 'seed_linqiubai', owner_name: '林秋白', content: '全负数的情况真的坑，ans 初始化成 0 就会错。', created_at: at(300) },
    { id: 5, problem_id: 10, owner_id: 'seed_zhaoyiming', owner_name: '赵一鸣', content: '前缀和数组多开一位，就不用特判 l == 1 了，代码短很多。', created_at: at(220) },
  ];

  /* ---------------- 私信（演示对话） ---------------- */
  const messages = [
    {
      id: 1, from_id: 'seed_admin', from_name: '谷主', to_id: 'local-user', to_name: '本地体验',
      content: '欢迎来到 Jiangpin练习站！想熟悉流程的话，可以先从题单里的「新手村」开始，提交后几十毫秒就能看到评测结果。遇到问题随时私信我。',
      is_read: false, created_at: at(320),
    },
    {
      id: 2, from_id: 'seed_chenxggu', from_name: '陈小谷', to_id: 'local-user', to_name: '本地体验',
      content: '看到你也做了 P1 A+B，我第一遍把 long long 写成 int，结果大数据点直接挂掉 😂',
      is_read: false, created_at: at(180),
    },
    {
      id: 3, from_id: 'local-user', from_name: '本地体验', to_id: 'seed_chenxggu', to_name: '陈小谷',
      content: '哈哈，这题范围到 1e9，用 int 其实也够。不过养成习惯用 long long 更稳。',
      is_read: true, created_at: at(172),
    },
    {
      id: 4, from_id: 'seed_chenxggu', from_name: '陈小谷', to_id: 'local-user', to_name: '本地体验',
      content: '有道理。你打算参加周六的周赛吗？我准备把四道题都过一遍。',
      is_read: false, created_at: at(120),
    },
    {
      id: 5, from_id: 'seed_suwan', from_name: '苏晩', to_id: 'local-user', to_name: '本地体验',
      content: '周赛要不要一起？赛后可以互相看看思路，我把 P6 的单调栈写法整理了一份。',
      is_read: true, created_at: at(70),
    },
    {
      id: 6, from_id: 'local-user', from_name: '本地体验', to_id: 'seed_suwan', to_name: '苏晩',
      content: '可以啊，开赛前我在私信里喊你。',
      is_read: true, created_at: at(64),
    },
  ];

  return {
    problems,
    contests,
    profiles,
    solutions,
    submissions,
    checkins,
    contest_regs: contestRegs,
    problem_sets: problemSets,
    favorites,
    comments,
    messages,
    settings: [
      {
        id: 1,
        announcement: 'Jiangpin 月赛 #1 正在进行中，欢迎参加。新同学建议先做「新手村欢迎赛」熟悉流程。',
        site_name: 'Jiangpin练习站',
        allow_register: true,
        solution_unlock_score: 60,
        updated_at: at(120),
      },
    ],
  };
}
