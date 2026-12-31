// Generated from Hepi Habit shared TypeScript model. Do not hand-edit.
export const iconKeys = ['book', 'water', 'walk', 'moon', 'sun', 'heart', 'leaf', 'target', 'coffee', 'pencil'];
export const ALL_DAYS = [1, 2, 3, 4, 5, 6, 0];
export const MAX_VALUE = 1_000_000;
export function localDate(timezone, date = new Date()) {
    const f = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
    const parts = Object.fromEntries(f.formatToParts(date).map(p => [p.type, p.value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
}
export function validDate(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s) || s < '0001-01-01')
        return false;
    const d = new Date(s + 'T00:00:00Z');
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
export function addDays(day, n) {
    if (!validDate(day) || !Number.isInteger(n))
        throw new Error('Ngày không hợp lệ.');
    const d = new Date(day + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
}
export function weekday(day) { return new Date(day + 'T00:00:00Z').getUTCDay(); }
export function weekStart(day) { return addDays(day, -((weekday(day) + 6) % 7)); }
export function key(id, day) { return id + '|' + day; }
export function emptyState(timezone = 'Asia/Ho_Chi_Minh') {
    localDate(timezone);
    return { schema: 1, timezone, rev: 0, habits: [], checkIns: {} };
}
function cleanName(v) { const name = v.trim(); if (!name || name.length > 60)
    throw new Error('Tên thói quen phải từ 1–60 ký tự.'); return name; }
export const scheduleOf = (r) => r?.schedule ?? 'fixed';
export function cleanGroup(v) {
    if (v === undefined)
        return undefined;
    if (typeof v !== 'string')
        throw new Error('Nhóm không hợp lệ.');
    const group = v.trim().normalize('NFC');
    if (group.length > 40 || /[\x00-\x1f\x7f]/.test(group))
        throw new Error('Tên nhóm tối đa 40 ký tự.');
    return group || undefined;
}
function cleanRule(d, from) {
    if (!validDate(from))
        throw new Error('Ngày không hợp lệ.');
    const schedule = scheduleOf(d);
    if (!['fixed', 'weekly-days', 'weekly-total'].includes(schedule))
        throw new Error('Lịch thực hiện không hợp lệ.');
    if (schedule === 'weekly-total' && d.type === 'check')
        throw new Error('Mục tiêu tích lũy chỉ dùng cho số lượng hoặc thời lượng.');
    if (schedule === 'weekly-days') {
        if (!Number.isSafeInteger(d.weeklyTarget) || d.weeklyTarget < 1 || d.weeklyTarget > 7)
            throw new Error('Chọn từ 1–7 ngày mỗi tuần.');
    }
    else if (d.weeklyTarget !== undefined)
        throw new Error('Lịch này không có mục tiêu số ngày mỗi tuần.');
    if (!Array.isArray(d.days) || d.days.some(x => !Number.isInteger(x) || x < 0 || x > 6))
        throw new Error('Ngày trong tuần không hợp lệ.');
    if (schedule === 'fixed' && !d.days.length)
        throw new Error('Chọn ít nhất một ngày trong tuần.');
    const days = schedule === 'fixed' ? ALL_DAYS.filter(x => d.days.includes(x)) : [...ALL_DAYS];
    const target = d.type === 'check' ? 1 : d.target;
    if (!Number.isSafeInteger(target) || target < 1 || target > MAX_VALUE)
        throw new Error('Mục tiêu phải là số nguyên dương (tối đa 1.000.000).');
    const unit = d.type === 'duration' ? 'phút' : d.type === 'count' ? d.unit.trim() : '';
    if (d.type === 'count' && (!unit || unit.length > 20))
        throw new Error('Nhập đơn vị từ 1–20 ký tự.');
    return { from, target, days, unit, paused: false, ...(schedule === 'fixed' ? {} : { schedule }), ...(schedule === 'weekly-days' ? { weeklyTarget: d.weeklyTarget } : {}) };
}
function sameGoal(a, b) { return !!a && a.target === b.target && a.unit === b.unit && a.days.join(',') === b.days.join(',') && scheduleOf(a) === scheduleOf(b) && a.weeklyTarget === b.weeklyTarget; }
export function nextRuleDate(h, d, today) {
    if (h.start > today)
        return h.start;
    const previous = ruleAt(h, today), latest = h.rules.at(-1);
    const requested = d.schedule ?? scheduleOf(latest);
    const involvesWeek = requested !== 'fixed' || scheduleOf(previous) !== 'fixed' || scheduleOf(latest) !== 'fixed';
    return involvesWeek ? addDays(weekStart(today), 7) : addDays(today, 1);
}
function verifyDraft(d) { if (!iconKeys.includes(d.icon) || !['check', 'count', 'duration'].includes(d.type))
    throw new Error('Loại thói quen không hợp lệ.'); }
export function makeHabit(d, id, today) {
    verifyDraft(d);
    if (!validDate(d.start) || d.start < today || d.start > addDays(today, 366))
        throw new Error('Ngày bắt đầu phải trong 366 ngày tới.');
    if (!id || id.includes('|'))
        throw new Error('ID không hợp lệ.');
    const group = cleanGroup(d.group);
    return { id, name: cleanName(d.name), icon: d.icon, type: d.type, start: d.start, rules: [cleanRule(d, d.start)], ...(group ? { group } : {}) };
}
export function ruleAt(h, day) { for (let i = h.rules.length - 1; i >= 0; i--)
    if (h.rules[i].from <= day)
        return h.rules[i]; return undefined; }
export function valueAt(s, h, day) { return s.checkIns[key(h.id, day)]?.value ?? 0; }
export function statusOf(s, h, day, today) {
    if (day > today)
        return 'future';
    if (day < h.start)
        return 'before';
    if (h.archivedFrom && day >= h.archivedFrom)
        return 'archived';
    const r = ruleAt(h, day);
    if (!r)
        return 'before';
    if (r.paused)
        return 'paused';
    if (!r.days.includes(weekday(day)))
        return 'rest';
    const log = s.checkIns[key(h.id, day)];
    if (log?.skipped)
        return 'skipped';
    const v = log?.value ?? 0;
    const schedule = scheduleOf(r);
    if (schedule === 'weekly-total')
        return v > 0 ? 'partial' : 'pending';
    if (v >= r.target)
        return 'done';
    if (schedule === 'weekly-days')
        return v > 0 ? 'partial' : 'pending';
    return day < today ? 'missed' : v > 0 ? 'partial' : 'pending';
}
export const isDue = (s) => ['pending', 'partial', 'done', 'missed', 'skipped'].includes(s);
function schemaAfter(s, h) { return s.schema === 2 || !!h.group || h.rules.some(r => scheduleOf(r) !== 'fixed') ? 2 : 1; }
function updateHabit(s, id, fn) {
    const h = s.habits.find(x => x.id === id);
    if (!h)
        throw new Error('Không tìm thấy thói quen.');
    const next = fn(h);
    return { ...s, schema: schemaAfter(s, next), rev: s.rev + 1, habits: s.habits.map(x => x.id === id ? next : x) };
}
export function addHabit(s, d, id, today) {
    if (s.habits.length >= 100)
        throw new Error("Tối đa 100 thói quen mỗi tài khoản.");
    if (s.habits.some(x => x.id === id))
        throw new Error('Thói quen đã tồn tại.');
    const next = makeHabit(d, id, today);
    return { ...s, schema: schemaAfter(s, next), rev: s.rev + 1, habits: [...s.habits, next] };
}
function putRule(h, r) { const rules = [...h.rules.filter(x => x.from < r.from), r]; if (rules.length > 1000)
    throw new Error("Lịch sử quy tắc đã đạt giới hạn."); return { ...h, rules }; }
export function changeHabit(s, id, d, today) {
    verifyDraft(d);
    return updateHabit(s, id, h => {
        if (h.trashedAt || h.archivedFrom && h.archivedFrom <= today)
            throw new Error('Khôi phục thói quen trước khi chỉnh sửa.');
        if (d.type !== h.type)
            throw new Error('Không đổi loại theo dõi của thói quen đã tạo.');
        const latest = h.rules.at(-1);
        // Legacy V1 queued edits omit schedule and group; keep new fields if already present.
        const draft = d.schedule === undefined ? { ...d, schedule: scheduleOf(latest), ...(scheduleOf(latest) === 'weekly-days' && d.weeklyTarget === undefined ? { weeklyTarget: latest.weeklyTarget } : {}) } : d;
        const from = nextRuleDate(h, draft, today);
        const old = ruleAt(h, from);
        const r = cleanRule(draft, from);
        r.paused = old?.paused ?? false;
        const { group: previousGroup, ...withoutGroup } = h;
        const group = d.group === undefined ? previousGroup : cleanGroup(d.group);
        const renamed = { ...withoutGroup, name: cleanName(d.name), icon: d.icon, ...(group ? { group } : {}) };
        // Name/group-only edits should not replace already scheduled future rules.
        return sameGoal(latest, r) ? renamed : putRule(renamed, r);
    });
}
export function setPause(s, id, paused, today) {
    return updateHabit(s, id, h => {
        if (h.trashedAt || h.archivedFrom && h.archivedFrom <= today)
            throw new Error('Thói quen đã lưu trữ.');
        const effective = h.start > today ? h.start : addDays(today, 1);
        const old = ruleAt(h, effective);
        if (!old)
            throw new Error('Không có lịch hợp lệ.');
        const rules = [...h.rules.filter(r => r.from < effective), { ...old, from: effective, paused }, ...h.rules.filter(r => r.from > effective).map(r => ({ ...r, paused }))];
        if (rules.length > 1000)
            throw new Error('Lịch sử quy tắc đã đạt giới hạn.');
        return { ...h, rules };
    });
}
export function setArchive(s, id, archive, today) {
    return updateHabit(s, id, h => {
        if (h.trashedAt)
            throw new Error('Khôi phục khỏi thùng rác trước.');
        const effective = h.start > today ? h.start : addDays(today, 1);
        if (archive)
            return { ...h, archivedFrom: h.start > today ? h.start : s.checkIns[key(h.id, today)] ? effective : today };
        if (!h.archivedFrom || h.archivedFrom >= today) {
            const { archivedFrom, ...rest } = h;
            return rest;
        }
        // Preserve the archived period via a neutral paused rule. Resume tomorrow.
        const old = ruleAt(h, h.archivedFrom);
        const next = ruleAt(h, effective);
        if (!old || !next)
            throw new Error('Không có lịch hợp lệ.');
        const { archivedFrom, ...rest } = h;
        const rules = [...rest.rules.filter(x => x.from < h.archivedFrom), { ...old, from: h.archivedFrom, paused: true }, ...rest.rules.filter(x => x.from > h.archivedFrom && x.from < effective).map(x => ({ ...x, paused: true })), { ...next, from: effective, paused: false }, ...rest.rules.filter(x => x.from > effective).map(x => ({ ...x, paused: false }))];
        if (rules.length > 1000)
            throw new Error('Lịch sử quy tắc đã đạt giới hạn.');
        return { ...rest, rules };
    });
}
export function record(s, id, day, today, value, skipped = false) {
    if (!validDate(day) || !validDate(today))
        throw new Error('Ngày không hợp lệ.');
    const h = s.habits.find(x => x.id === id);
    if (!h)
        throw new Error('Không tìm thấy thói quen.');
    if (h.trashedAt || !isDue(statusOf(s, h, day, today)))
        throw new Error('Ngày này không có lịch thực hiện hoặc chưa đến.');
    if (!Number.isSafeInteger(value) || value < 0 || value > MAX_VALUE || (h.type === 'check' && value > 1))
        throw new Error('Tiến độ không hợp lệ.');
    const k = key(id, day);
    const checkIns = { ...s.checkIns };
    if (value === 0 && !skipped)
        delete checkIns[k];
    else {
        if (!checkIns[k] && Object.keys(checkIns).length >= 20_000)
            throw new Error('Đã đạt giới hạn 20.000 bản ghi.');
        checkIns[k] = { value, ...(skipped ? { skipped: true } : {}) };
    }
    ;
    return { ...s, rev: s.rev + 1, checkIns };
}
/** A weekly period is Monday–Sunday. It belongs to the Sunday for historical stats.
 * Incomplete first/paused/archived weeks are neutral unless the original target was met.
 * The open week may show achieved progress but never contributes to closed-period statistics.
 */
export function weeklyProgress(s, h, day, today) {
    const start = weekStart(day), end = addDays(start, 6), closed = end < today;
    const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
    const candidate = days.map(d => ruleAt(h, d)).find(r => r && scheduleOf(r) !== 'fixed');
    if (!candidate)
        return null;
    const mode = scheduleOf(candidate);
    const target = mode === 'weekly-days' ? candidate.weeklyTarget : candidate.target;
    let value = 0, eligibleDays = 0;
    for (const date of days) {
        if (date < h.start || h.archivedFrom && date >= h.archivedFrom)
            continue;
        const r = ruleAt(h, date);
        if (!r || r.paused || scheduleOf(r) !== mode || !sameGoal(candidate, r))
            continue;
        eligibleDays++;
        if (date > today)
            continue;
        const log = s.checkIns[key(h.id, date)];
        if (!log || log.skipped)
            continue;
        value += mode === 'weekly-days' ? (log.value >= r.target ? 1 : 0) : log.value;
    }
    const remaining = Math.max(0, target - value), percent = Math.min(100, Math.floor(value * 100 / target));
    const status = value >= target ? 'done' : eligibleDays === 0 ? 'neutral' : closed ? (eligibleDays === 7 ? 'missed' : 'neutral') : value > 0 ? 'partial' : 'pending';
    return { mode, start, end, target, value, remaining, percent, eligibleDays, status, closed };
}
export function daySummary(s, day, today) {
    const due = s.habits.filter(h => scheduleOf(ruleAt(h, day)) === 'fixed' && isDue(statusOf(s, h, day, today)));
    const done = due.filter(h => statusOf(s, h, day, today) === 'done').length;
    return { due: due.length, done, percent: due.length ? Math.round(done / due.length * 100) : null };
}
export function validState(v) {
    if (!v || typeof v !== 'object')
        return false;
    try {
        const s = v;
        if ((s.schema !== 1 && s.schema !== 2) || !Number.isSafeInteger(s.rev) || s.rev < 0 || typeof s.timezone !== 'string' || !Array.isArray(s.habits) || !s.checkIns || typeof s.checkIns !== 'object' || Array.isArray(s.checkIns))
            return false;
        localDate(s.timezone);
        if (s.habits.length > 100 || Object.keys(s.checkIns).length > 20_000)
            return false;
        const seen = new Set();
        for (const h of s.habits) {
            if (typeof h.id !== 'string' || !h.id || h.id.includes('|') || seen.has(h.id) || typeof h.name !== 'string' || !h.name.trim() || h.name.length > 60 || !iconKeys.includes(h.icon) || !['check', 'count', 'duration'].includes(h.type) || !validDate(h.start) || !Array.isArray(h.rules) || !h.rules.length || h.rules.length > 1000 || h.rules[0]?.from !== h.start)
                return false;
            if (h.group !== undefined && (s.schema !== 2 || typeof h.group !== 'string' || !h.group || cleanGroup(h.group) !== h.group))
                return false;
            if (h.archivedFrom !== undefined && (!validDate(h.archivedFrom) || h.archivedFrom < h.start))
                return false;
            if (h.trashedAt !== undefined && (!validDate(h.trashedAt) || !h.archivedFrom || h.trashedAt < h.archivedFrom))
                return false;
            seen.add(h.id);
            let last = '';
            let previous;
            for (const r of h.rules) {
                if (!validDate(r.from) || r.from <= last || !Number.isSafeInteger(r.target) || r.target < 1 || r.target > MAX_VALUE || !Array.isArray(r.days) || !r.days.length || new Set(r.days).size !== r.days.length || r.days.some(d => !Number.isInteger(d) || d < 0 || d > 6) || typeof r.unit !== 'string' || r.unit.length > 20 || typeof r.paused !== 'boolean' || (h.type === 'check' && (r.target !== 1 || r.unit !== '')) || (h.type === 'duration' && r.unit !== 'phút') || (h.type === 'count' && !r.unit.trim()))
                    return false;
                const mode = scheduleOf(r);
                if (s.schema === 1 && mode !== 'fixed')
                    return false;
                if (!['fixed', 'weekly-days', 'weekly-total'].includes(mode))
                    return false;
                if (mode === 'weekly-days') {
                    if (!Number.isSafeInteger(r.weeklyTarget) || r.weeklyTarget < 1 || r.weeklyTarget > 7)
                        return false;
                }
                else if (r.weeklyTarget !== undefined)
                    return false;
                if (mode !== 'fixed' && (r.days.length !== 7 || mode === 'weekly-total' && h.type === 'check'))
                    return false;
                if (previous && (mode !== 'fixed' || scheduleOf(previous) !== 'fixed') && !sameGoal(previous, r) && weekday(r.from) !== 1)
                    return false;
                last = r.from;
                previous = r;
            }
        }
        for (const [k, x] of Object.entries(s.checkIns)) {
            const [id, day, ...extra] = k.split('|');
            const h = s.habits.find(h => h.id === id);
            if (extra.length || !h || !validDate(day) || day < h.start || !x || !Number.isSafeInteger(x.value) || x.value < 0 || x.value > MAX_VALUE || (h.type === 'check' && x.value > 1) || (x.skipped !== undefined && typeof x.skipped !== 'boolean'))
                return false;
        }
        return true;
    }
    catch {
        return false;
    }
}
export function setTrash(s, id, trash, today) {
    return updateHabit(s, id, h => {
        if (trash) {
            if (!h.archivedFrom || h.archivedFrom > today)
                throw new Error('Lưu trữ thói quen trước khi đưa vào thùng rác.');
            return { ...h, trashedAt: today };
        }
        if (!h.trashedAt)
            throw new Error('Thói quen không nằm trong thùng rác.');
        const { trashedAt, ...rest } = h;
        return rest;
    });
}
export function purgeHabit(s, id) {
    const h = s.habits.find(x => x.id === id);
    if (!h?.trashedAt)
        throw new Error('Chỉ xóa vĩnh viễn thói quen đã trong thùng rác.');
    const checkIns = Object.fromEntries(Object.entries(s.checkIns).filter(([k]) => !k.startsWith(id + '|')));
    return { ...s, rev: s.rev + 1, habits: s.habits.filter(x => x.id !== id), checkIns };
}
