# Jiangpin 练习站

一个类似洛谷的算法练习与竞赛社区：题库、建题、在线评测、比赛、题单、打卡、排行榜与后台管理一体。
前端是零框架的原生 ES Module 单页应用，后端是一个可选的 Node 判题服务（真实编译运行 C++）。

## 功能

- **题库**：难度/标签/关键字筛选，难度分布图，随机跳题，只看待做
- **题目页**：题面、样例、提交记录、题解、讨论、收藏与待做
- **在线评测**：提交 C++ 代码，返回 AC / WA / TLE / RE / CE，逐测试点耗时
- **比赛**：报名、赛程倒计时、赛内题目列表
- **题单**：按主题组织的训练计划，带完成进度
- **打卡**：每日打卡、连续天数、打卡热力图
- **排行榜**：按通过题数与经验值计算评分
- **用户主页**：可导入照片作为头像，等级进度、提交记录、热力图
- **私信**：一对一聊天，会话列表带未读数，支持搜索站内用户发起对话
- **账号密码登录**：注册时可选设置密码，之后用「账号密码」直接登录，不必每次等验证码
- **账号安全**：`#/security` 修改密码（旧密码校验）、忘记密码走邮箱验证码、退出登录
- **后台管理**：概览、题目/比赛/评测记录/题解管理、用户与权限、站点设置
- **权限体系**：游客 / 普通用户 / 管理员三级，管理员可管理全站数据

## 技术栈

- 前端：原生 HTML + CSS + ES Module，无构建步骤，直接静态托管
- 数据层：WorkBuddy Cloud（PostgreSQL + RLS）；本地预览时自动降级为 localStorage
- 判题：Node.js，优先本机 `g++` 编译，其次 judge0、wandbox 兜底

## 本地运行

```bash
node server.mjs
# 打开 http://127.0.0.1:8788/
```

Windows 也可以直接双击 `start.cmd`。

在 `localhost` / `127.0.0.1` 下访问会自动进入**本地演示模式**：数据保存在浏览器 localStorage，
默认以「本地体验」账号登录（管理员），邮箱/手机验证码随便填 4 位以上即可。清空浏览器数据即恢复初始演示数据。

## 判题服务

`server.mjs` 已把静态站点和判题接口挂在同一个进程：

- `POST /api/judge` —— 提交代码（`{ code, language, tests: [{input, output}], timeLimit, memoryLimit }`）
- `GET /api/health` —— 服务状态（`?deep=1` 会实际编译一次做深检）
- 限流 40 次/分钟/IP

需要本机有 `g++`（评测端使用 C++17）。`judge-service/` 是可以单独部署到任意 Node 主机的判题服务副本
（带 `Dockerfile`，`docker build` 一条命令即可），部署后在「管理后台 → 站点设置 → 判题服务」填它的地址即可
（站点级配置，仅管理员可改）。

三种评测后端按可用性择优：

1. **native**：本机 / 子进程调用 `g++`，真实编译运行（默认）
2. **judge0**：远端 Judge0 CE 服务
3. **wandbox**：最后兜底

### 纯静态托管也能评测

GitHub Pages 这类环境没有 Node，`/api/judge` 不可用时前端会自动切到 **Judge0 公共评测机**
（`ce.judge0.com`，C++ GCC 14.1），浏览器直连、无需后端，评测结果会标注「公共评测机」。

代价是**提交的代码会发送到第三方**。题目或数据敏感时，请自建 `judge-service/` 并在后台填地址，
前端会优先走你配置的判题服务。若完全不想用公共评测，把 `assets/js/config.js` 里
`publicJudge.enabled` 改为 `false`。

## 目录结构

