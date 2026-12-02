'use strict';

function buildTalentAvatars(profiles) {
    // Returns { talentName: { avatarUrl, uniqueId } }
    const map = {};
    for (const profile of profiles) {
        if (profile.talents) {
            for (const [name, info] of Object.entries(profile.talents)) {
                map[name] = {
                    id: info.id || info.uniqueId || name,
                    avatarUrl: info.avatarUrl || '',
                    uniqueId: info.uniqueId || ''
                };
            }
        }
    }
    return map;
}

function buildProfileMap(profiles) {
    // Returns { profileId: { name, avatar, username, talentNames[], updatedAt, locationId } }
    const map = {};
    for (const profile of profiles) {
        const pid = profile._id;
        map[pid] = {
            name: profile.name || pid.toString(),
            avatar: profile.avatar || '',
            username: profile.username || '',
            talentNames: profile.talents ? Object.keys(profile.talents) : [],
            updatedAt: profile.updatedAt ? new Date(profile.updatedAt).getTime() : 0,
            locationId: profile.locationId || ''
        };
    }
    return map;
}

// A talent listed in several profiles belongs to the last one listed (a moved
// talent can stay in its old group's profile); profileIds keeps every owner.
function buildTalentToProfileMap(profiles) {
    const map = {};
    for (const profile of profiles) {
        const profileId = profile._id;
        const profileName = profile.name || profileId.toString();
        if (profile.talents) {
            for (const talentName of Object.keys(profile.talents)) {
                map[talentName] = { profileId, profileName, profileIds: [...(map[talentName]?.profileIds || []), profileId] };
            }
        }
    }
    return map;
}

// An event profile (e.g. CROWN WAR II) copies members of real groups but has no
// lives of its own. Profiles with lives go last so they keep their members.
function orderForOwnership(profiles, sessionProfileMap = {}) {
    const live = new Set(Object.values(sessionProfileMap).map(String));
    return [...profiles.filter(p => !live.has(String(p._id))), ...profiles.filter(p => live.has(String(p._id)))];
}

// Maps profile display name -> profileId (for new helioscontrol format
// where group gifts are saved with receivedTalent = profile name)
function buildProfileNameToIdMap(profiles) {
    const map = {};
    for (const profile of profiles) {
        const pid = profile._id;
        const name = profile.name || pid.toString();
        map[name] = pid;
    }
    return map;
}

// Extra TikTok accounts confirmed by the operator on 2026-10-22 to belong to an
// existing talent. Keyed by account UID; target is the talent's profile UID.
const CONFIRMED_EXTRA_TALENT_UIDS = Object.freeze({
    '7292870510973862920': '7030251781209146395', // "AMI" account -> Eliana (Velvet Grace)
});
// Display names confirmed as an existing talent when the gift's UID is unknown
// (e.g. a shared guest-seat UID). Target is the talent's profile UID.
const CONFIRMED_TALENT_NAME_ALIASES = Object.freeze({
    'Yunii🐝🦄✨': '7692300337487774740', // Yuni (Velvet Grace) debut-day name, confirmed 2026-10-23
    // By name only: its UID is the ICONZ host account, which also carries the group's gifts.
    'TOMMY 🍦': '7659364795258536981', // TOMMY (ICONZ), confirmed 2026-10-23
    // VENYXIS old names, still on HeliosControl's PK picks from 23/11/2026: their
    // trigger gifts came in under the host account's UID. Confirmed 2026-12-01.
    'Hannie 🌻': '6896404906719757314', // Hannie🌻.01-12 🎂 (Shamrock)
    'Gái đẹp bị flop': '7466188229411161095', // Babi Kathi 🐒 (Drip Brewing)
});
const nameAliasKey = value => '#' + String(value || '').trim();

