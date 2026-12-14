import { matches, posting } from './matching.js';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID, createHash } from 'node:crypto';
import X from '@e965/xlsx';
process.umask(0o077);
const args = process.argv.slice(2), demo = args.includes('--demo'), root = import.meta.dirname;
const dir = demo ? fs.mkdtempSync(path.join(os.tmpdir(), 'role-demo-')) : process.env.ROLEBOOK_HOME || path.join(os.homedir(), process.platform === 'darwin' ? 'Library/Application Support' : '.local/share', 'Rolebook');
function requireOK(x, msg = 'Invalid input') { if (!x)
    throw Error(msg); }
requireOK(path.isAbsolute(dir) && !path.resolve(dir).startsWith(root));
function checkStorage(directory) {
    let current = path.resolve(directory);
    while (!fs.existsSync(current)) current = path.dirname(current);
    current = fs.realpathSync(current);
    while (true) {
        requireOK(current !== root && !fs.existsSync(path.join(current, '.git')), 'Storage must be outside source and Git directories');
        if (current === path.dirname(current)) break;
        current = path.dirname(current);
    }
}
checkStorage(dir);
const file = path.join(dir, 'records.sqlite');
if (!fs.existsSync(file)) {
    requireOK(demo || args.includes('--init'), 'Database missing. Check location or initialize with node app.js --init');
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    requireOK(!fs.readdirSync(dir).length, 'Choose an empty private directory');
}
requireOK(!fs.realpathSync(dir).startsWith(root) && !fs.lstatSync(dir).isSymbolicLink() && !(fs.statSync(dir).mode & 63));
if (fs.existsSync(file))
    requireOK(fs.statSync(file).isFile() && fs.statSync(file).nlink === 1 && !(fs.statSync(file).mode & 63) && fs.statSync(file).size > 0 && !fs.lstatSync(file).isSymbolicLink());
