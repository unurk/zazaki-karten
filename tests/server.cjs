// Kleiner Testserver für docs/. voices: 'echt' liefert die eingebauten Stimmen, 'mp3' nur Testtöne als Einzeldateien, 'keine' gar keine.
const http = require('http'), fs = require('fs'), path = require('path');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg' };
function tone(seconds, rate = 8000) {
  const n = rate * seconds, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.sin(i / 3) * 3000, 44 + i * 2);
  return b;
}
exports.serve = async ({ root = path.join(__dirname, '../docs'), voices = 'echt' } = {}) => {
  const state = { root, voices };
  const server = http.createServer((q, r) => {
    const f = path.join(state.root, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
    const voice = f.endsWith('.mp3'), there = f.startsWith(state.root) && fs.existsSync(f) && !(state.voices !== 'echt' && /audio-woche1/.test(f));
    if (voice && state.voices === 'mp3') { r.writeHead(200, { 'content-type': 'audio/wav' }).end(tone(f.includes('langsam') ? 1 : 1.6)); return; }
    if (!there) { r.writeHead(404).end(); return; }
    r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }).end(fs.readFileSync(f));
  });
  await new Promise((ok) => server.listen(0, ok));
  return { server, state, base: `http://localhost:${server.address().port}/` };
};
