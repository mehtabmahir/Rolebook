import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'role-http-'));
process.env.ROLEBOOK_HOME = tmp;
process.argv = [process.execPath, 'app.js', '--init'];
let handler;
http.createServer = fn => { handler = fn; return { on() { }, listen(port, ip) { assert.equal(ip, '127.0.0.1'); assert.equal(port, 4571); } }; };
await import('./app.js');
const host = '127.0.0.1:4571';
async function request(headers = {}, url = '/api', method = 'POST', body = { cmd: 'summary' }) {
    const req = { url, method, headers: { host, origin: 'http://' + host, 'x-rolebook': '1', 'content-type': 'application/json', ...headers }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(body)); } };
    const res = { setHeader() { }, end(data) { this.body = data; } };
    await handler(req, res);
    return res;
}
try {
    for (const headers of [{ origin: 'https://foreign.invalid' }, { host: 'foreign.invalid' }, { origin: undefined }, { 'x-rolebook': undefined }, { 'content-type': 'text/plain' }])
        assert.equal((await request(headers)).statusCode, 403);
    assert.equal((await request({}, '/../app.js', 'GET')).statusCode, 403);
    assert.equal((await request({}, '/', 'GET')).statusCode, 200);
    const guide = await request({}, '/setup', 'GET');
    assert.equal(guide.statusCode, 200);
    assert.match(guide.body, /data-ready="true"/);
    for (const url of ['/workflow.js','/matching.js','/fields.js']) assert.equal((await request({},url,'GET')).statusCode,200);
    assert.equal(JSON.parse((await request()).body).total, 0);
    assert.equal((await request({}, '/api', 'POST', { cmd: 'save', p: { company: 'Example', sourceUrl: 'javascript:alert(1)' } })).statusCode, 400);
    console.log('Request handler tests passed');
}
finally {
    fs.rmSync(tmp, { recursive: true, force: true });
}
