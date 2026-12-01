'use strict';
// The monthly board counts whole shifts: a gift belongs to the month of its session's
// workday (06:00, or the group's own reset hour, e.g. DPM 18:00; a restart within
// 30 minutes is the same shift), whatever time it was sent. These are the days of the
// group sheets and of the daily reconciliation, so the board's month matches the sheet's.
// From November 2026 (owner's decision, 2026-12-01); earlier months keep their edges.
const { shiftStarts, sessionWorkday, groupResetHours, WORKDAY_HOUR } = require('./rankingNext');

const SHIFT_MONTHS_FROM = '2026-11';
const DAY = 86400000, OFFSET = 7 * 3600000;
// A shift never runs longer than 14 hours (rankingNext MAX_SHIFT); 16 keeps a margin.
const SHIFT_TAIL = 16 * 3600000;
const SESSION_FIELDS = { createdAt: 1, sessionStartedAt: 1, profileId: 1, sessionName: 1, updatedAt: 1 };

// "YYYY-MM" of a time, Vietnam clock
const monthOf = ms => new Date(+ms + OFFSET).toISOString().slice(0, 7);
const usesShifts = month => month >= SHIFT_MONTHS_FROM;

// Sessions that may hold the month's shifts: from two days before (a restart takes its
// shift's first start) to a day after the end.
function sessionQuery(fromMs, toMs = null) {
    const range = { $gte: new Date(fromMs - 2 * DAY), ...(toMs == null ? {} : { $lt: new Date(toMs + DAY) }) };
    return { $or: [{ createdAt: range }, { sessionStartedAt: range }] };
}

// session id -> "YYYY-MM" of its shift's workday
function sessionMonths(sessions, profiles, rules = null) {
    const hours = groupResetHours(profiles, WORKDAY_HOUR, rules), starts = shiftStarts(sessions), out = new Map();
    for (const s of sessions) {
        const day = sessionWorkday(starts.get(String(s._id)), s.profileId, hours);
        if (day) out.set(String(s._id), day.slice(0, 7));
    }
    return out;
}

// Whether a gift bucket counts for the month; a gift whose session is unknown keeps
// the time-window answer (fallback).
function inShiftMonth(gift, months, month, fallback) {
    const m = gift.sessionId == null ? undefined : months.get(String(gift.sessionId));
    return m === undefined ? Boolean(fallback) : m === month;
}

module.exports = { SHIFT_MONTHS_FROM, SHIFT_TAIL, SESSION_FIELDS, monthOf, usesShifts, sessionQuery, sessionMonths, inShiftMonth };
