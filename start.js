import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { execFile } from 'node:child_process';
import { serveSetup } from './setup-server.js';

const home = process.env.ROLEBOOK_HOME || path.join(os.homedir(), process.platform === 'darwin' ? 'Library/Application Support' : '.local/share', 'Rolebook');
if (fs.existsSync(path.join(home, 'records.sqlite'))) {
    await import('./app.js');
} else {
    const host = '127.0.0.1:4571';
    const server = http.createServer((req, res) => {
        res.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        if (req.headers.host === host && (!req.headers.origin || req.headers.origin === 'http://' + host)) {
            if (req.method === 'GET' && req.url === '/') {
                res.statusCode = 302;
                res.setHeader('Location', '/setup');
                return res.end();
            }
            if (serveSetup(req, res)) return;
        }
        res.statusCode = 403;
        res.end();
    });
    server.on('error', e => {
        console.error('code' in e && e.code === 'EADDRINUSE' ? 'Port busy. Check for an existing session.' : 'Cannot start loopback server.');
        process.exitCode = 1;
    });
    server.listen(4571, '127.0.0.1', () => {
        console.log('http://' + host + '/setup');
        console.log('Setup guide only. No database has been created.');
        if (process.argv.includes('--open') && process.platform === 'darwin')
            execFile('/usr/bin/open', ['http://' + host + '/setup'], error => {
                if (error) console.error('Open the printed local address manually.');
            });
    });
}
