const $ = s => document.querySelector(s), dialog = $('dialog'), view = $('section');
let dirty = false;
dialog.oninput = () => dirty = true;
dialog.oncancel = e => { if (dirty && !confirm('Discard unsaved changes?'))
    e.preventDefault(); };
const pages = ['Overview', 'Applications', 'Board', 'Actions', 'Insights', 'Archive', 'Data & backup'];
let data, page = 1, filter = '', limit = 60, sort = 'applied', pending, drag;
const h = x => String(x ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", "&#39;");
const btn = (a, t, id = '', cl = '') => `<button type="button" class="${cl}" data-act="${a}" data-id="${h(id)}">${h(t)}</button>`;
const opt = (a, v) => a.map(x => `<option ${x === v ? 'selected' : ''} value="${h(x)}">${h(x || 'All stages')}</option>`).join('');
async function api(cmd, p = {}) {
    const r = await fetch('/api', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Rolebook': '1' }, body: JSON.stringify({ cmd, p }) });
    const x = await r.json();
    if (!r.ok)
        throw Error(x.error);
    return x;
}
let timer;
function toast(msg) { const o = $('output'); o.textContent = msg; o.hidden = false; clearTimeout(timer); timer = setTimeout(() => o.hidden = true, 4000); }
function error(e) { if (dialog.open)
    $('#notice').textContent = e.message;
else
    toast(e.message); }
function modal(t, s) { dirty = false; dialog.innerHTML = `<div class="row"><h2>${h(t)}</h2>${btn('close', 'Close')}</div><p id="notice" role="alert"></p>${s}`; if (!dialog.open)
    dialog.showModal(); dialog.scrollTop = 0; }
const active = x => !['Rejected', 'Closed', 'Accepted', 'Withdrawn'].includes(x.stage);
function task(x) {
    if (!active(x) || x.archived)
        return '';
    return x.review ? x.review < data.today ? 'Overdue' : x.review === data.today ? 'Today' : 'Upcoming' : x.stage === 'Assessment' ? 'Assessment without date' : x.next ? 'Missing date' : '';
}
const due = x => ['Overdue', 'Today', 'Assessment without date'].includes(task(x));
const tests = ['Assessment', 'Assessment done', 'Assessment expired'];
function select(x) { return `<select aria-label="Stage for ${h(x.company)}" class="s${data.stages.indexOf(x.stage)}" data-record="${x.id}">${opt([...new Set([...data.stages, x.stage])], x.stage)}</select>`; }
const open = x => btn('open', x.company || x.role, x.id, 'link');
const link = (x, k) => x[k + 'Url'] ? ` <a href="${h(x[k + 'Url'])}" target="_blank" rel="noopener noreferrer">${h(x[k] || k)}</a>` : h(x[k]);
function table(a) {
    return `<div class="scroll"><table><thead><tr>${['Employer', 'Position', 'Stage', 'Applied', 'Location', 'Listed pay', 'Next action', 'Evidence', 'Posting'].map(k => '<th>' + k + '</th>').join('')}</tr></thead><tbody>${a.slice(0, limit).map(x => `<tr><td>${open(x)}<small class="warn">${h(x.flag)}</small></td><td>${h(x.role)}<br><small>${h(x.job)}</small></td><td>${select(x)}</td><td>${h(x.applied)}</td><td>${h(x.location)}</td><td>${h(x.pay)}</td><td><small class="warn">${task(x)}</small>${h(x.next)} ${h(x.review)}</td><td>${link(x, 'source')}</td><td>${link(x, 'posting')}</td></tr>`).join('')}</tbody></table></div>${more(a)}`;
}
const more = a => a.length > limit ? btn('more', 'Show more') : '';
function filtered() {
    const q = $('#search').value.toLowerCase().trim();
    return data.a.filter(x => Boolean(x.archived) === (page === 5) && (!q || x.search.includes(q)) && (!filter || filter === 'Review due' && due(x) || filter === 'Assessments' && tests.includes(x.stage) || filter === x.stage || filter === 'Possible matches' && x.flag === 'Possible match')).sort((a, b) => sort === 'company' ? a.company.localeCompare(b.company) : b[sort].localeCompare(a[sort]));
}
function counts(a, k) { const m = new Map(); for (const x of a)
    m.set(x[k] || 'Unknown', (m.get(x[k] || 'Unknown') || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); }
function panel(title, s) { return `<div class="panel"><h2>${h(title)}</h2>${s || '<p>Nothing here yet</p>'}</div>`; }
function bars(a, k) { return counts(a, k).slice(0, 10).map(([t, n]) => `<div class="item">${h(t)} · ${n}<progress value="${n}" max="${a.length}"></progress></div>`).join(''); }
function tasks(a) { return a.map(x => `<div class="item">${open(x)} · ${h(x.role)}<br>${h(x.next || x.stage)} · ${h(x.review || task(x))} ${btn('done', 'Complete', x.id)}</div>`).join(''); }
function taskEditor(t = { title: '', date: '', done: false }) {
    return `<div class="row" data-task><input aria-label="Task" required maxlength="300" value="${h(t.title)}"><input aria-label="Due date" type="date" value="${h(t.date)}"><label>Done <input type="checkbox" ${t.done ? 'checked' : ''}></label>${btn('removeTask','Remove')}</div>`;
}
function additional(rows) {
    const items = rows.flatMap(x => JSON.parse(x.tasks || '[]').map((t,i) => ({x,t,i})))
        .filter(({t}) => !t.done).sort((a,b) => (a.t.date || 'z').localeCompare(b.t.date || 'z'));
    return items.length ? panel('Additional tasks · ' + items.length, items.map(({x,t,i}) =>
        `<div class="item">${open(x)} · ${h(t.title)} · ${h(t.date || 'No date')} ${t.date && t.date <= data.today ? '· Due' : ''} ${btn('finish', 'Complete', x.id + ':' + i)}</div>`).join('')) : '';
}
function draw() {
    $('nav').innerHTML = pages.map((p, i) => `<button class="${page === i ? 'selected' : ''}" title="${p}" data-act="page" data-id="${i}"><i>${['⌂', '☷', '▥', '◷', '◫', '▤', '⚙'][i]}</i><span>${p}</span></button>`).join('');
    const a = filtered(), stages = [...new Set([...data.stages, ...data.a.map(x => x.stage)])];
    let s = `<h1>${pages[page]} ${data.demo ? '· Demo' : ''}</h1>`;
    if (page === 0) {
        const cards = [['Review due', a.filter(due).length], ['Tracked', a.length], ['Applied', a.filter(x => x.stage === 'Applied').length], ['Assessments', a.filter(x => tests.includes(x.stage)).length]];
        s += '<div class="cards">' + cards.map(([k, v]) => `<button data-act="filter" data-id="${k}">${k} ↗<strong>${v}</strong></button>`).join('') + '</div>';
        if (!a.length)
            s += panel('Start your tracker', btn('page', 'Import Excel', '6') + ' ' + btn('add', 'Add a role') + '<p>For fictional data run npm run dev in another terminal.</p>');
        else
            s += `<div class="grid">${panel('Needs attention', tasks(a.filter(due).slice(0, 4)) + btn('page', 'All actions →', '3', 'link'))}${panel('Assessment pipeline', tests.map(k => `<div class="item">${btn('filter', k, k, 'link')} · ${a.filter(x => x.stage === k).length}</div>`).join(''))}</div><h2>Recent applications</h2>${table(a.slice(0, 6))}<h2>Recent changes</h2>${data.recent.map(e => open(data.a.find(x => x.id === e.id))).join(' · ')}`;
    }
    else if ([1, 2, 5].includes(page)) {
        s += `<div class="row"><select id="filter" aria-label="Filter">${opt(['', 'Review due', 'Assessments', 'Possible matches', ...stages], filter)}</select><select id="sort" aria-label="Most recent by">${opt(['applied', 'updated', 'review', 'company'], sort)}</select>${a.length} records ${btn('clear','Clear')} ${btn('density','Toggle density')} ${btn('remember','Save view')} ${btn('export', 'Export view', 'view')} ${btn('batch', 'Add batch')}</div>`;
        if (data.views.length)
            s += '<div class="row">Saved views ' + data.views.map(({name},i) => btn('recall',name,i) + btn('forget','Remove ' + name,i,'link')).join(' ') + '</div>';
        if (!a.length)
            s += panel('No results', 'Try another filter or add an application.');
        else if (page !== 2)
            s += table(a);
        else
            s += '<div class="board">' + stages.map(k => {
                const group = a.filter(x => x.stage === k);
                return `<details open data-stage="${h(k)}"><summary>${h(k)} · ${group.length}</summary>${group.slice(0, limit).map(x => `<article draggable="true" data-card="${x.id}">${open(x)}<p>${h(x.role)}</p>${select(x)}</article>`).join('')}${more(group)}</details>`;
            }).join('') + '</div>';
    }
    else if (page === 3)
        s += additional(a) + '<div class="grid">' + ['Overdue', 'Today', 'Assessment without date', 'Upcoming', 'Missing date'].map(k => { const g = a.filter(x => task(x) === k).sort((a, b) => a.review.localeCompare(b.review)); return panel(k + ' · ' + g.length, tasks(g.slice(0, limit)) + more(g)); }).join('') + '</div>';
    else if (page === 4)
        s += `<div class="cards">${[7,30,90].map(days => {
            const start = new Date(data.today + 'T12:00:00');
            start.setDate(start.getDate()-days+1);
            const from = start.toLocaleDateString('sv-SE');
            return '<div class="panel">Applied in ' + days + ' days<strong>' + a.filter(x => x.applied >= from && x.applied <= data.today).length + '</strong></div>';
        }).join('')}<div class="panel">No applied date<strong>${a.filter(x => !x.applied).length}</strong></div></div><p>Current counts across ${a.length} unarchived records. Top ten per group. Applied months use recorded dates only. Unknown dates are separate.</p><div class="grid">${['stage', 'applied', 'source', 'company'].map((k, i) => panel(['Current stages', 'Applications by month', 'Sources', 'Employers'][i], bars(i === 1 ? a.map(x => ({ applied: x.applied.slice(0, 7) })) : a, k))).join('')}</div>`;
    else
        s += panel('Import & export', `<p><a href="/setup">Setup instructions &amp; AI prompts</a></p><p>Preview an Excel workbook before adding records. Exports contain private information.</p><input type="file" id="file" accept=".xlsx"> ${btn('export', 'Export all')}`) + panel('Recovery', '<p>Snapshots include full history and import keys. Keep a separate encrypted copy.</p>' + btn('backup', 'Create snapshot'));
    view.innerHTML = s;
}
async function refresh() {
    data = await api('list');
    const counts = new Map();
    for (const x of data.a) {
        x.search = Object.values(x).join(' ').toLowerCase();
        const c = x.company.trim().toLowerCase();
        x.tokens = c ? [c, x.job.trim() && [c, x.job.trim().toLowerCase()], x.role.trim() && [c, x.role.trim().toLowerCase(), x.location.trim().toLowerCase()]].filter(Boolean).map(t => JSON.stringify(t)) : [];
        for (const t of x.tokens)
            counts.set(t, (counts.get(t) || 0) + 1);
    }
    for (const x of data.a)
        x.flag = x.tokens.slice(1).some(t => counts.get(t) > 1) ? 'Possible match' : counts.get(x.tokens[0]) > 1 ? 'Repeat employer' : '';
    draw();
}
function go(n, f = '') { page = n; filter = f; limit = 60; $('#search').value = ''; draw(); }
const find = id => data.a.find(x => x.id === id);
async function save(x) {
    const scroll = $('.scroll') || $('.board');
    const position = [scroll?.scrollLeft || 0, scroll?.scrollTop || 0];
    await api('save', x);
    dialog.close();
    await refresh();
    ($('.scroll') || $('.board'))?.scrollTo(...position);
    toast('Saved');
}
async function edit(x = {}) {
    const events = x.id ? await api('history', { id: x.id }) : [];
    modal(x.id ? 'Application details' : 'Add application', `<form><div class="grid">${Object.entries(data.fields).filter(([k]) => !['archived', 'updated', 'flags', 'recordKey', 'tasks'].includes(k)).map(([k, t]) => {
        const v = h(x[k]);
        return `<label class="${k === 'notes' ? 'wide' : ''}">${t}${k === 'notes' ? `<textarea name="notes">${v}</textarea>` : k === 'stage' ? `<select name="stage">${opt([...new Set([...data.stages, x.stage || 'Saved'])], x.stage)}</select>` : `<input name="${k}" type="${['applied', 'review'].includes(k) ? 'date' : 'text'}" value="${v}">`}</label>`;
    }).join('')}</div><h2>Additional tasks</h2><div id="tasks">${JSON.parse(x.tasks || '[]').map(taskEditor).join('')}</div><div class="row">${btn('newTask','Add task')} ${btn('today','Applied today')}</div><div class="row"><button class="primary">Save application</button>${x.id ? btn('archive', x.archived ? 'Restore' : 'Archive', x.id) + btn('undo', 'Undo last edit', x.id) : ''}</div></form>${x.id ? `<p>${task(x)} ${h(x.flag)} · ${link(x, 'posting')} · ${link(x, 'source')}</p><h2>History</h2>` : ''}${events.map(e => `<details><summary>${h(JSON.parse(e.after).stage)} · ${h(new Date(e.at).toLocaleString())}</summary><pre>${h(JSON.stringify(JSON.parse(e.after), null, 2))}</pre></details>`).join('')}`);
    $('form').onsubmit = async (e) => {
        e.preventDefault();
        try {
            const o = Object.fromEntries(new FormData(e.target));
            o.tasks = JSON.stringify(Array.from(document.querySelectorAll('[data-task]'), row => {
                const [title,date,done] = row.querySelectorAll('input');
                return { title:title.value, date:date.value, done:done.checked };
            }));
            if (x.id) {
                o.id = x.id;
                o.rev = x.rev;
            }
            else if ((await api('check', { rows: [o] }))[0].some(m => m.rank >= 2) && !confirm('Possible match. Save as a separate application?'))
                return;
            await save(o);
        }
        catch (e) {
            error(e);
        }
    };
}
async function preview(p) {
    const r = await api('batch', p);
    pending = { ...p, apply: r.token };
    modal('Review import', `<p>${r.total} rows · ${r.add} new · ${r.total - r.add} skipped · ${r.possible} possible matches · ${r.missingApplied} without applied dates</p><pre>${h(JSON.stringify(r.stages, null, 2))}</pre>${r.sheet ? `<p>${h(r.sheet)} · header ${r.header} · ${h(r.columns.join(', '))}</p><details><summary>Adjust columns</summary>${r.headers.map(col => `<label>${h(col.label)}<select data-column="${col.column}"><option value="">Ignore</option>${Object.entries(data.fields).map(([key,title]) => `<option value="${key}" ${key === col.target ? 'selected' : ''}>${h(title)}</option>`).join('')}</select></label>`).join('')}${btn('remap','Refresh preview')}</details><p>Unmapped columns · ${h(r.extra.join(', ') || 'None')}</p><pre>${h(JSON.stringify(r.warnings))}</pre>` : ''}${r.add ? btn('apply', 'Import ' + r.add + ' records', '', 'primary') : ''}${r.rows.map(({ x, hits, skip }) => `<details class="item"><summary>${skip ? 'Skip' : 'Add'} · ${h(x.company)} · ${h(x.role)} · ${h(x.stage)} ${h(hits[0]?.why)}</summary><pre>${h(JSON.stringify({ x, hits }, null, 2))}</pre></details>`).join('')}`);
}
async function act(a, id) {
    const x = find(id);
    switch (a) {
        case 'density': return document.body.classList.toggle('compact');
        case 'page': return go(+id);
        case 'filter': return go(1, id === 'Tracked' ? '' : id);
        case 'today':
            dirty = true;
            $('[name=stage]').value = 'Applied';
            $('[name=applied]').value = data.today;
            return;
        case 'newTask':
            dirty = true;
            $('#tasks').insertAdjacentHTML('beforeend', taskEditor());
            return;
        case 'finish': {
            const [key,index] = id.split(':');
            const record = find(key);
            const tasks = JSON.parse(record.tasks);
            tasks[index].done = true;
            return save({ id:key, rev:record.rev, tasks:JSON.stringify(tasks) });
        }
        case 'clear': return go(page);
        case 'remember': {
            const name = prompt('Name this view')?.trim();
            if (!name || (data.views.some(v => v.name === name) && !confirm('Replace saved view?'))) return;
            await api('view', { name, page, filter, sort, q: $('#search').value });
            return refresh();
        }
        case 'forget':
            if (!confirm('Remove this saved view?')) return;
            await api('view', { name: data.views[id].name, remove: true });
            return refresh();
        case 'recall': {
            const saved = JSON.parse(data.views[id].settings);
            page = saved.page;
            sort = saved.sort;
            filter = saved.filter;
            limit = 60;
            $('#search').value = saved.q;
            return draw();
        }
        case 'more':
            limit += 60;
            return draw();
        case 'close':
            if (!dirty || confirm('Discard unsaved changes?'))
                dialog.close();
            return;
        case 'open': return edit(x);
        case 'add': return edit();
        case 'archive':
            if (dirty && !confirm('Discard unsaved changes?'))
                return;
            return save({ id, rev: x.rev, archived: x.archived ? '' : 'yes' });
        case 'undo':
            if (dirty && !confirm('Discard unsaved changes?'))
                return;
            await api('undo', { id, rev: x.rev });
            dialog.close();
            return refresh();
        case 'done': return save({ id, rev: x.rev, next: '', review: '', stage: x.stage === 'Assessment' ? 'Assessment done' : x.stage });
        case 'backup': return toast('Created ' + await api('backup'));
        case 'batch':
        case 'check': return modal(a === 'check' ? 'Check before applying' : 'Add batch', `<p>For a history check, use ID:001 to search across employers. One URL or one tab-separated row per line. Paste columns in order starting with employer, position, job ID, posting URL, location and stage.</p><textarea aria-label="Rows"></textarea>${btn(a === 'batch' ? 'preview' : 'match', a === 'batch' ? 'Preview' : 'Check history')}<div id="results"></div>`);
        case 'preview':
        case 'match': {
            const rows = $('textarea').value.split(/\r?\n/).filter(t => t.trim()).map(line => {
                if (a === 'match' && /^id:/i.test(line)) return { job: line.slice(3).trim() };
                if (/^https?:\/\/\S+$/i.test(line))
                    return { postingUrl: line, role: 'Link' };
                const [company, role, job, postingUrl, location, stage] = line.split('\t');
                return { company, role, job, postingUrl, location, stage };
            });
            if (a === 'preview')
                return preview({ rows });
            const groups = await api('check', { rows });
            $('#results').innerHTML = groups.map((g, i) => `<h2>${h(rows[i].company || rows[i].postingUrl || rows[i].job)} · ${['No match', 'Same employer, different role', 'Possible match', g[0]?.applied || ['Applied','Assessment','Assessment done','Assessment expired','Screening','Interview','Offer','Accepted','Rejected','Withdrawn'].includes(g[0]?.stage) ? 'Previously applied' : g[0]?.stage === 'Saved' ? 'Previously saved' : 'Possible match'][g[0]?.rank || 0]}</h2>${g.map(m => `<div class="item">${open(m)} · ${h(m.role)} · ${h(m.stage)} · ${h(m.location)} · ${h(m.applied)} · ${h(m.why)} ${link(find(m.id), 'source')} ${find(m.id).archived ? '· Archived' : ''}</div>`).join('')}`).join('');
            return;
        }
        case 'remap': {
            const mapping = Object.fromEntries(Array.from(document.querySelectorAll('select[data-column]'), el => [el.getAttribute('data-column'), /** @type {HTMLSelectElement} */ (el).value]));
            return preview({xlsx:pending.xlsx, mapping});
        }
        case 'apply':
            if (!confirm('Add the previewed records? Possible matches will remain separate.')) return;
            await api('batch', pending);
            dialog.close();
            go(1);
            await refresh();
            return toast('Import complete');
        case 'export': {
            const b = await api('export', id ? { ids: filtered().map(x => x.id) } : {});
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([Uint8Array.from(atob(b), c => c.charCodeAt(0))]));
            a.download = 'Applications.xlsx';
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        }
    }
}
document.onclick = e => { const b = (e.target instanceof Element ? e.target : null)?.closest('[data-act]'); if (b instanceof HTMLElement) {
    e.preventDefault();
    if (b.dataset.act === 'removeTask') {
        dirty = true;
        b.closest('[data-task]').remove();
        return;
    }
    act(b.dataset.act, b.dataset.id).catch(error);
} };
$('#collapse').onclick = () => document.body.classList.toggle('small');
$('#search').oninput = () => { if (![1,2,5].includes(page)) page = 1; limit = 60; draw(); };
document.onkeydown = e => { if ((e.metaKey || e.ctrlKey) && e.key === 'k' && !dialog.open) {
    e.preventDefault();
    $('#search').focus();
} };
document.onchange = async ({ target: t }) => {
    try {
        if (!(t instanceof HTMLInputElement || t instanceof HTMLSelectElement)) return;
        if (t instanceof HTMLInputElement && t.id === 'file' && t.files.length) {
            const reader = new FileReader();
            reader.onload = () => preview({ xlsx: String(reader.result).split(',')[1] }).catch(error);
            reader.onerror = () => toast('Could not read workbook');
            reader.readAsDataURL(t.files[0]);
            t.value = '';
        }
        else if (t.dataset.column) {
            const apply = $('[data-act=apply]');
            if (apply) apply.disabled = true;
            $('#notice').textContent = 'Refresh preview to use these columns.';
        }
        else if (t.dataset.record) {
            const x = find(t.dataset.record);
            await save({ id: x.id, rev: x.rev, stage: t.value });
        }
        else if (t.id === 'filter') {
            filter = t.value;
            limit = 60;
            draw();
        }
        else if (t.id === 'sort') {
            sort = t.value;
            draw();
        }
    }
    catch (e) {
        draw();
        error(e);
    }
};
document.ondragstart = e => drag = (e.target instanceof Element ? e.target : null)?.closest('[data-card]')?.getAttribute('data-card');
document.ondragover = e => { if (drag)
    e.preventDefault(); };
document.ondrop = e => { const stage = (e.target instanceof Element ? e.target : null)?.closest('[data-stage]')?.getAttribute('data-stage'); if (stage && drag)
    save({ id: drag, rev: find(drag).rev, stage }).catch(error); };
document.ondragend = () => drag = null;
await refresh().catch(() => {
    view.innerHTML = '<h1>Unable to load Rolebook</h1><p>Check that the local server is running, then reload.</p>';
});
setInterval(() => { if (data && !dialog.open && data.today !== new Date().toLocaleDateString('sv-SE'))
    refresh().catch(error); }, 30000);
