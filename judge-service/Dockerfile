# Jiangpin 判题服务（独立部署）
# 构建：docker build -t jiangpin-judge .
# 运行：docker run -d -p 8789:8789 --name jiangpin-judge jiangpin-judge
FROM node:22-bookworm-slim

# 评测需要真实编译器（C++17）
RUN apt-get update \
  && apt-get install -y --no-install-recommends g++ \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json ./
COPY core.mjs server.mjs ./

ENV PORT=8789
EXPOSE 8789

# 以非 root 运行：judge 只写临时目录
RUN useradd -m judge && chown -R judge:judge /app
USER judge

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8789)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.mjs"]