// Prefix for TikTok @uniqueId lookups stored in uidToTalent. UIDs are numeric,
// so prefixed keys never collide with them.
const UNIQUE_ID_KEY = '@';
const uniqueIdKey = value => UNIQUE_ID_KEY + String(value || '').trim().toLowerCase();
// Another name of a person, used only when the uid and @uniqueId do not decide
// (RANKING_IDENTITY=new; never set with 'old').
const weakAliasKey = value => '~' + String(value || '').trim();

// Maps talent UID -> { talentName, profileId, profileName }
// Used to resolve gifts by UID instead of nickname. Also maps each talent's
// TikTok @uniqueId, so gifts recorded under the account name (e.g. when the
// profile has no UID saved) still reach the talent.
function buildUidMaps(profiles) {
    const uidToTalent = {};   // uid -> talentName
    const uidToProfile = {};  // uid -> profileId
    const uniqueIdOwners = {};
    for (const profile of profiles) {
        const pid = profile._id;
        const pName = profile.name || pid.toString();
        if (profile.talents) {
            for (const [talentName, info] of Object.entries(profile.talents)) {
                if (info.id) {
                    uidToTalent[info.id] = talentName;
                    uidToProfile[info.id] = { profileId: pid, profileName: pName, profileIds: [...(uidToProfile[info.id]?.profileIds || []), pid] };
                }
                if (info.uniqueId) {
                    const key = uniqueIdKey(info.uniqueId);
                    (uniqueIdOwners[key] ||= new Set()).add(talentName);
                }
            }
        }
    }
    // An @uniqueId shared by two talents is ambiguous: do not guess.
    for (const [key, owners] of Object.entries(uniqueIdOwners)) {
        if (owners.size === 1) uidToTalent[key] = [...owners][0];
    }
    for (const [name, targetUid] of Object.entries(CONFIRMED_TALENT_NAME_ALIASES)) {
        if (uidToTalent[targetUid]) uidToTalent[nameAliasKey(name)] = uidToTalent[targetUid];
    }
    for (const [uid, targetUid] of Object.entries(CONFIRMED_EXTRA_TALENT_UIDS)) {
        if (uidToTalent[targetUid] && !uidToTalent[uid]) {
            uidToTalent[uid] = uidToTalent[targetUid];
            uidToProfile[uid] = uidToProfile[targetUid];
        }
    }
    return { uidToTalent, uidToProfile };
}

// Resolve a recorded talent name: UID first, then TikTok @uniqueId, else as recorded.
function resolveTalentName(name, uid, uidToTalent) {
    // A confirmed display-name alias wins over the UID: shared host/guest-seat
    // UIDs show different people under different names.
    return uidToTalent[nameAliasKey(name)] || (uid && uidToTalent[uid]) || uidToTalent[uniqueIdKey(name)] || uidToTalent[weakAliasKey(name)] || name;
}

// ==========================================
// GIFT ENTRY RESOLVER
// Extracts talent names from a gift, handling all formats:
// - New: receivedTalents: [{name, uid}, ...] (objects with UIDs)
// - Old: receivedTalents: ["name", ...] (plain strings)
// - Legacy: receivedTalent: "name" (single string, no array)
// Returns: [{ name, uid }]
// ==========================================
function resolveGiftTalents(gift, uidToTalent) {
    const results = [];

    // Prefer receivedTalents array (new format)
    if (gift.receivedTalents && Array.isArray(gift.receivedTalents) && gift.receivedTalents.length > 0) {
        for (const entry of gift.receivedTalents) {
            if (typeof entry === 'object' && entry.name) {
                // {name, uid} format — resolve name by UID if possible
                results.push({ name: resolveTalentName(entry.name, entry.uid, uidToTalent), uid: entry.uid || '' });
            } else {
                // Plain string
                results.push({ name: resolveTalentName(String(entry), '', uidToTalent), uid: '' });
            }
        }
        return results;
    }

    // Fallback: single receivedTalent string
    if (gift.receivedTalent) {
        // Try to resolve by UID if available
        const uid = gift.receivedTalentUid || gift.toMemberUid || '';
        results.push({ name: resolveTalentName(gift.receivedTalent, uid, uidToTalent), uid });
    }

    return results;
}

