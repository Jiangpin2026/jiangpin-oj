# 判题服务（可单独部署）

站点的在线评测内核。负责把 C++ 代码真实编译、逐个测试点运行并比对输出。

```
judge-service/
  core.mjs      判题内核：native(g++) → judge0 → wandbox 择优
  server.mjs    薄 HTTP 外壳：/api/judge、/api/health、CORS、限流
  Dockerfile    带 g++ 的镜像，一条命令部署
```

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/judge` | 提交评测 |
| GET | `/api/health` | 服务状态（`?deep=1` 会真实编译一次） |

请求体：

```json
{
  "code": "#include <bits/stdc++.h>\nint main(){return 0;}",
  "language": "cpp",
  "timeLimit": 1000,
  "memoryLimit": 256,
  "tests": [{ "input": "1 2\n", "output": "3\n" }]
}
```

返回：

```json
{
  "status": "AC",
  "passed": 1, "total": 1, "score": 100, "time": 3,
  "provider": "native",
  "results": [{ "status": "AC", "time": 3 }]
}
```

`status` 取值：`AC` / `WA` / `TLE` / `MLE` / `RE` / `CE`。

## 运行

```bash
node server.mjs          # 默认 8789
PORT=9000 node server.mjs
```

要求本机有 `g++`（C++17）。没有编译器时会自动转 judge0 / wandbox 公共评测。

## Docker

```bash
cd judge-service
docker build -t jiangpin-judge .
docker run -d -p 8789:8789 --name jiangpin-judge jiangpin-judge
curl http://127.0.0.1:8789/api/health?deep=1
```

## 接到站点上

1. 把服务部署到任意有 Node 的机器，确认 `GET /api/health` 返回 `ok: true`
2. 打开站点「管理后台 → 站点设置 → 判题服务地址」，填 `https://judge.example.com`
3. 保存后全站生效（配置存在云端 `settings.judge_base_url`，只有管理员能改）

前端提交时会请求 `{地址}/api/judge`，所以判题服务必须允许站点域名的跨域请求（默认已放开 `*`）。

## 安全提示

- 判题接口本身不需要登录（游客也能提交），靠**限流 40 次/分钟/IP** 防护；如果要公开运营，建议在反向代理层再加一层限流与超时。
- 编译产物写在临时目录并在评测后清理，运行时限 100–10000ms、内存默认 256MB。
- 纯静态托管（GitHub Pages）没有 Node，前端会自动改用 Judge0 公共评测，代码会发送到 `ce.judge0.com`；有隐私要求时请自建本服务并在后台填地址。
