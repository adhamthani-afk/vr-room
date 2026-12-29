'use strict';
// How the laptop and the headset find each other. The picture itself goes straight from one to the other (WebRTC, always encrypted).
// Only a few short start messages pass through two free public message servers (MQTT; either one is enough). They are locked with a key
// that comes from the room's code, on a channel whose name comes from it too, so nobody else can read, copy or fake them.
const RELAYS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
function mqtt(url, topic, onData, onUp) { // the small part of MQTT 3.1.1 that is needed: connect, listen, send, stay alive
  const enc = new TextEncoder(), str = s => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
  const pack = (head, body) => { const n = []; let k = body.length; do { let b = k % 128; k = Math.floor(k / 128); if (k) b |= 128; n.push(b); } while (k); const o = new Uint8Array(1 + n.length + body.length); o[0] = head; o.set(n, 1); o.set(body, 1 + n.length); return o; };
  let ws, beat = 0, shut = false, wait = 1000, up = false;
  const dial = () => {
    let buf = new Uint8Array(0); const w = ws = new WebSocket(url, 'mqtt'); w.binaryType = 'arraybuffer';
    w.onopen = () => w.send(pack(0x10, [...str('MQTT'), 4, 2, 0, 60, ...str('vr' + crypto.randomUUID().replace(/-/g, '').slice(0, 20))]));
    w.onmessage = e => {
      const a = new Uint8Array(e.data), j = new Uint8Array(buf.length + a.length); j.set(buf); j.set(a, buf.length); buf = j;
      for (;;) {
        let len = 0, m = 1, i = 1, b = 128; while (b & 128) { if (i >= buf.length || i > 4) return; b = buf[i++]; len += (b & 127) * m; m *= 128; }
        if (buf.length < i + len) return; const kind = buf[0] >> 4, body = buf.slice(i, i + len); buf = buf.slice(i + len);
        if (kind == 2) { if (body[1]) { w.close(); return; } w.send(pack(0x82, [0, 1, ...str(topic), 0])); clearInterval(beat); beat = setInterval(() => w.readyState == 1 && w.send(new Uint8Array([0xc0, 0])), 25000); }
        else if (kind == 9) { up = true; wait = 1000; onUp(); }
        else if (kind == 3) onData(new TextDecoder().decode(body.slice(2 + (body[0] << 8 | body[1]))));
      }
    };
    w.onclose = () => { up = false; clearInterval(beat); if (!shut && ws == w) setTimeout(() => { if (!shut) dial(); }, wait = Math.min(6e4, wait * 2)); };
  };
  dial();
  return { get up() { return up; }, send(t) { if (up && ws.readyState == 1) ws.send(pack(0x30, [...str(topic), ...enc.encode(t)])); }, close() { shut = true; clearInterval(beat); ws.close(); } };
}
async function roomLink(bits, host, onMessage) {
  const enc = new TextEncoder(), hk = await crypto.subtle.importKey('raw', bits.slice(32), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const part = label => crypto.subtle.sign('HMAC', hk, enc.encode(label)), hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 40);
  const topic = 'vr/' + hex(await part('screen topic')), me = host ? 'laptop' : hex(crypto.getRandomValues(new Uint8Array(20)));
  const key = await crypto.subtle.importKey('raw', await part('screen key'), 'AES-GCM', false, ['encrypt', 'decrypt']), seen = new Set();
  const got = async text => {
    try {
      if (text.length > 60000 || seen.has(text)) return; seen.add(text); if (seen.size > 500) seen.delete(seen.values().next().value); // each message comes twice (two servers); a copy is ignored
      const all = Uint8Array.from(atob(text), c => c.charCodeAt(0)), o = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, key, all.slice(12))));
      if (Math.abs(Date.now() - o.at) < 6e5 && o.for == me && (host || o.from == 'laptop')) onMessage(o);
    } catch (x) { } // not ours
  };
  let lines; const first = new Promise((ok, no) => { setTimeout(() => no(new Error('no message server answered')), 15000); lines = RELAYS.map(r => mqtt(r, topic, got, ok)); });
  try { await first; } catch (e) { lines.forEach(l => l.close()); throw e; }
  return {
    async send(o, to = 'laptop') {
      const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify({ ...o, from: me, for: to, at: Date.now() })))), all = new Uint8Array(12 + c.length); all.set(iv); all.set(c, 12);
      let s = ''; for (const b of all) s += String.fromCharCode(b); s = btoa(s); seen.add(s); if (!lines.some(l => l.up)) throw new Error('no message server'); lines.forEach(l => l.send(s));
    },
    close() { lines.forEach(l => l.close()); }
  };
}
const peer = () => new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] });
const gathered = pc => new Promise(r => { if (pc.iceGatheringState == 'complete') return r(); pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState == 'complete' && r()); setTimeout(r, 2500); });