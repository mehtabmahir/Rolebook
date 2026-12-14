import assert from 'node:assert/strict';
import X from '@e965/xlsx';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'role-client-'));
const nodes = new Map();
const element = selector => {
    if (!nodes.has(selector)) nodes.set(selector, { value: '', showModal() { this.open = true; } });
    return nodes.get(selector);
};
globalThis.document = { querySelector: element };
globalThis.HTMLInputElement = class {};
globalThis.HTMLSelectElement = class {};
globalThis.FileReader = class {
    readAsDataURL(file) {
        this.result = 'data:application/octet-stream;base64,' + file;
        this.onload();
    }
};
globalThis.fetch = async (url, options) => {
    assert.equal(url, '/api');
    const { cmd, p } = JSON.parse(options.body);
    const result = spawnSync(process.execPath, ['app.js', cmd, '--init'], {
        input: JSON.stringify(p), env: { ...process.env, ROLEBOOK_HOME: home }, encoding: 'utf8'
    });
    assert.equal(result.status, 0, result.stderr);
    return { ok: true, json: async () => JSON.parse(result.stdout) };
};
try {
    const interval = globalThis.setInterval;
    let poll;
    globalThis.setInterval = callback => { poll = callback; };
    await import('./ui.js');
    globalThis.setInterval = interval;
    const book = X.utils.book_new();
    X.utils.book_append_sheet(book, X.utils.aoa_to_sheet([['Employer','Position'],['Fictional','Tester']]));
    const file = X.write(book, { type: 'base64', bookType: 'xlsx' });
    const input = Object.assign(new HTMLInputElement(), { id: 'file', files: [file] });
    await document.onchange({ target: input });
    await new Promise(resolve => setImmediate(resolve));
    assert.match(element('dialog').innerHTML, /1 rows · 1 new/);
    assert.match(element('dialog').innerHTML, /Fictional/);
    const create = spawnSync(process.execPath, ['app.js','save'], {
        input:JSON.stringify({company:'Workflow Test',role:'Designer',stage:'Saved',tasks:JSON.stringify([{title:'Review details',date:'',done:false}])}),
        env:{...process.env,ROLEBOOK_HOME:home},encoding:'utf8'
    });
    assert.equal(create.status,0,create.stderr);
    // An AI update must not interrupt an open editor or preview.
    const before = element('section').innerHTML;
    poll();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(element('section').innerHTML,before);
    element('dialog').open=false;
    poll();
    await new Promise(resolve=>setImmediate(resolve));
    assert.match(element('section').innerHTML,/Workflow Test/);
    assert.match(element('section').innerHTML,/2 actions need attention/);
} finally {
    fs.rmSync(home, { recursive: true, force: true });
}
