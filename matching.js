import { lower } from './fields.js';
const submitted = row => Boolean(row.applied || !['Saved','Draft','Verify','Not interested'].includes(row.stage));
export function matchLabel(match) {
    if (!match) return 'No match found';
    if (match.rank === 1) return 'Same employer, different role';
    if (match.rank === 2) return 'Possible match — review details';
    if (match.stage === 'Not interested' && !match.applied) return 'Not interested — not submitted';
    return submitted(match) ? 'Previously applied' : 'Already tracked — not submitted';
}
function related(left, right) {
    const words = title => new Set(title.match(/[\p{L}\p{N}]+/gu));
    const a = words(left), b = words(right);
    const shared = [...a].filter(word => b.has(word)).length;
    return shared >= 2 && 2 * shared >= 0.7 * (a.size + b.size);
}
export function posting(x) {
    try {
        const u = new URL(x.postingUrl || x.posting), a = u.pathname.split('/').filter(Boolean), h = u.hostname.replace(/^www\./, '');
        const id = u.searchParams.get('gh_jid') || u.searchParams.get('jobId') || u.searchParams.get('jk');
        if (h === 'linkedin.com') {
            const number = u.searchParams.get('currentJobId') || u.pathname.match(/^\/jobs\/view\/(?:.*-)?(\d+)\/?$/)?.[1];
            if (number) return 'linkedin.com/' + number;
        }
        if (/(^|\.)(greenhouse\.io|ashbyhq\.com|lever\.co)$/.test(h) && a.length >= 2 && a[0] !== 'embed' && (a[1] !== 'jobs' || a[2]))
            return h.split('.').slice(-2).join('.') + '/' + a[0] + '/' + (id || a[a[1] === 'jobs' ? 2 : 1]);
        if (h.endsWith('.myworkdayjobs.com') && a.includes('job')) {
            const slug = a[a.indexOf('job') + 2] || a[a.indexOf('job') + 1];
            if (slug?.includes('_')) return h + '/' + slug.split('_').at(-1);
        }
        return h + u.pathname.replace(/\/(apply)?\/?$/, '') + Array.from(u.searchParams).filter(([k]) => !/^utm_|^gh_src$|^ref$|^source$/.test(k)).sort().map(pair => JSON.stringify(pair)).join('');
    }
    catch {
        return '';
    }
}
export function matches(x, all) {
    const url = posting(x), c = lower(x.company), r = lower(x.role);
    return all.flatMap(y => {
        if (x.id && x.id === y.id)
            return [];
        const same = c && c === lower(y.company), job = same && lower(x.job) && lower(x.job) === lower(y.job);
        const exact = job || url && url === posting(y);
        const similar = same && r && r === lower(y.role);
        const suggestion = same && r && related(r, lower(y.role));
        const unscoped = !c && lower(x.job) && lower(x.job) === lower(y.job);
        const why = exact ? (job ? 'Employer and ID' : 'Posting link') : unscoped ? 'ID only · verify employer' : similar ? 'Employer and position' : suggestion ? 'Similar title' : same ? 'Repeat employer' : '';
        return why ? [{ id: y.id, company: y.company, role: y.role, stage: y.stage, location: y.location, applied: y.applied, why, rank: exact ? 3 : similar || suggestion || unscoped ? 2 : 1 }] : [];
    }).sort((a, b) => b.rank - a.rank || Number(submitted(b)) - Number(submitted(a)));
}
