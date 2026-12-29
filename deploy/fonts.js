'use strict';

/*
 * Pretendard 웹폰트를 받아 app/fonts에 둔다. 설치할 때 한 번만 실행한다.
 *
 *   node deploy/fonts.js          없는 파일만 내려받는다
 *   node deploy/fonts.js --check  내려받지 않고 있는 파일만 검사한다
 *
 * 버전과 해시를 고정했다. 해시가 다르면 저장하지 않고 멈춘다.
 * 파일은 제작자가 배포한 원본 그대로 써야 한다. (app/fonts/LICENSE.txt, SIL OFL 1.1)
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const BASE = 'https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/static/woff2-subset/';
const FILES = {
  'Pretendard-Light.subset.woff2': '5486efe3cef8e887da8af6c07b48b4a78e18afa63d00894fde383eda44103a0b',
  'Pretendard-Regular.subset.woff2': '01dd73155fdfab7ce9b25224523e85a96927e21aef97f21957d41f1bfa7e3878',
  'Pretendard-SemiBold.subset.woff2': '4247dc5e260b92640c2cbd0e75091154647b71e1d5884116655e2903468c54cc'
};
const DIR = path.join(__dirname, '..', 'app', 'fonts');

function verify(name, data) {
  const actual = crypto.createHash('sha256').update(data).digest('hex');
  if (actual !== FILES[name]) throw Error(`${name}의 해시가 달라요. 저장하지 않았어요. (${actual})`);
}

async function main(checkOnly) {
  if (!fs.existsSync(path.join(DIR, 'LICENSE.txt'))) throw Error('app/fonts/LICENSE.txt가 없어요. 글꼴과 함께 배포해야 해요.');
  for (const name of Object.keys(FILES)) {
    const file = path.join(DIR, name);
    if (fs.existsSync(file)) {
      verify(name, fs.readFileSync(file));
      console.log('확인', name);
      continue;
    }
    if (checkOnly) throw Error(`${name}이 없어요. node deploy/fonts.js로 먼저 받아 주세요.`);
    const res = await fetch(BASE + name, { signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw Error(`${name}을 받지 못했어요. HTTP ${res.status}`);
    const data = Buffer.from(await res.arrayBuffer());
    verify(name, data);
    fs.writeFileSync(file, data, { mode: 0o644 });
    console.log('저장', name, data.length + '바이트');
  }
}

if (require.main === module) {
  main(process.argv.includes('--check')).catch(err => {
    console.error(err.message);
    process.exitCode = 1;
  });
}

module.exports = { FILES, DIR };
