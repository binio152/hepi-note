// Generated from Hepi Habit shared TypeScript model. Do not hand-edit.
import { validDate, addDays, addHabit, changeHabit, record, setArchive, setPause, setTrash, purgeHabit } from './model.js';
const idPattern = /^[A-Za-z0-9_-]{1,80}$/;
function plain(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
function allow(x, keys) { return Object.keys(x).every(k => keys.includes(k)); }
export function validOperation(x) {
    if (!plain(x) || typeof x.id !== 'string' || !idPattern.test(x.id) || typeof x.opId !== 'string' || !idPattern.test(x.opId) || !validDate(x.asOf))
        return false;
    const common = ['kind', 'id', 'opId', 'asOf'];
    if (x.kind === 'record')
        return allow(x, [...common, 'day', 'value', 'skipped']) && validDate(x.day) && Number.isSafeInteger(x.value) && typeof x.value === 'number' && x.value >= 0 && (x.skipped === undefined || typeof x.skipped === 'boolean');
    if (x.kind === 'pause' || x.kind === 'archive' || x.kind === 'trash')
        return allow(x, [...common, 'enabled']) && typeof x.enabled === 'boolean';
    if (x.kind === 'purge')
        return allow(x, common);
    if (x.kind === 'create' || x.kind === 'edit') {
        const d = x.draft;
        return allow(x, [...common, 'draft']) && plain(d) && allow(d, ['name', 'icon', 'type', 'target', 'days', 'unit', 'start', 'schedule', 'weeklyTarget', 'group']) && typeof d.name === 'string' && typeof d.icon === 'string' && typeof d.type === 'string' && Number.isSafeInteger(d.target) && Array.isArray(d.days) && d.days.length <= 7 && typeof d.unit === 'string' && validDate(d.start) && (d.schedule === undefined || d.schedule === 'fixed' || d.schedule === 'weekly-days' || d.schedule === 'weekly-total') && (d.weeklyTarget === undefined || Number.isSafeInteger(d.weeklyTarget) && typeof d.weeklyTarget === 'number' && d.weeklyTarget >= 1 && d.weeklyTarget <= 7) && (d.group === undefined || typeof d.group === 'string' && d.group.trim().length <= 40);
    }
    return false;
}
export function applyOperation(s, op, serverToday) {
    if (!validOperation(op))
        throw new Error('Thao tác không hợp lệ.');
    if (serverToday && (op.asOf > serverToday || op.asOf < addDays(serverToday, -366)))
        throw new Error('Ngày thao tác không hợp lệ hoặc quá 366 ngày chưa đồng bộ.');
    switch (op.kind) {
        case 'create': return addHabit(s, op.draft, op.id, op.asOf);
        case 'edit': return changeHabit(s, op.id, op.draft, op.asOf);
        case 'record': return record(s, op.id, op.day, op.asOf, op.value, op.skipped ?? false);
        case 'pause': return setPause(s, op.id, op.enabled, op.asOf);
        case 'archive': return setArchive(s, op.id, op.enabled, op.asOf);
        case 'trash': return setTrash(s, op.id, op.enabled, op.asOf);
        case 'purge': return purgeHabit(s, op.id);
    }
}
export function replay(base, queue) { return queue.reduce((s, op) => applyOperation(s, op), base); }
