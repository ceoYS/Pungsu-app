'use strict';

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function check(condition, message = '입력값을 확인해 주세요.', status = 400) {
  if (!condition) throw new RequestError(status, message);
}

function exact(value, keys) {
  check(value && Object.getPrototypeOf(value) === Object.prototype &&
    Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k)),
  '필요한 항목만 빠짐없이 보내 주세요.');
}

module.exports = { RequestError, check, exact };
