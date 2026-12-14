import fs from 'node:fs';
import path from 'node:path';

/** Serve the guide without opening a database. */
export function serveSetup(req, res, ready = false) {
    const files = { '/setup': ['setup.html', 'text/html'], '/setup.js': ['setup.js', 'text/javascript'], '/setup.css': ['setup.css', 'text/css'] };
    const asset = req.method === 'GET' && files[req.url];
    if (!asset) return false;
    const content = fs.readFileSync(path.join(import.meta.dirname, asset[0]), 'utf8');
    res.setHeader('Content-Type', asset[1] + ';charset=utf-8');
    res.statusCode = 200;
    res.end(asset[0] === 'setup.html' ? content.replace('__ROLEBOOK_READY__', String(ready)) : content);
    return true;
}
