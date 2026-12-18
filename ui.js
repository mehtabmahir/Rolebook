import { workflowItems, needsAttention, reviewStatus } from './workflow.js';
import { matchLabel } from './matching.js';
const $ = s => document.querySelector(s), dialog = $('dialog'), view = $('section');
let dirty = false, checkVersion = 0;
dialog.oninput = () => {
    if ($('#history-check')) {
        checkVersion++;
        $('#results').innerHTML = '';
        $('#notice').textContent = '';
    } else dirty = true;
};
dialog.oncancel = e => { if (dirty && !confirm('Discard unsaved changes?'))
    e.preventDefault(); };
const pages = ['Overview', 'Applications', 'Board', 'Actions', 'Insights', 'Archive', 'Data & backup'];
const icons = [
    'M3 10 12 3l9 7v11h-7v-7h-4v7H3Z',
    'M8 5h13M8 12h13M8 19h13M3 5h1M3 12h1M3 19h1',
    'M3 4h18v16H3ZM9 4v16M15 4v16',
    'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2',
    'M4 20V10M12 20V4M20 20v-7M2 20h20',
    'M2 4h20v5H2ZM4 9v11h16V9M9 13h6',
    'M3 6c0-5 18-5 18 0s-18 5-18 0v12c0 5 18 5 18 0V6M3 12c0 5 18 5 18 0'
];
let data, page = 1, filter = '', month = '', limit = 60, sort = 'applied', pending, drag;
const monthLimits = new Map(), collapsedMonths = new Set();
const sortLabels = { applied: 'Applied date', updated: 'Last updated', review: 'Review date', company: 'Employer A–Z' };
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
function toast(msg, undoKey = '') {
    const o = $('output');
    o.textContent = msg;
    if (undoKey) o.insertAdjacentHTML('beforeend', btn('undoDismiss', 'Undo', undoKey));
    o.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => o.hidden = true, undoKey ? 8000 : 4000);
}
function error(e) { if (dialog.open)
    $('#notice').textContent = e.message;
else
    toast(e.message); }
function modal(t, s) { dirty = false; checkVersion++; dialog.innerHTML = `<div class="row"><h2>${h(t)}</h2>${btn('close', 'Close')}</div><p id="notice" role="alert"></p>${s}`; if (!dialog.open)
    dialog.showModal(); dialog.scrollTop = 0; }