// ==========================================
// AGGREGATION — INDIVIDUAL
// Fetches raw gifts and processes in JS to handle multi-talent splitting + UID resolution
// ==========================================
// A session's absentTalents -> the set of talent names off (resolved by UID first, like
// gifts). null when the session has no list (attendance not confirmed).
function absentNames(list, uidToTalent) {
    if (!Array.isArray(list)) return null;
    const off = new Set();
    for (const entry of list) {
        if (entry && typeof entry === 'object') {
            const uid = entry.uid ? String(entry.uid) : '';
            const name = uid && uidToTalent[uid] ? uidToTalent[uid] : String(entry.name || '').trim();
            if (name) off.add(name);
        } else if (entry) off.add(String(entry).trim());
    }
    return off;
}

// Session docs -> { sessionId: absentTalents } for the sessions that carry the list.
function absentBySessionOf(sessions) {
    const out = {};
    for (const s of sessions || []) if (s && Array.isArray(s.absentTalents)) out[String(s._id)] = s.absentTalents;
    return out;
}

// absentBySession (optional): session id -> the members HeliosControl marked off for
// that live (the session's `absentTalents`, [{name, uid}]). When a session has the
// list, MC confirmed who works: its group gifts are split evenly among every member
// who is not off, whether or not they got a gift of their own.
function aggregateIndividual(gifts, talentAvatarMap, profileNameToId, uidToTalent, talentToProfile, profileMap, uidToProfile, absentBySession = null) {
    const allProfileNames = Object.keys(profileNameToId);
    const allTalentNames = Object.keys(talentAvatarMap);

    // Accumulate diamonds per talent (individual gifts)
    const talentTotals = {};
    // Accumulate group/profile gifts per profileId and session for later splitting
    const profileGroupTotals = {};
    // Talents of each profile who received their own gifts in a session: a
    // group gift is shared among the members who were live, not the whole roster.
    const activeTalents = {};
    for (const gift of gifts) {
        const sid = gift.sessionId ? gift.sessionId.toString() : '';
        for (const t of resolveGiftTalents(gift, uidToTalent)) {
            const pid = talentToProfile[t.name]?.profileId;
            if (pid !== undefined && !allProfileNames.includes(t.name)) ((activeTalents[sid + '|' + pid] ||= new Set())).add(t.name);
        }
    }

    for (const gift of gifts) {
        const talents = resolveGiftTalents(gift, uidToTalent);
        if (talents.length === 0) continue;

        // Separate individual talents vs group-level entries
        const individualTalents = [];
        const groupEntries = [];

        for (const t of talents) {
            if (t.name === 'Group' || t.name === 'Unassigned' || allProfileNames.includes(t.name)) {
                groupEntries.push(t);
            } else {
                individualTalents.push(t);
            }
        }

        // Process individual talents — each gets cost / total_talents_in_gift
        if (individualTalents.length > 0) {
            const perTalentCost = Math.floor(gift.cost / talents.length) * (gift.count || 1);
            for (const t of individualTalents) {
                talentTotals[t.name] = (talentTotals[t.name] || 0) + perTalentCost;
            }
        }

        // Process group-level entries — accumulate for later splitting among members
        if (groupEntries.length > 0) {
            const perEntryCost = Math.floor(gift.cost / talents.length) * (gift.count || 1);

            for (const t of groupEntries) {
                // Resolve which profile this group gift belongs to
                let pid = null;

                // Try UID first
                const uid = t.uid || gift.toMemberUid || '';
                if (uid && uidToProfile[uid]) {
                    pid = uidToProfile[uid].profileId;
                }

                // Try profile name match
                if (!pid && allProfileNames.includes(t.name)) {
                    pid = profileNameToId[t.name];
                }

                // Try talent → profile mapping (shouldn't normally hit here, but safety)
                if (!pid && talentToProfile[t.name]) {
                    pid = talentToProfile[t.name].profileId;
                }

                if (pid) {
                    const key = (gift.sessionId ? gift.sessionId.toString() : '') + '|' + pid;
                    profileGroupTotals[key] = (profileGroupTotals[key] || 0) + perEntryCost;
                }
            }
        }
    }

    // Split accumulated group gifts evenly among the members live in that session
    // (falling back to the whole roster when no member received a gift there or
    // the gift has no session).
    for (const [key, groupTotal] of Object.entries(profileGroupTotals)) {
        const pid = key.slice(key.lastIndexOf('|') + 1);
        const pInfo = profileMap[pid];
        if (!pInfo || !pInfo.talentNames || pInfo.talentNames.length === 0) continue;
        // Gifts without a session (legacy data) have no live context: whole roster.
        const sid = key.slice(0, key.lastIndexOf('|'));
        const off = sid && absentBySession ? absentNames(absentBySession[sid], uidToTalent) : null;
        let members;
        if (off) {
            members = pInfo.talentNames.filter(name => !off.has(name));
            if (!members.length) members = pInfo.talentNames; // everyone marked off: whole roster
        } else {
            const active = key.startsWith('|') ? [] : [...(activeTalents[key] || [])].filter(name => pInfo.talentNames.includes(name));
            members = active.length ? active : pInfo.talentNames;
        }

        const perMember = Math.floor(groupTotal / members.length);
        for (const talentName of members) {
            talentTotals[talentName] = (talentTotals[talentName] || 0) + perMember;
        }
    }

    // Merge with all known talents (ensure 0-diamond entries appear)
    // Only include talents registered in profiles — old/renamed nicknames are excluded
    const results = allTalentNames.map(name => ({
        _id: name,
        totalDiamonds: talentTotals[name] || 0
    }));

    results.sort((a, b) => b.totalDiamonds - a.totalDiamonds || a._id.localeCompare(b._id));
    return results;
}

