'use strict';

// 포트를 열지 않고 두 스트림을 연결한다. 실제 Node HTTP 파서와 응답 직렬화를 거친다.
const http = require('node:http');
const { Duplex } = require('node:stream');

function request(server, url, { method = 'GET', headers = {}, body, address = '127.0.0.1' } = {}) {
  const wire = other => new Duplex({
    read() {},
    write(chunk, enc, done) { other().push(chunk); done(); },
    final(done) { other().push(null); done(); }
  });
  const client = wire(() => peer);
  const peer = wire(() => client);
  peer.remoteAddress = address;
  server.emit('connection', peer);
  return new Promise((resolve, reject) => {
    const req = http.request(url.replace(/^https:/, 'http:'), { method, headers: { host: new URL(url).host, ...headers }, createConnection: () => client }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString();
        resolve({ status: res.statusCode, headers: res.headers, text,
          data: res.headers['content-type'].includes('application/json') ? JSON.parse(text) : null });
      });
    });
    req.on('error', reject);
    req.end(body);
  });
}
module.exports = { request };
