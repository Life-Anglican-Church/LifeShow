const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, 'network.cjs'), 'utf8');

function fixture() {
  const sent = [], out = [], timers = new Map();
  let socket, next = 0;
  class Socket {
    constructor(url) { this.url = url; this.handlers = {}; socket = this; }
    on(k, f) { this.handlers[k] = f; }
    send(s) { sent.push(JSON.parse(s)); }
    terminate() { this.terminated = true; }
    emit(k, v) { this.handlers[k]?.(v); }
  }
  const module = { exports: {} };
  vm.runInNewContext(source, {
    module, URL, require: name => name === 'ws' ? Socket : require(name),
    setTimeout: f => { timers.set(++next, f); return next; },
    clearTimeout: id => timers.delete(id)
  });
  const stop = module.exports.stagePreview('http://localhost:56298', 56298, 'test',
    'LifeSHOW Main Preview', (...args) => out.push(args));
  const message = data => socket.emit('message', JSON.stringify(data));
  socket.emit('open');
  return { sent, out, timers, socket, message, stop,
    auth: () => message({ acn: 'ath', ath: 1 }),
    layout: () => message({ acn: 'asl', ary: [{ nme: 'LifeSHOW Main Preview', uid: 'abc-123' }] }),
    clean() { stop(); assert.equal(timers.size, 0); assert.equal(socket.terminated, true); }
  };
}
test('handshake selects layout and delivers frame', () => {
  const f = fixture(); f.auth(); f.layout();
  f.message({ RVLiveStream_action: 'RVLiveStream_frameData', RVLiveStream_frameData: '/9j/AAAA' });
  assert.equal(f.socket.url.pathname, '/stagedisplay');
  assert.deepEqual(f.sent.map(x => x.acn), ['ath', 'asl', 'fv']);
  assert.equal(f.sent[2].uid, 'abc-123');
  assert.deepEqual(f.out.at(-1), ['frame', 'data:image/jpeg;base64,/9j/AAAA']);
  f.clean();
});
test('rejected password', () => {
  const f = fixture(); f.message({ acn: 'ath', ath: 0 });
  assert.match(f.out.at(-1)[1], /password/); f.clean();
});
test('missing layout', () => {
  const f = fixture(); f.auth(); f.message({ acn: 'asl', ary: [] });
  assert.match(f.out.at(-1)[1], /missing or ambiguous/); f.clean();
});
test('authentication timeout', () => {
  const f = fixture(); [...f.timers.values()][0]();
  assert.match(f.out.at(-1)[1], /timed out during auth/); f.clean();
});
test('unsupported frame reports diagnostic', () => {
  const f = fixture(); f.auth(); f.layout();
  f.message({ RVLiveStream_action: 'RVLiveStream_frameData', RVLiveStream_frameData: 'bad' });
  assert.match(f.out.at(-1)[1], /unsupported image frame/); f.clean();
});