const task = x => reviewStatus(x, data.today);
const due = x => workflowItems([x], data.today).some(needsAttention);
function attentionText(x) {
    const queue = workflowItems([x], data.today), count = queue.filter(needsAttention).length;
    return count ? `${count} action${count === 1 ? '' : 's'} need${count === 1 ? 's' : ''} attention` : queue.length ? 'Upcoming' : '';
}
const tests = ['Assessment', 'Assessment done', 'Assessment expired'];
const canApply = x => x && !x.archived && !x.applied && ['Saved', 'Verify', 'Draft'].includes(x.stage);
const dismissButton = x => canApply(x) ? btn('dismiss', 'Not interested', x.id) : '';
const leadButtons = x => canApply(x) ? btn('markApplied', 'Applied today', x.id, 'primary') + dismissButton(x) : '';
// Dismissal is an archive action, not a drop target for submitted applications.
const selectableStages = () => data.stages.filter(stage => stage !== 'Not interested');
function select(x) { return `<select aria-label="Stage for ${h(x.company)} · ${h(x.role)}" data-status="${h(x.stage)}" data-record="${x.id}">${opt([...new Set([...selectableStages(), x.stage])], x.stage)}</select>`; }
const open = x => btn('open', x.company || x.role, x.id, 'link');
const link = (x, k, label = '') => x[k + 'Url'] ? `<a href="${h(x[k + 'Url'])}" title="${h(x[k] || k)}" target="_blank" rel="noopener noreferrer">${h(label || x[k] || k)}</a>` : h(x[k]);
function links(x, short = false) {
    const email = /^https:\/\/mail\.google\.com\//i.test(x.sourceUrl);
    const items = [];
    if (x.postingUrl || (short && x.posting)) items.push(link(x, 'posting', short ? 'Posting ↗' : 'Open job posting ↗'));
    if (x.sourceUrl && x.sourceUrl !== x.postingUrl) {
        const label = email ? (short ? 'Email ↗' : 'Open email ↗') : (short ? 'Source ↗' : 'View source ↗');
        items.push(link(x, 'source', label));
    } else if (short && !x.sourceUrl && x.source) items.push(h(x.source));
    return items.join(short ? '<br>' : ' ');
}
const recordCount = n => `${n} record${n === 1 ? '' : 's'}`;
const appliedMonth = x => x.applied ? x.applied.slice(0, 7) : 'undated';
const monthOrder = (a, b) => a === b ? 0 : a === 'undated' ? 1 : b === 'undated' ? -1 : b.localeCompare(a);
const monthLabel = key => key === 'undated' ? 'No application date' : new Date(key + '-01T12:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
function monthOptions() {
    const months = [...new Set(data.a.filter(x => Boolean(x.archived) === (page === 5)).map(appliedMonth))];
    if (month && !months.includes(month)) months.push(month);
    return `<option value="">All months</option>` + months.sort(monthOrder).map(key => `<option value="${h(key)}" ${key === month ? 'selected' : ''}>${h(monthLabel(key))}</option>`).join('');
}
function table(a, grouped = false) {
    const headings = ['Application', 'Stage & date applied', 'Location & pay', 'Next action', 'Links'];
    const rows = records => records.map(x => {
        const attention = attentionText(x);
        return `<tr class="record">
        <td>${open(x)}${x.company ? '<div>' + h(x.role) + '</div>' : ''}<small>${h(x.job)}</small><small class="warn">${h(x.flag)}</small></td>
        <td>${select(x)}${leadButtons(x)}<small>${x.applied ? 'Applied ' + h(x.applied) : ''}</small></td>
        <td>${h(x.location)}${x.pay ? '<div class="pay">' + h(x.pay) + '</div>' : ''}</td>
        <td>${x.next || x.review || attention ? `<small class="warn">${attention}</small>${h(x.next)}<small>${h(x.review)}</small>` : ''}</td>
        <td>${links(x, true)}</td></tr>`;
    }).join('');
    let body;
    if (grouped) {
        const groups = new Map();
        for (const x of a) {
            const key = appliedMonth(x);
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(x);
        }
        body = [...groups].sort(([a], [b]) => monthOrder(a, b)).map(([key, records]) => {
            const label = monthLabel(key), shown = records.slice(0, monthLimits.get(key) || 60);
            const expanded = !collapsedMonths.has(key), hasMore = shown.length < records.length;
            const heading = `<button data-act="toggleMonth" data-id="${h(key)}" aria-expanded="${expanded}">${h(label)} <small>${recordCount(records.length)}${expanded && hasMore ? ' · Showing ' + shown.length : ''}</small></button>`;
            return `<tbody aria-label="${h(label)}"><tr class="month-heading"><th scope="rowgroup" colspan="${headings.length}">${heading}</th></tr>${expanded ? rows(shown) : ''}${expanded && hasMore ? `<tr><td colspan="${headings.length}">${btn('moreMonth', 'Show more in ' + label, key)}</td></tr>` : ''}</tbody>`;
        }).join('');
    } else body = `<tbody>${rows(a.slice(0, limit))}</tbody>`;
    return `<div class="scroll"><table><thead><tr>${headings.map(k => '<th scope="col">' + k + '</th>').join('')}</tr></thead>${body}</table></div>${grouped ? '' : more(a)}`;
}
const more = a => a.length > limit ? btn('more', 'Show more') : '';
function filtered() {
    const q = $('#search').value.toLowerCase().trim();
    const rows = data.a.filter(x => Boolean(x.archived) === (page === 5) && (!month || appliedMonth(x) === month) && (!q || x.search.includes(q)) && (!filter || ['Review due', 'Needs attention'].includes(filter) && due(x) || filter === 'Assessments' && tests.includes(x.stage) || filter === x.stage || filter === 'Possible matches' && x.flag === 'Possible match'));
    if (sort === 'company') return rows.sort((a, b) => a.company.localeCompare(b.company));
    if (sort === 'review') return rows.sort((a, b) => (a.review || '9999').localeCompare(b.review || '9999'));
    return rows.sort((a, b) => b[sort].localeCompare(a[sort]));
}
function counts(a, k) { const m = new Map(); for (const x of a)
    m.set(x[k] || 'Unknown', (m.get(x[k] || 'Unknown') || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); }
function panel(title, s) { return `<div class="panel"><h2>${h(title)}</h2>${s || '<p>Nothing here yet</p>'}</div>`; }
function bars(a, k) { return counts(a, k).slice(0, 10).map(([t, n]) => `<div class="item">${h(t)} · ${n}<progress value="${n}" max="${a.length}"></progress></div>`).join(''); }
function actions(items) {
    return items.map(item => {
        const x = find(item.recordId);
        const action = item.kind === 'task' ? btn('finish', 'Complete task', x.id + ':' + item.taskIndex) :
            item.kind === 'lead' ? btn('open', 'Review job', x.id) : btn('done', 'Complete reminder', x.id);
        const kind = item.kind === 'task' ? 'Additional task' : item.kind === 'lead' ? 'Job to review' : 'Application reminder';
        return `<div class="item" data-workflow="${h(x.id + ':' + item.taskIndex)}">
            <div class="due"><span data-due="${h(item.status)}">${h(item.status)}${item.date ? ' · ' + h(item.date) : ''}</span> ${kind}</div>
            <strong>${h(item.title)}</strong>
            <div>${open(x)}${x.company ? ' · ' + h(x.role) : ''}</div>
            <div class="metadata">Location: ${h(x.location || 'Not recorded')}<br>Listed pay: ${h(x.pay || 'Not recorded')}</div>
            <div class="row">${item.kind === 'lead' ? '' : btn('open', 'View application', x.id)}${links(x)}${action}${item.kind === 'task' ? '' : leadButtons(x)}</div>
        </div>`;
    }).join('');
}
function taskEditor(t = { title: '', date: '', done: false }) {
    return `<div class="row" data-task><input aria-label="Task" required maxlength="300" value="${h(t.title)}"><input aria-label="Due date" type="date" value="${h(t.date)}"><label>Done <input type="checkbox" ${t.done ? 'checked' : ''}></label>${btn('removeTask','Remove')}</div>`;
}
function draw() {
    $('nav').innerHTML = pages.map((p, i) => `<button title="${p}" aria-label="${p}" ${page === i ? 'aria-current="page"' : ''} data-act="page" data-id="${i}">
        <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${icons[i]}"/></svg>
        <span>${p}</span></button>`).join('');
    const a = filtered(), stages = [...new Set([...data.stages, ...data.a.map(x => x.stage)])]
        .filter(stage => page === 5 || stage !== 'Not interested');
    const queue = workflowItems(a, data.today), attention = queue.filter(needsAttention), upcoming = queue.filter(item => !needsAttention(item));
    let s = `<h1>${pages[page]} ${data.demo ? '· Demo' : ''}</h1>`;
    if (page === 0) {
        const stageCount = stage => a.filter(x => x.stage === stage).length;
        const cards = [
            ['Needs attention', attention.length, 'page', '3'],
            ['Tracked', a.length, 'filter', 'Tracked'],
            ['Applied', stageCount('Applied'), 'filter', 'Applied'],
            ['Rejected', stageCount('Rejected'), 'filter', 'Rejected'],
            ['Pending assessments', stageCount('Assessment'), 'filter', 'Assessment']
        ];
        s += '<div class="cards overview-counts">' + cards.map(([label, count, action, id]) => `<button data-act="${action}" data-id="${id}">${label}<strong>${count}</strong></button>`).join('') + '</div>';
        if (!a.length)
            s += panel('Start your tracker', btn('page', 'Import Excel', '6') + ' ' + btn('add', 'Add a role') + '<p>For fictional data run npm run dev in another terminal.</p>');
        else {
            const dueNow = (actions(attention.slice(0, 4)) || '<p>You’re all caught up.</p>') +
                (attention.length > 4 ? `<p>Showing 4 of ${attention.length} actions.</p>` : '') + btn('page', 'View all actions', '3', 'link');
            const next = actions(upcoming.slice(0, 2)) + (upcoming.length > 2 ? btn('page', 'View all actions', '3', 'link') : '');
            const pipeline = tests.map(k => `<div class="item summary-row">${btn('filter', k, k, 'link')}<strong>${stageCount(k)}</strong></div>`).join('');
            const changes = [...new Set(data.recent.map(e => e.id))].map(find).filter(Boolean).map(x =>
                `<div class="item">${open(x)} · ${h(x.stage)}<div class="metadata">${h(x.role)}</div></div>`).join('');
            const recent = a.filter(x => x.applied).slice(0, 6);
            s += `<div class="grid overview">
                ${panel('Needs attention · ' + attention.length, dueNow)}
                <div>${panel('Upcoming · ' + upcoming.length, next)}${panel('Assessment pipeline', pipeline)}${panel('Recently updated', changes)}</div>
            </div>${recent.length ? '<h2>Recent applications</h2>' + table(recent) : ''}`;
        }
    }
    else if ([1, 2, 5].includes(page)) {
        const sorting = Object.entries(sortLabels).map(([key, label]) => `<option value="${key}" ${key === sort ? 'selected' : ''}>${label}</option>`).join('');
        s += `<div class="row tools">
            <select id="filter" aria-label="Filter by stage">${opt(['', 'Needs attention', ...(filter === 'Review due' ? ['Review due'] : []), 'Assessments', 'Possible matches', ...stages], filter)}</select>
            <select id="month" aria-label="Applied month">${monthOptions()}</select>
            <select id="sort" aria-label="Sort by">${sorting}</select>${btn('clear','Clear', '', 'link')}
            <span>${recordCount(a.length)}</span>
        </div><div class="row tools view-actions">
            ${page === 2 ? '' : btn('density', 'Toggle density')}${btn('remember','Save view')}${btn('export', 'Export view', 'view')}${btn('batch', 'Add batch')}
            ${page === 2 ? '' : '<span class="hint">Sorted within each month</span>'}
        </div>`;
        if (data.views.length)
            s += '<div class="row">Saved views ' + data.views.map(({name},i) => btn('recall',name,i) + btn('forget','Remove ' + name,i,'link')).join(' ') + '</div>';
        if (!a.length)
            s += panel('No results', 'Try another filter or add an application.');
        else if (page !== 2)
            s += table(a, true);
        else {
            // Keep all drop targets, but bring matching columns into view first.
            if (filter || month || $('#search').value.trim()) {
                const visible = new Set(a.map(x => x.stage));
                stages.sort((left, right) => Number(visible.has(right)) - Number(visible.has(left)));
            }
            s += '<div class="board">' + stages.map(k => {
                const group = a.filter(x => x.stage === k);
                return `<details open data-stage="${h(k)}"><summary>${h(k)} · ${group.length}</summary>${group.slice(0, limit).map(x => `<article draggable="true" data-card="${x.id}">${open(x)}<p>${h(x.role)}</p>${select(x)}${leadButtons(x)}</article>`).join('')}${more(group)}</details>`;
            }).join('') + '</div>';
        }
    }
    else if (page === 3)
        s += `<p>Needs attention includes job reviews, reminders and unfinished tasks due now or missing a date. Upcoming work is listed separately. Saved and Verify jobs stay queued until you schedule a review, change their stage or archive them. Not interested moves a job to Archive without counting it as an application.</p>` +
            panel('Needs attention · ' + attention.length, actions(attention.slice(0, limit)) + more(attention)) +
            panel('Upcoming · ' + upcoming.length, actions(upcoming.slice(0, limit)) + more(upcoming));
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
let lastState = '';
async function refresh(force = true) {
    const next = await api('list'), signature = JSON.stringify(next);
    if (!force && signature === lastState) return;
    lastState = signature;
    data = next;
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
function resetGroups() {
    limit = 60;
    monthLimits.clear();
    collapsedMonths.clear();
}
function go(n, f = '') {
    page = n;
    filter = f;
    month = '';
    sort = 'applied';
    resetGroups();
    $('#search').value = '';
    draw();
    globalThis.scrollTo?.(0, 0);
}
const find = id => data.a.find(x => x.id === id);
async function save(x, message = 'Saved', undoKey = '') {
    const scroll = $('.scroll') || $('.board');
    const position = [scroll?.scrollLeft || 0, scroll?.scrollTop || 0];
    await api('save', x);
    dialog.close();
    await refresh();
    ($('.scroll') || $('.board'))?.scrollTo(...position);
    toast(message, undoKey);
}
async function edit(x = {}) {
    const events = x.id ? await api('history', { id: x.id }) : [];
    modal(x.id ? 'Application details' : 'Add application', `<form><div class="grid">${Object.entries(data.fields).filter(([k]) => !['archived', 'updated', 'flags', 'recordKey', 'tasks'].includes(k)).map(([k, t]) => {
        const v = h(x[k]);
        return `<label class="${k === 'notes' ? 'wide' : ''}">${t}${k === 'notes' ? `<textarea name="notes">${v}</textarea>` : k === 'stage' ? `<select name="stage">${opt([...new Set([...selectableStages(), x.stage || 'Saved'])], x.stage)}</select>` : `<input name="${k}" type="${['applied', 'review'].includes(k) ? 'date' : 'text'}" value="${v}">`}</label>`;
    }).join('')}</div><h2>Additional tasks</h2><div id="tasks">${JSON.parse(x.tasks || '[]').map(taskEditor).join('')}</div><div class="row">${btn('newTask','Add task')} ${btn('today','Applied today')}${dismissButton(x)}</div><div class="row"><button class="primary">Save application</button>${x.id ? btn('archive', x.archived ? 'Restore' : 'Archive', x.id) + btn('undo', 'Undo last edit', x.id) : ''}</div></form>${x.id ? `<p>${task(x)} ${h(x.flag)} · ${link(x, 'posting')} · ${link(x, 'source')}</p><h2>History</h2>` : ''}${events.map(e => `<details><summary>${h(JSON.parse(e.after).stage)} · ${h(new Date(e.at).toLocaleString())}</summary><pre>${h(JSON.stringify(JSON.parse(e.after), null, 2))}</pre></details>`).join('')}`);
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
async function checkJobs(rows) {
    if (!rows.length) throw Error('Enter a job URL, employer or job ID to search your history.');
    const version = ++checkVersion;
    $('#results').innerHTML = '<p role="status">Checking your history…</p>';
    const groups = await api('check', { rows });
    if (version !== checkVersion || !dialog.open) return;
    $('#results').innerHTML = `<p role="status">Checked ${rows.length} job${rows.length === 1 ? '' : 's'} against your full history, including archived applications. Nothing was added or changed.</p>` + groups.map((group, i) =>
        `<section class="match-result"><h3>${h(rows[i].company || rows[i].postingUrl || 'Job ID: ' + rows[i].job)}</h3><p class="match-verdict">${h(matchLabel(group[0]))}</p>${!group.length ? '<p>No record matched these details. This is not a guarantee you have never applied: try the employer, position or job ID too.</p>' : group.map(m => `<div class="item"><strong>${h(matchLabel(m))}</strong><br>${open(m)} · ${h(m.role)}<p>Stage: ${h(m.stage)} · Applied: ${h(m.applied || 'Not recorded')}${find(m.id).archived ? ' · Archived' : ''}<br>Matched by: ${h(m.why)}${m.location ? ' · ' + h(m.location) : ''}</p>${link(find(m.id), 'posting')} ${link(find(m.id), 'source')}</div>`).join('')}</section>`).join('');
    $('#notice').textContent = '';
}
async function act(a, id) {
    const x = find(id);
    switch (a) {
        case 'density': return document.body.classList.toggle('compact');
        case 'page': return go(+id);
        case 'filter': return go(1, id === 'Tracked' ? '' : id);
        case 'dismiss':
            if (!canApply(x) || (dialog.open && dirty && !confirm('Discard unsaved changes and archive this job?'))) return;
            return save({ id, rev: x.rev, stage: 'Not interested' },
                `${x.company || x.role} moved to Archive`, `${id}:${x.rev + 1}`);
        case 'undoDismiss': {
            const [key, rev] = id.split(':');
            await api('undo', { id: key, rev: Number(rev) });
            await refresh();
            return toast('Job restored');
        }
        case 'markApplied':
            if (!canApply(x)) return;
            return save({ id, rev: x.rev, stage: 'Applied', applied: new Date().toLocaleDateString('sv-SE'), next: '', review: '' },
                `${x.company} marked as applied today`);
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
            await api('view', { name, page, filter, month, sort, q: $('#search').value });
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
            month = saved.month || '';
            resetGroups();
            $('#search').value = saved.q;
            return draw();
        }
        case 'toggleMonth':
        case 'moreMonth': {
            const scroll = $('.scroll'), position = [scroll?.scrollLeft || 0, scroll?.scrollTop || 0];
            if (a === 'moreMonth') monthLimits.set(id, (monthLimits.get(id) || 60) + 60);
            else if (collapsedMonths.has(id)) collapsedMonths.delete(id);
            else collapsedMonths.add(id);
            draw();
            $('.scroll')?.scrollTo(...position);
            if (a === 'toggleMonth') $(`[data-act=toggleMonth][data-id="${id}"]`)?.focus?.({ preventScroll: true });
            return;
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
            if (x.archived && x.stage === 'Not interested')
                return save({ id, rev: x.rev, archived: '', stage: 'Saved' }, 'Job restored to the review queue');
            return save({ id, rev: x.rev, archived: x.archived ? '' : 'yes' });
        case 'undo':
            if (dirty && !confirm('Discard unsaved changes?'))
                return;
            await api('undo', { id, rev: x.rev });
            dialog.close();
            return refresh();
        case 'done': return save({ id, rev: x.rev, next: '', review: '', stage: x.stage === 'Assessment' ? 'Assessment done' : x.stage });
        case 'backup': return toast('Created ' + await api('backup'));
        case 'check': {
            modal('Check before applying', `<p>Have I already applied to this job? Search by posting URL, employer and position, or employer and job ID. This checks all history, including archives, without adding or changing records.</p><form id="history-check"><label>Job posting URL<input name="postingUrl" type="url" placeholder="https://jobs.example.com/position/123"></label><div class="grid"><label>Employer<input name="company" placeholder="Example Company"></label><label>Position<input name="role" placeholder="Software Engineer"></label></div><label>Job or requisition ID<input name="job" placeholder="For example, REQ-123"></label><p class="hint">Job IDs can repeat across employers. Include the employer when possible. A URL-only search does not fetch the job page or identify similar titles.</p><button class="primary">Search my history</button></form><details><summary>Check several job URLs</summary><label>Job URLs, one per line<textarea id="check-urls" placeholder="https://jobs.example.com/position/123&#10;https://jobs.example.com/position/456"></textarea></label>${btn('checkUrls', 'Check these URLs')}</details><details><summary>What do the results mean?</summary><p><strong>Previously applied:</strong> an exact posting or employer + job ID matches a submitted record.<br><strong>Already tracked:</strong> a saved lead, draft or job awaiting verification. <strong>Not interested:</strong> you passed on this job without applying.<br><strong>Possible match:</strong> similar details need your review.<br><strong>Same employer, different role:</strong> employer history alone does not prove a prior submission.<br><strong>No match found:</strong> try other details before deciding.</p></details><div id="results" aria-live="polite"></div>`);
            $('form').onsubmit = async e => {
                e.preventDefault();
                try {
                    const row = Object.fromEntries(Array.from(new FormData(e.target), ([k,v]) => [k, String(v).trim()]));
                    if (!row.postingUrl && !row.company && !row.job) throw Error('Enter a posting URL, employer or job ID. Add an employer when searching by position.');
                    await checkJobs([row]);
                } catch (e) { error(e); }
            };
            return;
        }
        case 'checkUrls': {
            const lines = $('#check-urls').value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
            if (lines.some(line => !/^https?:\/\/\S+$/i.test(line) || !URL.canParse(line))) throw Error('Enter a complete HTTP(S) job URL on each line.');
            return checkJobs(lines.map(postingUrl => ({postingUrl})));
        }
        case 'batch': return modal('Add batch', '<p>Add jobs from a spreadsheet-style list. Paste one job per line with tab-separated columns: Employer, Position, Job ID, Posting URL, Location, Stage. Use Saved for opportunities you have not submitted. You will review a preview before any records are added.</p><textarea aria-label="Rows" placeholder="Employer&#9;Position&#9;Job ID&#9;Posting URL&#9;Location&#9;Saved"></textarea>' + btn('preview', 'Preview new records'));
        case 'preview': {
            const rows = $('textarea').value.split(/\r?\n/).filter(t => t.trim()).map(line => {
                if (/^https?:\/\/\S+$/i.test(line))
                    return { postingUrl: line, role: 'Link' };
                const [company, role, job, postingUrl, location, stage] = line.split('\t');
                return { company, role, job, postingUrl, location, stage };
            });
            return preview({ rows });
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
$('#search').oninput = () => { if (![1,2,5].includes(page)) page = 1; resetGroups(); draw(); };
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
            resetGroups();
            draw();
        }
        else if (t.id === 'month') {
            month = t.value;
            resetGroups();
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
setInterval(() => { if (data && !dialog.open && document.visibilityState !== 'hidden' && !(document.activeElement instanceof HTMLSelectElement))
    refresh(false).catch(error); }, 15000);
