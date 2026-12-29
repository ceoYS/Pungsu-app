'use strict';

// 사업자 표기. 값은 환경변수로만 받는다. 저장소에는 실제 값을 적지 않는다.
// 하나도 없으면 약관은 초안 문구로 보인다. 일부만 있거나 형식이 틀리면 시작하지 않는다.
const FIELDS = {
  BIZ_NAME: '상호',
  BIZ_OWNER: '대표자',
  BIZ_REG_NO: '사업자등록번호',
  BIZ_MAIL_ORDER: '통신판매업 신고',
  BIZ_ADDRESS: '주소',
  BIZ_PHONE: '전화번호',
  BIZ_EMAIL: '이메일',
  BIZ_PRIVACY_OFFICER: '개인정보 보호책임자',
  BIZ_HOSTING: '호스팅 사업자와 서버 위치',
  BIZ_EFFECTIVE_DATE: '시행일'
};

/** 사업자등록번호의 마지막 자리는 앞 아홉 자리로 계산한 검증 숫자다. */
function validRegNo(value) {
  if (!/^\d{3}-\d{2}-\d{5}$/.test(value)) return false;
  const n = [...value.replaceAll('-', '')].map(Number);
  const sum = [1, 3, 7, 1, 3, 7, 1, 3, 5].reduce((s, w, i) => s + w * n[i], Math.floor(n[8] * 5 / 10));
  return (10 - sum % 10) % 10 === n[9];
}
function validDate(value) {
  const date = new Date(value + 'T00:00:00Z');
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function seller(env) {
  const data = Object.fromEntries(Object.keys(FIELDS).map(key => [key, (env[key] || '').trim()]));
  const missing = Object.keys(FIELDS).filter(key => !data[key]);
  if (missing.length === Object.keys(FIELDS).length) return null;
  if (missing.length) throw Error('사업자 정보가 일부만 있어요. 빠진 값: ' + missing.map(key => `${key}(${FIELDS[key]})`).join(', '));
  if (!validRegNo(data.BIZ_REG_NO)) throw Error('BIZ_REG_NO를 확인하세요. 000-00-00000 형식이고 검증 숫자가 맞아야 해요.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.BIZ_EMAIL)) throw Error('BIZ_EMAIL을 확인하세요.');
  if (!/^[\d-]{8,14}$/.test(data.BIZ_PHONE)) throw Error('BIZ_PHONE은 숫자와 하이픈만 써요.');
  if (!validDate(data.BIZ_EFFECTIVE_DATE)) throw Error('BIZ_EFFECTIVE_DATE는 2027-01-31 형식이에요.');
  return data;
}

const escape = value => value.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

/** 화면의 {{이름}}을 채우고 <!--seller-->와 <!--draft--> 가운데 맞는 쪽만 남긴다. */
function render(html, { mode, data, live, origin = '' }) {
  const values = { mode, robots: live ? 'index,follow' : 'noindex', origin };
  if (data) {
    for (const key of Object.keys(FIELDS)) values[key] = escape(data[key]);
    values.seller = Object.keys(FIELDS).filter(key => !['BIZ_PRIVACY_OFFICER', 'BIZ_EFFECTIVE_DATE'].includes(key))
      .map(key => `${FIELDS[key]} ${values[key]}`).join(' · ');
  }
  return html
    .replace(/<!--(seller|draft)-->([\s\S]*?)<!--\/\1-->/g, (all, kind, body) => (kind === 'seller') === Boolean(data) ? body : '')
    .replace(/\{\{(\w+)\}\}/g, (all, key) => Object.hasOwn(values, key) ? values[key] : all);
}

module.exports = { FIELDS, seller, render };
