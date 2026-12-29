# 풍수 집평가 서버. 패키지 설치가 없고 Node 내장 기능만 쓴다.
# 만들기 전에 node deploy/fonts.js로 글꼴을 받아 둔다. 글꼴이 없으면 이미지 만들기가 멈춘다.
FROM node:24-slim

WORKDIR /srv/fengshui

# 공개할 화면과 서버 코드만 넣는다. 시안, 데모, 테스트, 주문 데이터는 넣지 않는다. (.dockerignore)
COPY --chown=node:node package.json ./
COPY --chown=node:node server ./server
COPY --chown=node:node app ./app
COPY --chown=node:node deploy/fonts.js ./deploy/
RUN node deploy/fonts.js --check \
  && mkdir -p /data && chown node:node /data && chmod 700 /data

ENV NODE_ENV=production HOST=0.0.0.0 PORT=8000 ORDER_DIR=/data
USER node
# VOLUME 명령은 쓰지 않는다. Railway는 VOLUME이 든 Dockerfile을 빌드하지 않는다.
# 주문 기록이 /data에 남으므로, 어디에 올리든 /data에 지워지지 않는 디스크를 직접 연결한다.
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.PORT + '/healthz').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "server/index.js"]
