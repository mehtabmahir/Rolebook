import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import X from '@e965/xlsx';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'role-test-'));
let home = path.join(tmp, 'first');
function call(cmd, p = {}, args = [], fail = false) {
    const r = spawnSync(process.execPath, ['app.js', cmd, ...args], { input: JSON.stringify(p), encoding: 'utf8', maxBuffer: 50000000, env: { ...process.env, ROLEBOOK_HOME: home } });
    if (fail)
        return assert.notEqual(r.status, 0);
    assert.equal(r.status, 0, r.stderr);
    return r.stdout ? JSON.parse(r.stdout) : null;
}
try {
    assert.equal(call('summary', {}, ['--init']).total, 0);
    const stages = call('list').stages;
    const sheet = X.utils.aoa_to_sheet([['Summary'], [], [], [], [], [], ['Employer', 'Position', 'Job ID', 'Stage', 'Applied on', 'Posting', 'Review on', 'Notes'], ...stages.map((s, i) => ['Sample Works', 'Tester ' + i, String(i).padStart(3, '0'), s, 45000, 'Open job', s === 'Rejected' || s === 'Applied' ? new Date().toLocaleDateString('sv-SE') : '', '=1+1'])]);
    sheet.F8.l = { Target: 'https://jobs.lever.co/example/abc/apply?utm_source=test' };
    sheet.A30 = { f: '""', t: 's', v: '' };
    sheet['!ref'] = 'A1:H30';
    const book = X.utils.book_new();
    X.utils.book_append_sheet(book, sheet, 'Fictional');
    const p = { xlsx: X.write(book, { type: 'base64', bookType: 'xlsx' }) };
    const apply = p => call('batch', { ...p, apply: call('batch', p).token });
    assert.equal(apply(p).add, 14);
    assert.equal(call('batch', p).add, 0);
    assert.equal(call('due').length, 2);
    const row = call('search', { q: 'Tester 0' })[0];
    assert.equal(row.job, '000');
    assert.equal(row.applied, '2023-03-15');
    assert.equal(row.postingUrl, sheet.F8.l.Target);
    const view = {name:'Priority',page:1,q:'Testing',sort:'company',filter:'Applied'};
    call('view', view);
    assert.equal(call('list').views[0].name, view.name);
    const snap = call('backup');
    call('save', { id: row.id, rev: 1, notes: 'Changed', archived: 'yes' });
    call('save', { id: row.id, rev: 1, notes: 'Conflict' }, [], true);
    assert.equal(call('check', { rows: [{ postingUrl: 'https://jobs.lever.co/example/abc' }] })[0][0].rank, 3);
    assert.equal(call('check', { rows: [{ company: 'Unrelated', job: '000' }] })[0].length, 0);
    assert.equal(call('batch', p).add, 0);
    assert.equal(call('search', { q: 'Changed' }).length, 1);
    call('view',{name:view.name,remove:true});
    assert.equal(call('list').views.length,0);
    call('restore', { name: snap });
    assert.equal(call('list').views[0].name,view.name);
    assert.deepEqual(call('search', { q: 'Tester 0' })[0], row);
    assert.equal(call('history', { id: row.id }).length, 1);
    call('batch', { xlsx: 'bad' }, [], true);
    call('export');
    const xlsx = fs.readFileSync(path.join(home, fs.readdirSync(home).find(x => x.endsWith('.xlsx')))).toString('base64');
    home = path.join(tmp, 'second');
    call('summary', {}, ['--init']);
    assert.equal(apply({ xlsx }).add, 14);
    assert.deepEqual(call('search', { q: 'Tester 0' })[0].postingUrl, row.postingUrl);
    assert.equal(call('search', { q: 'Tester 0' })[0].notes, '=1+1');
    const rows = Array.from({ length: 10000 }, (_, i) => ({ company: 'Example ' + i, role: 'Designer', key: 'k' + i }));
    assert.equal(apply({ rows: rows.slice(0, 10) }).add, 10);
    assert.equal(apply({ rows: rows.slice(0, 10) }).add, 0);
    console.time('bulk preview and apply');
    assert.equal(apply({ rows }).add, 9990);
    console.timeEnd('bulk preview and apply');
    console.time('summary');
    assert.equal(call('summary').total, 10014);
    console.timeEnd('summary');
    console.time('search');
    const found = call('search', { q: 'Example 9999' })[0];
    console.timeEnd('search');
    console.time('edit');
    call('save', { id: found.id, rev: 1, notes: 'New' });
    console.timeEnd('edit');
    console.log('Passed');
}
finally {
    fs.rmSync(tmp, { recursive: true, force: true });
}
