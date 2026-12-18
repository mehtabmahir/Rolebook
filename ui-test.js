import assert from 'node:assert/strict';
import X from '@e965/xlsx';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'role-client-'));
const nodes = new Map();
const element = selector => {
    if (!nodes.has(selector)) nodes.set(selector, { value: '', insertAdjacentHTML(where, html) { this.innerHTML = html; }, showModal() { this.open = true; }, close() { this.open = false; }, scrollTo() {} });
    return nodes.get(selector);
};
globalThis.document = { querySelector: element };
globalThis.HTMLInputElement = class {};
globalThis.HTMLSelectElement = class {};
globalThis.Element = class { closest() { return this; } };
globalThis.HTMLElement = class extends Element {};
globalThis.FileReader = class {
    readAsDataURL(file) {
        this.result = 'data:application/octet-stream;base64,' + file;
        this.onload();
    }
};
const call = (cmd, p) => {
    const result = spawnSync(process.execPath, ['app.js', cmd, '--init'], {
        input: JSON.stringify(p), env: { ...process.env, ROLEBOOK_HOME: home }, encoding: 'utf8'
    });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
};
globalThis.fetch = async (url, options) => {
    assert.equal(url, '/api');
    const { cmd, p } = JSON.parse(options.body);
    return { ok: true, json: async () => call(cmd, p) };
};
const settle = () => new Promise(resolve => setImmediate(resolve));
const change = (id, value) => document.onchange({ target: Object.assign(new HTMLSelectElement(), { id, value, dataset: {} }) });
const click = async (act, id = '') => {
    document.onclick({ target: Object.assign(new HTMLElement(), { dataset: { act, id } }), preventDefault() {} });
    await settle();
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

    const rows = [
        ...['12', '11'].flatMap(m => Array.from({ length: 61 }, (_, i) => ({ company: `${m === '12' ? 'December' : 'November'} Sample ${i}`, role: 'Tester', stage: i === 60 ? 'Rejected' : 'Applied', applied: `2026-${m}-15` }))),
        { company: 'Prior December', role: 'Tester', stage: 'Applied', applied: '2025-12-01' },
        { company: 'Next January', role: 'Tester', stage: 'Applied', applied: '2027-01-01' },
        { company: 'Archived Sample', role: 'Tester', stage: 'Applied', applied: '2028-01-01', archived: 'yes' }
    ];
    call('batch', { rows, apply: call('batch', { rows }).token });
    poll();
    await settle();
    let html = element('section').innerHTML;
    const groups = [...html.matchAll(/<tbody aria-label="([^"]+)">/g)].map(m => m[1]);
    assert.deepEqual(groups, ['January 2027', 'December 2026', 'November 2026', 'December 2025', 'No application date']);
    assert.doesNotMatch(html, /Archived Sample/);
    assert.equal((html.match(/>December Sample /g) || []).length, 60);
    assert.equal((html.match(/>November Sample /g) || []).length, 60);
    assert.match(html, /61 records · Showing 60/);
    await click('moreMonth', '2026-12');
    html = element('section').innerHTML;
    assert.equal((html.match(/>December Sample /g) || []).length, 61);
    assert.equal((html.match(/>November Sample /g) || []).length, 60);
    await click('toggleMonth', '2026-12');
    html = element('section').innerHTML;
    assert.match(html, /aria-expanded="false">December 2026/);
    assert.doesNotMatch(html, />December Sample /);
    assert.match(html, />November Sample /);
    await click('toggleMonth', '2026-12');
    assert.equal((element('section').innerHTML.match(/>December Sample /g) || []).length, 61);
    await click('toggleMonth', '2026-12');

    await change('month', '2026-12');
    await change('filter', 'Rejected');
    html = element('section').innerHTML;
    assert.match(html, /December Sample 60/);
    assert.match(html, /1 record<\/small>/);
    assert.doesNotMatch(html, /<tbody aria-label="November/);
    element('#search').value = 'November';
    element('#search').oninput();
    assert.match(element('section').innerHTML, /No results/);
    await click('clear');
    assert.equal(element('#search').value, '');
    assert.match(element('section').innerHTML, /<tbody aria-label="November 2026/);
    await change('month', 'undated');
    html = element('section').innerHTML;
    assert.match(html, /Workflow Test/);
    assert.doesNotMatch(html, /December Sample/);

    await change('month', '2026-12');
    await change('filter', 'Rejected');
    globalThis.prompt = () => 'December rejections';
    await click('remember');
    assert.equal(JSON.parse(call('list', {}).views[0].settings).month, '2026-12');
    await click('clear');
    await click('recall', '0');
    assert.match(element('section').innerHTML, /value="2026-12" selected/);
    assert.match(element('section').innerHTML, /December Sample 60/);
    assert.doesNotMatch(element('section').innerHTML, /November Sample/);

    // Older saved views have no month selection.
    call('view', { name: 'Legacy view', page: 1, filter: '', sort: 'applied', q: '' });
    const db = new DatabaseSync(path.join(home, 'records.sqlite'));
    db.prepare("update views set settings=json_remove(settings,'$.month') where name=?").run('Legacy view');
    db.close();
    poll();
    await settle();
    await click('recall', '1');
    assert.match(element('section').innerHTML, /<tbody aria-label="November 2026/);
    await click('page', '5');
    assert.match(element('section').innerHTML, /<tbody aria-label="January 2028/);
    assert.match(element('section').innerHTML, /Archived Sample/);
    assert.doesNotMatch(element('section').innerHTML, /December Sample/);

    const assessments = [
        { company: 'Open Test', role: 'Developer', stage: 'Assessment', review: '2099-12-02',
            sourceUrl: 'https://mail.google.com/mail/u/0/#inbox/example', postingUrl: 'https://example.com/job',
            pay: '$30/hr', location: 'New York' },
        { company: 'Old Test', role: 'Developer', stage: 'Assessment expired' },
        { company: 'Finished Test', role: 'Developer', stage: 'Assessment done' }
    ];
    call('batch', { rows: assessments, apply: call('batch', { rows: assessments }).token });
    poll();
    await settle();
    await click('page', '1');
    await change('sort', 'company');
    await click('page', '0');
    html = element('section').innerHTML;
    assert.match(html, /Pending assessments<strong>1<\/strong>/);
    assert.match(html, /Upcoming · 1/);
    assert.match(html, /Open email ↗/);
    assert.match(html, /Open job posting ↗/);
    const recent = html.split('Recent applications</h2>')[1];
    assert.match(recent, /Next January/);
    assert.doesNotMatch(recent, /Open Test|Workflow Test|Archived Sample/);
    await click('filter', 'Assessment');
    html = element('section').innerHTML;
    assert.match(html, /Open Test/);
    assert.match(html, /New York/);
    assert.match(html, /\$30\/hr/);
    assert.doesNotMatch(html, /Old Test|Finished Test/);
    await click('page', '2');
    await change('filter', 'Rejected');
    html = element('section').innerHTML;
    assert.match(html, /class="board"><details open data-stage="Rejected"/);
    assert.match(html, /data-stage="Saved"/);
    const leadId = call('save', { company: 'Quick Apply', role: 'Tester', stage: 'Saved',
        next: 'Review posting', review: '2025-12-01', notes: 'Keep this', postingUrl: 'https://example.com/test' });
    poll();
    await settle();
    await click('page', '3');
    assert.ok(element('section').innerHTML.includes(`data-act="markApplied" data-id="${leadId}"`));
    await click('markApplied', leadId);
    const [updated] = call('search', { q: 'Quick Apply' });
    assert.equal(updated.stage, 'Applied');
    assert.equal(updated.applied, call('list', {}).today);
    assert.equal(updated.next, '');
    assert.equal(updated.review, '');
    assert.equal(updated.notes, 'Keep this');
    assert.equal(updated.postingUrl, 'https://example.com/test');
    assert.doesNotMatch(element('section').innerHTML, /Quick Apply/);
    const tasks = JSON.stringify([{ title: 'Check route', date: '', done: false }]);
    const skip = call('save', { company: 'Optional Job', stage: 'Verify', review: '2025-01-01',
        next: 'Review terms', postingUrl: 'https://example.com/optional', notes: 'Keep', tasks });
    poll();
    await settle();
    for (const page of ['0','1','2','3']) {
        await click('page', page);
        const markup = element('section').innerHTML;
        assert.ok(markup.includes('data-act="dismiss" data-id="' + skip + '">Not interested'));
        assert.ok(!markup.includes('data-act="dismiss" data-id="' + leadId + '"'));
    }
    await click('open', skip);
    assert.match(element('dialog').innerHTML, />Not interested<\/button>/);
    await click('dismiss', skip);
    assert.doesNotMatch(element('section').innerHTML, /Optional Job|Check route/);
    const saved = () => call('search', { q: 'Optional Job' })[0];
    const dismissed = saved();
    assert.equal(dismissed.stage, 'Not interested');
    assert.equal(dismissed.archived, 'yes');
    assert.equal(dismissed.applied + dismissed.next + dismissed.review, '');
    assert.equal(dismissed.notes, 'Keep');
    assert.equal(dismissed.tasks, tasks);
    assert.equal(dismissed.postingUrl, 'https://example.com/optional');
    assert.ok(!call('workflow').some(item => item.recordId === skip));
    assert.ok(element('output').innerHTML.includes(skip + ':2'));
    await click('undoDismiss', skip + ':2');
    assert.equal(saved().stage, 'Verify');
    assert.equal(saved().review, '2025-01-01');
    assert.match(element('section').innerHTML, /Check route/);
    await click('dismiss', skip);
    await click('page', '5');
    await change('filter', 'Not interested');
    assert.match(element('section').innerHTML, /Optional Job/);
    assert.doesNotMatch(element('section').innerHTML, /data-act="dismiss"/);
    await click('open', skip);
    await click('archive', skip);
    assert.equal(saved().stage, 'Saved');
    assert.equal(saved().archived, '');
    assert.equal(call('workflow').filter(item => item.recordId === skip).length, 2);
    console.log('Client grouping, filters, dashboard and board tests passed');
} finally {
    fs.rmSync(home, { recursive: true, force: true });
}
