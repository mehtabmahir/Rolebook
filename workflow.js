export const active = row => !['Rejected', 'Closed', 'Accepted', 'Withdrawn'].includes(row.stage);
export const needsAttention = item => item.status !== 'Upcoming';

export function reviewStatus(row, today) {
    if (row.archived || !active(row)) return '';
    if (row.review) return row.review < today ? 'Overdue' : row.review === today ? 'Today' : 'Upcoming';
    if (row.stage === 'Assessment') return 'Assessment without date';
    if (['Saved', 'Verify'].includes(row.stage)) return 'Needs review';
    return row.next ? 'Missing date' : '';
}

/** One queue for the overview, Actions, filters and assistant CLI. */
export function workflowItems(rows, today) {
    const items = [];
    for (const row of rows) {
        if (row.archived) continue;
        const status = reviewStatus(row, today);
        if (status) items.push({ recordId: row.id, kind: ['Saved', 'Verify'].includes(row.stage) ? 'lead' : 'review', taskIndex: -1,
            title: row.next || (row.stage === 'Saved' ? 'Review saved job' : row.stage === 'Verify' ? 'Verify opportunity' : row.stage === 'Assessment' ? 'Complete assessment' : 'Review application'), date: row.review || '', status });
        JSON.parse(row.tasks || '[]').forEach((task, taskIndex) => {
            if (!task.done) items.push({ recordId: row.id, kind: 'task', taskIndex, title: task.title, date: task.date,
                status: !task.date ? 'Missing date' : task.date < today ? 'Overdue' : task.date === today ? 'Today' : 'Upcoming' });
        });
    }
    return items.sort((a, b) => Number(needsAttention(b)) - Number(needsAttention(a)) ||
        (a.date || '9999').localeCompare(b.date || '9999') || a.title.localeCompare(b.title) || String(a.recordId).localeCompare(String(b.recordId)) || a.taskIndex - b.taskIndex);
}
