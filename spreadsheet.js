import X from '@e965/xlsx';
import { keys, fields, stages, lower } from './fields.js';
import { ok as requireOK } from 'node:assert';
export function workbook(buf, mapping = {}) {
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
            const map = [], extra = [], headers = [];
            for (const [c, cell] of row) {
                const label = lower(cell.v), k = keys.find(k => lower(fields[k]) === label) || Object.hasOwn(aliases, label) && aliases[label];
                const target = Object.hasOwn(mapping, c) ? mapping[c] : k;
                if (label) headers.push({ column:c, label:String(cell.v), target:target || '' });
                if (target) {
                    requireOK(keys.includes(target), 'Invalid mapping');
                    map.push([c, target]);
                }
                else if (label)
                    extra.push(label);
            }
            if (!headers.some(h => ['company','employer'].includes(lower(h.label)))) continue;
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
                    if (Object.keys(x).some(key => key !== 'updated'))
                        warnings.push([n + 1, 'No employer or position', x]);
                    continue;
                }
                if (!x.role || !x.company || !stages.includes(x.stage))
                    warnings.push([n + 1, 'Check incomplete row or stage']);
                records.push(x);
            }
            candidates.push({ sheet: name, header: i + 1, headers, columns: map.map(a => a[1]), extra, warnings, records });
            break;
        }
    }
    requireOK(candidates.length === 1, 'Choose a workbook with one Employer and Position table');
    return candidates[0];
}
export function exportFile(items) {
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
