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

test('history: whole-shift months have their own archive and close at 21:00 on the 1st', () => {
    const nov = H.historyPeriodForMonth('2026-11', new Date('2026-12-01T20:59:00+07:00'));
    assert.equal(nov.complete, false);
    assert.equal(H.historyPeriodForMonth('2026-11', new Date('2026-12-01T21:00:00+07:00')).complete, true);
    assert.match(H.archiveIdForPeriod(nov), /:shift$/);
    const oct = H.historyPeriodForMonth('2026-10', new Date('2026-11-01T14:00:00+07:00'));
    assert.equal(oct.complete, true);
    assert.doesNotMatch(H.archiveIdForPeriod(oct), /:shift$/);
});
