'use strict';
{ // the laptop's side: sends its screen to a headset that knows the room's code. View only: nothing can be clicked or typed from afar.
const $ = id => document.getElementById(id), say = t => $('state').textContent = t, b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const kept = v => { try { if (v) localStorage.setItem('vrroom', v); return localStorage.getItem('vrroom') || ''; } catch (e) { return ''; } };
const viewers = new Map(); let stream = null, link = null;
async function bitsOf(code) { // the key from the code, checked against the room's own data
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: b64(CONFIG.salt), iterations: CONFIG.iter }, base, 512);
  const r = await fetch('https://api.github.com/gists/' + CONFIG.gist, { cache: 'no-store' }); if (!r.ok) throw new Error('net');
  const all = b64((await r.json()).files['live.txt'].content.trim()), body = all.slice(0, -32), pre = new TextEncoder().encode('live:'), msg = new Uint8Array(pre.length + body.length); msg.set(pre); msg.set(body, pre.length);
  const mac = await crypto.subtle.importKey('raw', bits.slice(32), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  if (!await crypto.subtle.verify('HMAC', mac, all.slice(-32), msg)) throw new Error('code');
  return bits;
}
const count = () => { const n = [...viewers.values()].filter(v => v.pc.connectionState == 'connected').length; say(n ? 'Your screen is showing in the VR room.' : 'Sharing. Now press Laptop in the VR room.'); };
function drop(id) { const v = viewers.get(id); if (v) { viewers.delete(id); v.pc.close(); if (stream) count(); } }
async function offer(from, n) { // n = one attempt of the headset: asked twice, it gets the same offer twice, never a second one
  if (!stream) return; const old = viewers.get(from); if (old && old.n == n) { if (old.msg && old.pc.signalingState == 'have-local-offer') await link.send(old.msg, from); return; }
  drop(from); while (viewers.size >= 2) drop(viewers.keys().next().value);
  const pc = peer(), id = crypto.randomUUID(), track = stream.getVideoTracks()[0], tr = pc.addTransceiver(track, { direction: 'sendonly', streams: [stream] });
  const me = { pc, id, n, msg: null }; viewers.set(from, me);
  try { // H.264 first: the laptop's graphics chip can do that work instead of the processor
    const all = RTCRtpSender.getCapabilities('video').codecs, h = all.filter(c => /h264/i.test(c.mimeType)), v = all.filter(c => /vp8|rtx/i.test(c.mimeType)); if (h.length) tr.setCodecPreferences([...h, ...v]);
  } catch (e) { }
  pc.onconnectionstatechange = () => { if (viewers.get(from)?.pc != pc) return; if (/failed|closed/.test(pc.connectionState)) { drop(from); if (pc.connectionState == 'failed') say('The headset could not be reached. Both must be on the same Wi-Fi.'); } else count(); };
  await pc.setLocalDescription(await pc.createOffer()); await gathered(pc);
  const p = tr.sender.getParameters(); if (p.encodings && p.encodings[0]) { p.encodings[0].maxBitrate = 12e6; p.encodings[0].maxFramerate = 30; p.degradationPreference = 'maintain-resolution'; await tr.sender.setParameters(p).catch(() => 0); }
  if (viewers.get(from) != me) return; me.msg = { t: 'offer', id, sdp: pc.localDescription.sdp }; await link.send(me.msg, from);
}
async function heard(o) {
  try {
    if (o.t == 'ask') await offer(o.from, o.n);
    else if (o.t == 'answer') { const v = viewers.get(o.from); if (v && v.id == o.id && v.pc.signalingState == 'have-local-offer') await v.pc.setRemoteDescription({ type: 'answer', sdp: o.sdp }); }
    else if (o.t == 'leave') drop(o.from);
  } catch (e) { say('Could not connect: ' + e.message); }
}
function stop(tell = true) {
  if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; const ids = [...viewers.keys()]; ids.forEach(drop);
  const l = link; link = null; if (l) (tell ? Promise.all(ids.map(i => l.send({ t: 'bye' }, i).catch(() => 0))) : Promise.resolve()).then(() => setTimeout(() => l.close(), 300));
  $('go').textContent = 'Share my screen'; say('Not sharing.');
}
$('go').onclick = async () => {
  if (stream) return stop();
  const code = ($('code').hidden ? kept() : $('code').value).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length != 12) { $('code').hidden = false; $('code').focus(); return say('Enter your 12-character VR room code once.'); }
  $('go').disabled = true;
  try {
    const s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 30, max: 30 } }, audio: false }); // first: it needs the click
    s.getVideoTracks()[0].contentHint = 'detail'; s.getVideoTracks()[0].onended = () => stop(); stream = s; say('Connecting');
    const bits = await bitsOf(code); kept(code); $('code').hidden = true; link = await roomLink(bits, true, heard);
    $('go').textContent = 'Stop sharing'; count();
  } catch (e) {
    if (e.message == 'code') { $('code').hidden = false; }
    stop(false); say(e.name == 'NotAllowedError' ? 'No screen was chosen.' : e.message == 'code' ? 'That code did not match.' : 'Could not start: ' + e.message);
  }
  $('go').disabled = false;
};
addEventListener('pagehide', () => { if (stream) stop(); });
if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) { $('go').disabled = true; say('This device cannot share its screen. Open this page on the laptop.'); }
if (!kept()) $('code').hidden = false;
}
