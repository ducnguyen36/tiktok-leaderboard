const assert = require('node:assert/strict');
const test = require('node:test');
const S = require('../shiftMonth');
const H = require('../leaderboardHistory');

const at = iso => new Date(iso);
const sessions = [
    // 01:21 on 1 Nov: the 31 Oct workday, even for its gifts after 07:00
    { _id: 'a', profileId: 'v', sessionName: '20261101_012159', createdAt: at('2026-11-01T01:21:59+07:00'), updatedAt: at('2026-11-01T09:30:00+07:00') },
    // 01:01 on 1 Dec: the 30 Nov workday, even for its gifts after 07:00
    { _id: 'b', profileId: 'v', sessionName: '20261201_010140', createdAt: at('2026-12-01T01:01:40+07:00'), updatedAt: at('2026-12-01T08:00:00+07:00') },
    // restarted 10 minutes after b ended: the same shift
    { _id: 'c', profileId: 'v', sessionName: '20261201_081000', createdAt: at('2026-12-01T08:10:00+07:00'), updatedAt: at('2026-12-01T09:00:00+07:00') },
    // 10:00 on 1 Dec: December
    { _id: 'd', profileId: 'v', sessionName: '20261201_120000', createdAt: at('2026-12-01T12:00:00+07:00'), updatedAt: at('2026-12-01T13:00:00+07:00') },
    // DPM rolls over at 18:00: 10:00 on 1 Dec is still its 30 Nov workday
    { _id: 'e', profileId: 'dpm', sessionName: '20261201_100000', createdAt: at('2026-12-01T10:00:00+07:00'), updatedAt: at('2026-12-01T11:00:00+07:00') },
];
const profiles = [{ _id: 'v', name: 'HT - VENYXIS' }, { _id: 'dpm', name: 'HT - DPM ( tuyen thanh vien )' }];

test('a gift counts in the month of its shift\'s workday, whatever time it was sent', () => {
    const months = S.sessionMonths(sessions, profiles);
    assert.deepEqual(Object.fromEntries(months), { a: '2026-10', b: '2026-11', c: '2026-11', d: '2026-12', e: '2026-11' });
    assert.equal(S.inShiftMonth({ sessionId: 'a' }, months, '2026-11', true), false, 'Oct shift, gift after 07:00 on 1 Nov');
    assert.equal(S.inShiftMonth({ sessionId: 'b' }, months, '2026-11', false), true, 'Nov shift, gift after 07:00 on 1 Dec');
    assert.equal(S.inShiftMonth({ sessionId: 'zz' }, months, '2026-11', true), true, 'unknown session keeps the time window');
    assert.equal(S.inShiftMonth({}, months, '2026-11', false), false);
});

test('whole shifts from November 2026 only; the month is read on the Vietnam clock', () => {
    assert.equal(S.usesShifts('2026-10'), false);
    assert.equal(S.usesShifts('2026-11'), true);
    assert.equal(S.monthOf(Date.parse('2026-11-01T00:30:00+07:00')), '2026-11');
    assert.equal(S.monthOf(Date.parse('2026-10-31T23:30:00+07:00')), '2026-10');
});

test('history: whole-shift months have their own archive and may close from 06:00 on the 1st', () => {
    const nov = H.historyPeriodForMonth('2026-11', new Date('2026-12-01T05:59:00+07:00'));
    assert.equal(nov.complete, false);
    assert.equal(H.historyPeriodForMonth('2026-11', new Date('2026-12-01T06:00:00+07:00')).complete, true);
    assert.match(H.archiveIdForPeriod(nov), /:shift$/);
    const oct = H.historyPeriodForMonth('2026-10', new Date('2026-11-01T14:00:00+07:00'));
    assert.equal(oct.complete, true);
    assert.doesNotMatch(H.archiveIdForPeriod(oct), /:shift$/);
});

test('a month closes only after its last shifts end: every rollover passed, none live, none saved in 30 min', () => {
    const end = Date.parse('2026-12-01T07:00:00+07:00');
    const base = { month: '2026-11', end, sessions, profiles };
    const t = iso => Date.parse(iso);
    // DPM rolls over at 18:00 on the 1st: before that a DPM session can still be November
    assert.equal(S.monthSettled({ ...base, now: t('2026-12-01T17:59:00+07:00') }).reason, 'rollover');
    // VENYXIS still on air with a November shift
    const live = [{ live: true, sessionId: 'c', profileId: 'v', heartbeatAt: new Date(t('2026-12-01T18:30:00+07:00')) }];
    assert.equal(S.monthSettled({ ...base, live, now: t('2026-12-01T18:30:30+07:00') }).reason, 'live');
    // off air, but saved 10 minutes ago: a restart could still join the shift
    const late = sessions.map(s => s._id === 'e' ? { ...s, updatedAt: at('2026-12-01T18:20:00+07:00') } : s);
    assert.equal(S.monthSettled({ ...base, sessions: late, now: t('2026-12-01T18:30:00+07:00') }).reason, 'recent');
    assert.equal(S.monthSettled({ ...base, sessions: late, now: t('2026-12-01T18:51:00+07:00') }).settled, true);
    // a heartbeat older than 90 s is not live; a December session never holds November back
    const stale = [{ live: true, sessionId: 'c', heartbeatAt: new Date(t('2026-12-01T18:00:00+07:00')) }, { live: true, sessionId: 'd', heartbeatAt: new Date(t('2026-12-01T18:30:00+07:00')) }];
    assert.equal(S.monthSettled({ ...base, live: stale, now: t('2026-12-01T18:30:30+07:00') }).settled, true);
});

test('the archive serves a month as provisional, and does not store it, until it is settled', async () => {
    const saved = [];
    const repository = { findById: async () => null, upsertComplete: async d => saved.push(d) };
    let ok = false;
    const service = H.createHistoryArchiveService({ repository, build: async () => ({ individual: [], group: [] }), clock: () => new Date('2026-12-01T12:00:00+07:00'), settled: async () => ok });
    assert.equal((await service.get('2026-11')).period.complete, false);
    assert.equal(saved.length, 0);
    ok = true;
    assert.equal((await service.get('2026-11')).period.complete, true);
    assert.equal(saved.length, 1);
});