// ==========================================
// AGGREGATION — GROUP
// Accumulates total income per profile using the sessions collection to
// map gifts to their owning profile. Includes ALL gifts (manual + auto).
// A talent alone in another group's live (e.g. after moving groups) counts for
// that live's group. Each gift's FULL cost goes to the resolved profile — no splitting when all talents belong to the same
// profile. Unmatched/unknown talents and Group/Unassigned labels fall back to
// session-based profile lookup.
// ==========================================
function aggregateGroup(gifts, talentToProfile, profileMap, profileNameToId, uidToTalent, uidToProfile, sessionProfileMap) {
    // Start with ALL profiles at 0
    const profileTotals = {};
    for (const [pid, pInfo] of Object.entries(profileMap)) {
        profileTotals[pid] = { name: pInfo.name, totalDiamonds: 0 };
    }

    // A talent in several profiles counts for the one whose live the gift came from.
    function ownerAtLive(mapping, gift) {
        const sessionPid = getSessionProfile(gift);
        const match = sessionPid && (mapping.profileIds || []).find(id => String(id) === String(sessionPid));
        return match || mapping.profileId;
    }

    // Helper: resolve a single talent entry to a profileId
    function resolveToProfile(t, gift) {
        // 1. Check by UID
        if (t.uid && uidToProfile[t.uid]) {
            return ownerAtLive(uidToProfile[t.uid], gift);
        }
        // 2. Check by talent name -> profile
        const talentMapping = talentToProfile[t.name];
        if (talentMapping) {
            return ownerAtLive(talentMapping, gift);
        }
        // 3. Check if it's a profile name directly
        const profileId = profileNameToId[t.name];
        if (profileId) {
            return profileId;
        }
        return null;
    }

    // Helper: get the owning profile from the sessions collection
    function getSessionProfile(gift) {
        const sid = gift.sessionId ? gift.sessionId.toString() : '';
        return sessionProfileMap[sid] || null;
    }

    // A talent streaming alone inside another group's live (e.g. after moving
    // groups) earns for that live's group: when exactly one group has two or
    // more talents in a session, lone talents' points go to that host group.
    // Competitions and lives with several groups always credit each member's
    // own group.
    const sessionGroups = {};
    for (const gift of gifts) {
        const sid = gift.sessionId ? gift.sessionId.toString() : '';
        if (!sid) continue;
        const info = sessionGroups[sid] ||= { talents: {}, competition: false };
        if (gift.competitionId) info.competition = true;
        const talents = resolveGiftTalents(gift, uidToTalent);
        for (const t of talents) {
            if (t.name === 'Group' || t.name === 'Unassigned' || profileNameToId[t.name]) continue;
            const pid = resolveToProfile(t, gift);
            if (!pid || !profileTotals[pid]) continue;
            (info.talents[pid] ||= new Set()).add(t.name);
        }
    }
    for (const info of Object.values(sessionGroups)) {
        const hosts = Object.keys(info.talents).filter(pid => info.talents[pid].size >= 2);
        info.host = !info.competition && hosts.length === 1 ? hosts[0] : null;
    }
    function groupAtLive(gift, pid) {
        const info = sessionGroups[gift.sessionId ? gift.sessionId.toString() : ''];
        if (!info || !info.host || !pid || pid === info.host) return pid;
        return info.talents[pid] && info.talents[pid].size === 1 ? info.host : pid;
    }

    for (const gift of gifts) {
        const cost = gift.cost || 0;
        const count = gift.count || 1;

        const talents = resolveGiftTalents(gift, uidToTalent);

        // If no talent info at all, fall back to session
        if (talents.length === 0) {
            const sessionPid = getSessionProfile(gift);
            if (sessionPid && profileTotals[sessionPid]) {
                profileTotals[sessionPid].totalDiamonds += cost * count;
            }
            continue;
        }

        // Resolve all talent entries to profiles
        const resolvedPids = new Set();

        for (const t of talents) {
            // "Group" and "Unassigned" labels — try UID first
            if (t.name === 'Group' || t.name === 'Unassigned') {
                const uid = t.uid || gift.toMemberUid || '';
                if (uid && uidToProfile[uid]) {
                    resolvedPids.add(ownerAtLive(uidToProfile[uid], gift));
                }
                continue;
            }

            const pid = groupAtLive(gift, resolveToProfile(t, gift));
            if (pid) {
                resolvedPids.add(pid);
            }
        }

        // If resolved to exactly one profile → credit FULL cost (no splitting)
        if (resolvedPids.size === 1) {
            const pid = [...resolvedPids][0];
            if (profileTotals[pid]) {
                profileTotals[pid].totalDiamonds += cost * count;
            }
            continue;
        }

        // If resolved to multiple profiles → split evenly among distinct profiles
        if (resolvedPids.size > 1) {
            const share = Math.floor(cost / resolvedPids.size) * count;
            for (const pid of resolvedPids) {
                if (profileTotals[pid]) {
                    profileTotals[pid].totalDiamonds += share;
                }
            }
            continue;
        }

        // Nothing resolved via talent/UID → use sessions collection
        const sessionPid = getSessionProfile(gift);
        if (sessionPid) {
            if (!profileTotals[sessionPid]) {
                const pInfo = profileMap[sessionPid];
                profileTotals[sessionPid] = { name: pInfo ? pInfo.name : sessionPid, totalDiamonds: 0 };
            }
            profileTotals[sessionPid].totalDiamonds += cost * count;
        }
    }

    return Object.entries(profileTotals)
        .map(([id, data]) => ({ _id: id, name: data.name, totalDiamonds: data.totalDiamonds }))
        .sort((a, b) => b.totalDiamonds - a.totalDiamonds || a.name.localeCompare(b.name));
}


module.exports = { absentNames, absentBySessionOf, nameAliasKey, uniqueIdKey, weakAliasKey, buildTalentAvatars, buildProfileMap, buildTalentToProfileMap, orderForOwnership, buildProfileNameToIdMap, buildUidMaps, resolveGiftTalents, aggregateIndividual, aggregateGroup };
