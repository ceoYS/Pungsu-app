'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ID = /^[a-f0-9]{40}$/;

// 단일 Node 프로세스용. 다른 저장소는 read, write, remove, ids, locked를 구현한다.
// locked는 외부 승인 요청과 상태 갱신이 끝날 때까지 같은 주문의 변경을 직렬화한다.
class FileStore {
  constructor(dir, key) {
    this.dir = dir;
    this.queue = new Map();
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    if (!key) {
      // 이 기기에서만 여는 모드(mock, toss-docs) 전용. 운영 키는 파일 저장소 밖에서 관리한다.
      const file = path.join(dir, '.mock-key');
      if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(32), { flag: 'wx', mode: 0o600 });
      key = fs.readFileSync(file);
    }
    if (key.length !== 32) throw Error('주문 암호화 키 길이를 확인하세요.');
    this.key = key;
  }

  file(id) {
    if (!ID.test(id)) throw Error('주문번호 형식 오류');
    return path.join(this.dir, id + '.enc');
  }

  ids() {
    return fs.readdirSync(this.dir).filter(x => x.endsWith('.enc')).map(x => x.slice(0, -4)).filter(x => ID.test(x));
  }

  remove(id) {
    fs.unlinkSync(this.file(id));
  }

  read(id) {
    const file = this.file(id);
    if (!fs.existsSync(file)) return null;
    const buf = fs.readFileSync(file);
    const decipher = crypto.createDecipheriv('aes-256-gcm', this.key, buf.subarray(0, 12));
    decipher.setAAD(Buffer.from(id));
    decipher.setAuthTag(buf.subarray(12, 28));
    const data = Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]);
    return JSON.parse(data.toString());
  }

  write(order) {
    const file = this.file(order.id);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.key, iv);
    cipher.setAAD(Buffer.from(order.id));
    const data = Buffer.concat([cipher.update(JSON.stringify(order)), cipher.final()]);
    const tmp = file + '.' + crypto.randomUUID() + '.tmp';
    fs.writeFileSync(tmp, Buffer.concat([iv, cipher.getAuthTag(), data]), { mode: 0o600, flag: 'wx', flush: true });
    fs.renameSync(tmp, file);
    const dir = fs.openSync(this.dir, 'r');
    try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); }
  }

  async locked(id, fn) {
    const next = (this.queue.get(id) || Promise.resolve()).catch(() => {}).then(fn);
    this.queue.set(id, next);
    try { return await next; }
    finally { if (this.queue.get(id) === next) this.queue.delete(id); }
  }
}

module.exports = { FileStore };