const db = new DatabaseSync(file, { enableDoubleQuotedStringLiterals: false });
const sql = (s, ...p) => db.prepare(s).all(...p), run = (s, ...p) => db.prepare(s).run(...p);
db.exec('PRAGMA busy_timeout=5000; PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON');
if (!sql('pragma user_version')[0].user_version) {
    requireOK(demo || args.includes('--init'), 'Unknown database');
    db.exec(`BEGIN;
CREATE TABLE jobs(id TEXT PRIMARY KEY, data TEXT, rev INTEGER);
CREATE INDEX company ON jobs(json_extract(data,'$.company'));
CREATE TABLE events(id TEXT,at TEXT,before TEXT,after TEXT);
CREATE INDEX timeline ON events(id,at);
CREATE TABLE imports(key TEXT PRIMARY KEY,id TEXT);
PRAGMA user_version=1; COMMIT`);
}
requireOK(sql('pragma user_version')[0].user_version === 1);
if (!sql("select name from sqlite_master where type='table' and name='views'").length) {
    if (sql('select 1 from jobs limit 1').length) backup();
    db.exec('CREATE TABLE IF NOT EXISTS views(name TEXT PRIMARY KEY, settings TEXT NOT NULL)');
}
const stages = 'Saved,Draft,Verify,Applied,Screening,Assessment,Assessment done,Assessment expired,Interview,Offer,Accepted,Rejected,Withdrawn,Closed'.split(',');
const fields = { company: 'Employer', role: 'Position', stage: 'Stage', applied: 'Applied on', next: 'Next step', review: 'Review on', flags: 'Review / match', location: 'Location', pay: 'Listed pay', source: 'Source', posting: 'Posting', job: 'Job ID', updated: 'Updated', notes: 'Notes', contact: 'Contact', tags: 'Tags', sourceUrl: 'Source URL', postingUrl: 'Posting URL', archived: 'Archived', recordKey: 'Record key', tasks: 'Additional tasks' };
const keys = Object.keys(fields), lower = x => String(x || '').trim().toLowerCase().replace(/\s+/g, ' ');
const hash = x => createHash('sha256').update(JSON.stringify(x)).digest('hex');
const today = () => new Date().toLocaleDateString('sv-SE');
const closed = x => ['Rejected', 'Accepted', 'Closed', 'Withdrawn'].includes(x.stage);
function due(x) { return !x.archived && !closed(x) && (x.review ? x.review <= today() : x.stage === 'Assessment'); }
function normalize(o) {
    requireOK(o && typeof o === 'object' && Object.keys(o).every(k => keys.includes(k) || ['id', 'rev', 'key'].includes(k)), 'Unknown fields');
    const x = {};
    for (const k of keys)
        if (k !== 'flags' && k !== 'recordKey') {
            let v = o[k] ?? '';
            if (k === 'archived')
                v = ['yes', 'true', '1'].includes(lower(v)) ? 'yes' : '';
            requireOK(typeof v === 'string' && v.length <= 32000, 'Expected text');
            if (v && ['review', 'applied'].includes(k))
                requireOK(/^\d{4}-\d\d-\d\d$/.test(v) && new Date(v + 'T00:00Z').toISOString().startsWith(v), 'Invalid calendar date');
            if (k.endsWith('Url') && v)
                requireOK(/^https?:\/\//i.test(v) && URL.canParse(v), 'Invalid link');
            if (k === 'tasks') {
                if (!v) continue;
                const tasks = JSON.parse(v);
                requireOK(Array.isArray(tasks) && tasks.length <= 100 && tasks.every(t =>
                    typeof t.title === 'string' && t.title.trim() && t.title.length <= 300 &&
                    typeof t.date === 'string' && (!t.date || (/^\d{4}-\d\d-\d\d$/.test(t.date) && new Date(t.date+'T00:00Z').toISOString().startsWith(t.date))) &&
                    typeof t.done === 'boolean'), 'Invalid additional task');
                if (!tasks.length) continue;
            }
            x[k] = v;
        }
    requireOK(lower(x.company) || lower(x.role), 'Employer or position required');
    x.stage ||= 'Saved';
    return x;
}
function read(r) { return { id: r.id, rev: r.rev, ...JSON.parse(r.data) }; }
const list = () => sql('select * from jobs order by rowid desc').map(read);
function transaction(fn) { db.exec('begin immediate'); try {
    const r = fn();
    db.exec('commit');
    return r;
}
catch (e) {
    db.exec('rollback');
    throw e;
} }
function save(o, importId = null) {
    const prev = o.id ? sql('select * from jobs where id=?', o.id).map(read)[0] : null;
    if (o.id)
        requireOK(prev && prev.rev === o.rev, 'Record changed. Refresh first.');
    const x = normalize({ ...prev, ...o }), id = o.id || importId || randomUUID();
    if (prev && !x.tasks && prev.tasks) x.tasks = '[]';
    if (prev?.stage === 'Assessment' && x.stage === 'Assessment done' && prev.review === x.review) {
        x.review = '';
        if (prev.next === x.next)
            x.next = '';
    }
    const now = new Date().toISOString();
    if (prev || !x.updated)
        x.updated = now;
    const data = JSON.stringify(x);
    run('insert into jobs values(?,?,1) on conflict(id) do update set data=excluded.data,rev=rev+1', id, data);
    run('insert into events values(?,?,?,?)', id, now, prev ? JSON.stringify(prev) : null, data);
    return id;
}
function backup() {
    const name = 'snapshot-' + Date.now() + '-' + randomUUID() + '.sqlite';
    run('VACUUM INTO ?', path.join(dir, name));
    return name;
}
function restore(name) {
    requireOK(/^snapshot-[\w-]+\.sqlite$/.test(name) && fs.readdirSync(dir).includes(name) && !fs.lstatSync(path.join(dir, name)).isSymbolicLink());
    backup();
    run('attach database ? as snap', path.join(dir, name));
    try {
        requireOK(sql('pragma snap.integrity_check')[0].integrity_check === 'ok' && sql('pragma snap.user_version')[0].user_version === 1);
        transaction(() => {
            for (const t of ['jobs', 'events', 'imports'])
                db.exec('delete from ' + t + ';insert into ' + t + ' select * from snap.' + t);
            db.exec('delete from views');
            if (sql("select name from snap.sqlite_master where type='table' and name='views'").length)
                db.exec('insert into views select * from snap.views');
            for (const x of list())
                normalize(x);
        });
    }
    finally {
        db.exec('detach database snap');
    }
    return 'Restored';
}
function workbook(buf) {
    requireOK(buf.length < 15000000 && buf.toString('ascii', 0, 2) === 'PK', 'Expected XLSX');
    const book = X.read(buf, { type: 'buffer', cellNF: true }), candidates = [];
    const aliases = { company: 'company', title: 'role', role: 'role', status: 'stage', 'date applied': 'applied', 'review date': 'review', 'job link': 'postingUrl', salary: 'pay' };
    for (const name of book.SheetNames) {
        const sheet = book.Sheets[name], rows = new Map();
        for (const addr of Object.keys(sheet)) {
            if (addr.startsWith('!'))
                continue;
            const { r, c } = X.utils.decode_cell(addr);
            if (!rows.has(r))
                rows.set(r, new Map());
            rows.get(r).set(c, sheet[addr]);
        }
        for (const [i, row] of rows) {
            const map = [], extra = [];
            for (const [c, cell] of row) {
                const label = lower(cell.v), k = keys.find(k => lower(fields[k]) === label) || Object.hasOwn(aliases, label) && aliases[label];
                if (k)
                    map.push([c, k]);
                else if (label)
                    extra.push(label);
            }
            if (!map.some(a => a[1] === 'company') || !map.some(a => a[1] === 'role'))
                continue;
            requireOK(new Set(map.map(a => a[1])).size === map.length, 'Ambiguous headers');
            const records = [], warnings = [];
            for (const [n, cells] of rows) {
                if (n <= i)
                    continue;
                const x = {};
                for (const [c, k] of map) {
                    const a = cells.get(c);
                    if (!a || k === 'flags')
                        continue;
                    const literal = a.f?.match(/^HYPERLINK\("([^"]+)"\s*,\s*"([^"]+)"\)$/i);
                    let v = literal?.[2] ?? (a.t === 'n' ? a.w : a.v) ?? '';
                    if (a.f && !literal && k !== 'updated') {
                        if (a.v != null)
                            warnings.push([n + 1, k, 'cached formula']);
                    }
                    if (['applied', 'review', 'updated'].includes(k) && a.t === 'n') {
                        const d = X.SSF.parse_date_code(a.v, { date1904: !!book.Workbook?.WBProps?.date1904 });
                        if (d)
                            v = [d.y, String(d.m).padStart(2, '0'), String(d.d).padStart(2, '0')].join('-');
                    }
                    if (v)
                        x[k] = String(v);
                    if (['posting', 'source'].includes(k)) {
                        const target = a.l?.Target || literal?.[1] || (/^https?:\/\//i.test(v) ? v : '');
                        if (target)
                            x[k + 'Url'] = target;
                    }
                }
                if (!lower(x.company) && !lower(x.role)) {
                    if (x.notes || x.job || x.contact)
                        warnings.push([n + 1, 'No employer or position']);
                    continue;
                }
                if (!x.role || !x.company || !stages.includes(x.stage))
                    warnings.push([n + 1, 'Check incomplete row or stage']);
                records.push(x);
            }
            candidates.push({ sheet: name, header: i + 1, columns: map.map(a => a[1]), extra, warnings, records });
            break;
        }
    }
    requireOK(candidates.length === 1, 'Choose a workbook with one Employer and Position table');
    return candidates[0];
}
function exportFile(items) {
    const sheet = X.utils.aoa_to_sheet([keys.map(k => fields[k])]);
    items.forEach((x, i) => keys.forEach((k, j) => {
        let v = k === 'recordKey' ? x.id : x[k] || '', cell = { t: 's', v };
        if (v && ['review', 'applied'].includes(k))
            cell = { t: 'n', v: Date.parse(v) / 86400000 + 25569, z: 'yyyy-mm-dd' };
        if (x[k + 'Url'])
            cell.l = { Target: x[k + 'Url'] };
        sheet[X.utils.encode_cell({ r: i + 1, c: j })] = cell;
    }));
    sheet['!ref'] = 'A1:' + X.utils.encode_col(keys.length - 1) + (items.length + 1);
    sheet['!cols'] = keys.map(k => ({ wch: k === 'notes' ? 60 : 23 }));
    sheet['!autofilter'] = { ref: sheet['!ref'] };
    const b = X.utils.book_new();
    X.utils.book_append_sheet(b, sheet, 'Applications');
    return X.write(b, { type: 'base64', bookType: 'xlsx' });
}
function group(rows, k = 'stage') {
    const m = new Map();
    for (const x of rows)
        m.set(x[k] || 'Unknown', (m.get(x[k] || 'Unknown') || 0) + 1);
    return Object.fromEntries(m);
}
function batch(p) {
    const { records, ...meta } = p.xlsx ? workbook(Buffer.from(p.xlsx, 'base64')) : { records: p.rows };
    requireOK(Array.isArray(records) && records.length && records.length <= 20000, 'Expected a nonempty batch');
    const all = list(), seen = new Map(), known = new Set(sql('select key from imports').map(x => x.key));
    const ids = new Set(all.map(x => x.id)), index = new Map();
    function tokens(x) {
        const c = lower(x.company), url = posting(x);
        return [url && 'url:' + url, c && 'company:' + c, c && x.job && JSON.stringify([c, lower(x.job)]), c && x.role && JSON.stringify([c, lower(x.role), lower(x.location)])].filter(Boolean);
    }
    function add(x) { for (const t of tokens(x)) {
        if (!index.has(t))
            index.set(t, []);
        const bucket = index.get(t);
        if (bucket.length < 3)
            bucket.push(x);
    } }
    all.forEach(add);
    const rows = records.map((o, i) => {
        requireOK(!o.id && !o.rev);
        const x = normalize(o), fp = hash(x), occ = (seen.get(fp) || 0) + 1;
        seen.set(fp, occ);
        if (o.recordKey)
            requireOK(/^[0-9a-f-]{36}$/i.test(o.recordKey), 'Invalid record key');
        const key = o.recordKey ? 'export:' + o.recordKey : o.key ? 'cli:' + hash(o.key) : fp + ':' + occ;
        const skip = known.has(key) || Boolean(o.recordKey && ids.has(o.recordKey)), hits = skip ? [] : matches(x, [...new Set(tokens(x).flatMap(t => index.get(t) || []))]).slice(0, 3);
        known.add(key);
        if (!skip)
            add({ ...x, id: 'row ' + (i + 1) });
        return { x, key, skip, hits, importId: o.recordKey };
    });
    const token = hash([rows, all.map(x => [x.id, x.rev])]);
    const result = { ...meta, total: rows.length, add: rows.filter(r => !r.skip).length, stages: group(rows.map(r => r.x)), possible: rows.filter(r => r.hits[0]?.rank > 1).length, missingApplied: rows.filter(r => !r.x.applied).length, token };
    if (!p.apply)
        return { ...result, rows };
    requireOK(p.apply === token, 'Preview changed. Review again.');
    for (const r of rows)
        if (!r.skip)
            run('insert into imports values(?,?)', r.key, save(r.x, r.importId));
    return result;
}
function api(cmd, p = {}) {
    if (cmd === 'view') {
        const name = p.name?.trim();
        requireOK(typeof name === 'string' && name.length && name.length <= 60);
        if (p.remove === true) return run('delete from views where name=?', name).changes;
        const { q, filter, sort, page } = p;
        requireOK([q, filter].every(v => typeof v === 'string' && v.length <= 1000));
        requireOK(['applied','updated','review','company'].includes(sort) && [1,2,5].includes(page));
        return run('insert into views values(?,?) on conflict(name) do update set settings=excluded.settings', name, JSON.stringify({ q, filter, sort, page })).changes;
    }
    if (cmd === 'backup')
        return backup();
    if (cmd === 'restore')
        return restore(p.name);
    if (cmd === 'batch') {
        requireOK(!demo || !p.xlsx, 'Open the regular tracker to import Excel.');
        if (p.apply)
            backup();
        return transaction(() => batch(p));
    }
    if (cmd === 'save')
        return transaction(() => save(p));
    if (cmd === 'history')
        return sql('select * from events where id=? order by rowid desc', p.id);
    if (cmd === 'undo')
        return transaction(() => {
            const e = sql('select * from events where id=? order by rowid desc limit 1', p.id)[0];
            requireOK(e?.before, 'No prior edit');
            return save({ ...JSON.parse(String(e.before)), rev: p.rev });
        });
    const a = list();
    switch (cmd) {
        case 'check': return p.rows.map(x => matches(normalize({ ...x, role: x.role || (!x.company ? 'Link' : '') }), a));
        case 'export': {
            const ids = p.ids && new Set(p.ids);
            return exportFile(ids ? a.filter(x => ids.has(x.id)) : a);
        }
        case 'tasks': return a.filter(x => !x.archived).flatMap(x => JSON.parse(x.tasks || '[]')
            .filter(t => !t.done).map(t => ({id:x.id, company:x.company, role:x.role, ...t})));
        case 'due': return a.filter(due);
        case 'search': return a.filter(x => lower(Object.values(x).join(' ')).includes(lower(p.q)));
        case 'summary': return { total: a.length, stages: group(a), due: a.filter(due).length };
        case 'list': return { a, fields, stages, demo, views: sql('select * from views order by name collate nocase'), today: today(), recent: sql('select id,at from events order by rowid desc limit 8') };
        default: throw Error('Unknown command');
    }
}
if (demo)
    transaction(() => { for (let i = 0; i < 36; i++)
        save({ company: ['Lumen Works', 'Orbit Grove', 'Indigo Mill', 'Fern Studio', 'Cobalt Vale'][i % 5], role: ['Product Designer', 'Systems Engineer', 'Data Analyst', 'Project Coordinator'][i % 4], stage: stages[i % 12], location: i % 2 ? 'Remote' : 'Portland', pay: i % 2 ? '$32/hr' : '$86,000/year', applied: new Date(Date.now() - i * 86400000).toLocaleDateString('sv-SE'), review: i % 3 ? '' : today(), next: i % 3 ? '' : 'Follow up', job: String(i) }); });
const cmd = args.find(a => !a.startsWith('--'));
if (cmd && !cmd.startsWith('--')) {
    try {
        const p = cmd === 'import' ? { xlsx: fs.readFileSync(args[1]).toString('base64'), apply: args[2] } : ['summary', 'backup', 'due', 'export'].includes(cmd) ? {} : JSON.parse(fs.readFileSync(0, 'utf8'));
        const out = api(cmd === 'import' ? 'batch' : cmd, p);
        if (cmd === 'export')
            fs.writeFileSync(path.join(dir, 'export-' + Date.now() + '.xlsx'), Buffer.from(out, 'base64'), { flag: 'wx' });
        else
            console.log(JSON.stringify(out));
    }
    catch (e) {
        console.error('Command failed. Check fields, revision and preview token.');
        process.exitCode = 1;
    }
}
else {
    const host = '127.0.0.1:' + (demo ? 4572 : 4571);
    const server = http.createServer(async (req, res) => {
        res.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        const end = (code, data = String()) => { res.statusCode = code; res.end(data); };
        if (req.headers.host !== host || req.headers.origin && req.headers.origin !== 'http://' + host)
            return end(403);
        if (req.method === 'GET' && ['/', '/ui.js', '/style.css'].includes(req.url)) {
            res.setHeader('Content-Type', ({ '/': 'text/html', '/ui.js': 'text/javascript', '/style.css': 'text/css' })[req.url] + ';charset=utf-8');
            return end(200, fs.readFileSync(path.join(root, req.url === '/' ? 'index.html' : req.url)).toString());
        }
        if (req.method !== 'POST' || req.url !== '/api' || req.headers.origin !== 'http://' + host || req.headers['content-type'] !== 'application/json' || req.headers['x-rolebook'] !== '1')
            return end(403);
        res.setHeader('Content-Type', 'application/json');
        try {
            const chunks = [];
            let n = 0;
            for await (const b of req) {
                n += b.length;
                requireOK(n < 24000000);
                chunks.push(b);
            }
            const { cmd, p } = JSON.parse(Buffer.concat(chunks).toString());
            requireOK(cmd !== 'restore');
            end(200, JSON.stringify(api(cmd, p)));
        }
        catch (e) {
            end(400, JSON.stringify({ error: e.constructor === Error && !('code' in e) ? e.message : 'Unable to process request' }));
        }
    });
    server.on('error', e => { console.error('code' in e && e.code === 'EADDRINUSE' ? 'Port busy. Check for an existing session.' : 'Cannot start loopback server.'); process.exitCode = 1; });
    server.listen(Number(host.split(':')[1]), '127.0.0.1', () => console.log('http://' + host));
}
