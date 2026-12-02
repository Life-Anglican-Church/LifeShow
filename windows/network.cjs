const http = require('node:http');
const https = require('node:https');
const WebSocket = require('ws');

const controlPath = /^(?:\/version|\/v1\/(?:playlists|playlist\/(?:active|[a-z0-9-]+(?:\/[0-9]+\/trigger)?)|presentation\/(?:active|slide_index|[a-z0-9-]+|active\/[0-9]+\/trigger)|status\/slide|trigger\/(?:next|previous)|macros|macro\/[a-z0-9-]+\/trigger|props|prop\/[a-z0-9-]+\/(?:trigger|clear)|looks|look\/(?:current|[a-z0-9-]+\/trigger)|stage\/(?:layout_map|layouts|screens|screen\/[a-z0-9-]+\/layout\/[a-z0-9-]+)))$/i;
const thumbnailPath = /^\/v1\/(?:presentation\/[a-z0-9-]+|playlist\/[a-z0-9-]+\/[0-9]+)\/thumbnail\/[0-9]+$/i;

function endpoint(address, path, port) {
  const host = new URL(address);
  if (!['http:', 'https:'].includes(host.protocol) || host.username || host.password
      || host.pathname !== '/' || host.search || host.hash) throw new Error('Invalid ProPresenter address.');
  if (port !== undefined) {
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid ProPresenter port.');
    host.port = String(port);
  }
  host.pathname = path;
  return host;
}

function read(address, path, image) {
  const limit = image ? 1024 * 1024 : 8 * 1024 * 1024;
  return new Promise(resolve => {
    if (typeof path !== 'string' || !(image ? thumbnailPath : controlPath).test(path)) {
      resolve([0, 'Unsupported ProPresenter request.']);
      return;
    }
    let url;
    try { url = endpoint(address, path); } catch (error) { resolve([0, error.message]); return; }
    const client = url.protocol === 'https:' ? https : http;
    const req = client.get(url, { agent: false, headers: {
      Accept: image ? 'image/jpeg, image/png' : 'application/json',
      'Cache-Control': 'no-store'
    } }, response => {
      const chunks = [];
      let size = 0;
      response.on('data', chunk => {
        size += chunk.length;
        if (size > limit) req.destroy(new Error('ProPresenter response is too large.'));
        else chunks.push(chunk);
      });
      response.on('error', error => resolve([0, error.message]));
      response.on('end', () => {
        const code = response.statusCode ?? 0;
        const body = Buffer.concat(chunks);
        const mime = String(response.headers['content-type'] || '').split(';')[0].trim();
        if (!image) resolve([code, body.toString('utf8')]);
        else if (code >= 200 && code < 300 && ['image/jpeg', 'image/png'].includes(mime)) {
          resolve([code, 'data:' + mime + ';base64,' + body.toString('base64')]);
        } else resolve([code >= 200 && code < 300 ? 0 : code, 'Slide image unavailable.']);
      });
    });
    const timeout = setTimeout(() => req.destroy(new Error('ProPresenter request timed out.')), 3200);
    req.on('close', () => clearTimeout(timeout));
    req.on('error', error => resolve([0, error.message]));
  });
}

function openSocket(address, port, path) {
  const url = endpoint(address, path, port);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return new WebSocket(url, { handshakeTimeout: 3200, followRedirects: false,
    perMessageDeflate: false, maxPayload: 1400000 });
}

function clearToLogo(address, port, password, callback) {
  const ws = openSocket(address, port, '/remote');
  let sent = false;
  let finished = false;
  const timer = setTimeout(() => finish(sent ? 0 : 422, 'PP7 Remote timed out.'), 3500);
  function finish(code, message) {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    ws.terminate();
    callback(code, message);
  }
  ws.on('open', () => ws.send(JSON.stringify({ action: 'authenticate', protocol: '701', password })));
  ws.on('message', raw => {
    let data;
    try { data = JSON.parse(raw); } catch { finish(422, 'Unexpected PP7 Remote reply.'); return; }
    if (data?.action !== 'authenticate' || sent || finished) return;
    if (Number(data.authenticated) !== 1 || Number(data.controller) !== 1) {
      finish(422, 'PP7 Remote rejected controller authentication.');
      return;
    }
    sent = true;
    ws.send(JSON.stringify({ action: 'clearToLogo' }), error => {
      if (error) finish(0, 'Clear to Logo could not be confirmed.');
      else if (!finished) ws.close(1000);
    });
  });
  ws.on('close', code => finish(sent && code === 1000 ? 202 : sent ? 0 : 422, 'PP7 Remote disconnected.'));
  ws.on('error', () => finish(sent ? 0 : 422, 'PP7 Remote connection unavailable.'));
  return () => finish(sent ? 0 : 422, 'Clear to Logo cancelled.');
}

function stagePreview(address, port, password, layout, callback) {
  const ws = openSocket(address, port, '/stagedisplay');
  let phase = 'auth';
  let closed = false;
  let last = 0;
  let unexpected = 0;
  let deadline = setTimeout(() => close('Stage App timed out during ' + phase), 8000);
  function close(message) {
    if (closed) return;
    closed = true;
    clearTimeout(deadline);
    ws.terminate();
    if (message) callback('error', message);
  }
  ws.on('open', () => {
    callback('waiting', 'Stage App connected · authenticating');
    ws.send(JSON.stringify({ acn: 'ath', ptl: 610, pwd: password }));
  });
  ws.on('message', raw => {
    if (closed) return;
    let data;
    try { data = JSON.parse(raw); } catch { return; }
    if (!data || typeof data !== 'object') return;
    if (phase === 'auth' && data.acn === 'ath') {
      if (data.ath !== true && Number(data.ath) !== 1) return close('Check the Stage App password.');
      phase = 'layouts';
      callback('waiting', 'Stage App authenticated · finding layout');
      ws.send(JSON.stringify({ acn: 'asl' }));
    } else if (phase === 'layouts' && data.acn === 'asl') {
      const matches = (Array.isArray(data.ary) ? data.ary : []).filter(item =>
        item && (item.nme === layout || String(item.uid).toLowerCase() === layout.toLowerCase()));
      if (matches.length !== 1 || !/^[a-z0-9-]{1,80}$/i.test(matches[0].uid || '')) {
        return close('Stage preview layout is missing or ambiguous.');
      }
      phase = 'frames';
      clearTimeout(deadline);
      ws.send(JSON.stringify({ acn: 'fv', uid: matches[0].uid }));
      callback('waiting', 'Stage layout found · waiting for image frames');
    } else if (phase === 'frames' && data.RVLiveStream_action === 'RVLiveStream_frameData') {
      const jpeg = data.RVLiveStream_frameData;
      const now = Date.now();
      if (now - last >= 125 && typeof jpeg === 'string' && /^\/9j\/[a-z0-9+/=]+$/i.test(jpeg)) {
        last = now;
        callback('frame', 'data:image/jpeg;base64,' + jpeg);
      } else if (typeof jpeg !== 'string' || !/^\/9j\/[a-z0-9+/=]+$/i.test(jpeg)) {
        if (++unexpected === 1) callback('waiting', 'Stage App sent an unsupported image frame');
      }
    }
  });
  ws.on('close', () => close('Stage App preview disconnected.'));
  ws.on('error', () => close('Stage App preview connection unavailable.'));
  return () => close();
}

module.exports = { read, clearToLogo, stagePreview };