```
index.html              单页应用入口
assets/css/style.css    全部样式（玻璃拟态主题）
assets/js/
  app.js                启动与路由
  core.js               云客户端、会话、角色与权限
  config.js             站点与判题服务配置
  data.js               业务数据访问
  localdb.js            本地演示模式的数据层
  judge.js              判题调用与结果渲染
  layout.js             顶栏、登录弹窗、通用交互
  image.js              头像图片裁剪压缩（Canvas）
  markdown.js           题面 Markdown 渲染
  seed.js / solutions-seed.js   演示数据
  pages/                各页面模块（首页/题库/题目/比赛/题单/排行/私信/账号安全/后台…）
judge-service/          独立判题服务（core.mjs 内核 + server.mjs 外壳 + Dockerfile）
server.mjs              静态托管 + 同源判题接口
start.cmd               Windows 一键启动
CHANGELOG.md            版本变更说明
```

## 部署

- **纯静态托管**：只上传 `index.html` 与 `assets/`。在非 `localhost` 的纯静态域名（如 `*.github.io`）下会自动进入
  **本地演示模式**（数据存在访客自己的浏览器里），评测走 Judge0 公共评测机，**可以真实判 C++**。
- **完整自托管**：用支持 Node 的环境跑 `server.mjs`（站点 + 同源判题），或用静态托管 + 单独部署 `judge-service/`。

线上示例：

- **正式站点（云端数据库 + 真实邮箱验证码 + 自建 g++ 判题）**：<https://codevalley.app.workbuddy.host/?sharecode=CWNZH5KYAU>
- 仓库：<https://github.com/Jiangpin2026/jiangpin-oj>
- GitHub Pages（纯静态演示，数据存浏览器，判题走公共评测）：<https://jiangpin2026.github.io/jiangpin-oj/>

两种部署的区别：

| | 正式站点 | GitHub Pages |
|---|---|---|
| 数据 | 云端 PostgreSQL，跨设备同步 | 访客浏览器 localStorage |
| 注册 | 真实邮箱/手机验证码 | 演示模式，任意 4 位数字 |
| 判题 | 自建 g++（native 编译） | Judge0 公共评测机 |
| 多人协作 | 支持 | 各人独立 |

## 登录与密码

- **三种登录方式**：账号密码、邮箱验证码、手机号验证码（外加微信登录）。弹窗默认停在「账号密码」。
- **注册时设密码**：走邮箱/手机号验证码，验证码发出后若是新账号，会多出一个「设置登录密码（可选）」输入框，
  填了就一并创建密码；留空则继续只用验证码登录。
- **改密码**：`#/security`（用户菜单 → 账号安全）。知道旧密码时走 `sudo + PATCH /v1/user/password`；
  忘了旧密码或从没设过密码，走「邮箱验证码」重置（`resetPasswordForEmail` → 校验码 → `new_password`）。
- **密码规则**：8~64 位，必须同时含字母和数字；表单带强度条。
- **安全边界**：密码由云端账号服务保存，站点数据库里没有明文密码；
  `PASSWORD_NOT_SET`、`INVALID_USERNAME_OR_PASSWORD`、限流等错误都会翻成中文提示。

## 私信与头像

- **头像**：个人主页 → 编辑资料 → 导入照片。图片在浏览器里居中裁成正方形、压到 192×192，
  以 JPEG data URL 存进 `profiles.avatar_url`（通常 20~40KB），顶栏、排行榜、评论区自动显示照片。
- **私信**：`#/messages`，会话按最近消息排序，未读数显示在顶栏用户菜单上；打开会话即标记已读，
  页面每 4 秒增量拉取新消息。云端表 `messages` 开了 RLS：
  **只有收发双方能读到这条消息**，管理员也读不到，删除只允许发送者。

## 管理员

站点还没有管理员时，第一个注册的账号会自动成为管理员；也可以在后台 403 页用一次性「管理员启动码」激活。
之后可以在「管理后台 → 用户与权限」给其他人授予或取消管理员。

为防锁死，**最后一位管理员不能取消自己**（会提示并拒绝）。

## 说明

云端配置（接口地址与 publishable key）在 `assets/js/config.js`，属于前端公开信息。
如果要用自己的后端，替换该文件中的 `cloudConfig` 即可。
