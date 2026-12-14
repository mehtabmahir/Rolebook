import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'role-setup-'));
const home = path.join(tmp, 'not-created');
process.env.ROLEBOOK_HOME = home;
let handler;
http.createServer = fn => {
    handler = fn;
    return { on() {}, listen(port, host) { assert.equal(port, 4571); assert.equal(host, '127.0.0.1'); } };
};
async function request(url, method = 'GET', headers = {}) {
    const response = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(body) { this.body = body; } };
    await handler({ url, method, headers: { host: '127.0.0.1:4571', ...headers } }, response);
    return response;
}
try {
    await import('./start.js');
    const root = await request('/');
    assert.equal(root.statusCode, 302);
    assert.equal(root.headers.Location, '/setup');
    const guide = await request('/setup');
    assert.equal(guide.statusCode, 200);
    assert.match(guide.body, /data-ready="false"/);
    assert.match(guide.headers['Content-Security-Policy'], /frame-ancestors 'none'/);
    for (const url of ['/setup.js', '/setup.css']) assert.equal((await request(url)).statusCode, 200);
    for (const url of ['/api', '/app.js', '/../README.md', '/setup-server.js']) assert.equal((await request(url)).statusCode, 403);
    assert.equal((await request('/api', 'POST')).statusCode, 403);
    assert.equal((await request('/setup', 'GET', { host: 'foreign.invalid' })).statusCode, 403);
    assert.equal((await request('/setup', 'GET', { origin: 'https://foreign.invalid' })).statusCode, 403);
    assert.equal(fs.existsSync(home), false, 'Reading the setup guide must not create private storage');
    console.log('First-run setup tests passed');
} finally {
    fs.rmSync(tmp, { recursive: true, force: true });
}
