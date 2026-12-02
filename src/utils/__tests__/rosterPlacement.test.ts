import { readFileSync } from 'fs';
import { resolve } from 'path';
import vm from 'vm';
import { describe, expect, it, vi } from 'vitest';

type SimMatch = {
    matchId?: string;
    isDead?: boolean;
    placement?: number;
    teamStats?: { name?: string; state: string }[];
    _maxTeamsAlive?: number;
    _rosterPeakTeams?: number;
    _minTeamsAlive?: number;
    _squadEliminated?: boolean;
    _matchSummaryRank?: number;
    _squadOutlivedLocal?: boolean;
    _estimatedPlacement?: number;
    _placementEstimateFrozen?: boolean;
};

type UtilsApi = {
    parseRosterTeamId: (raw: unknown) => number | null;
    trackRosterTeam: (match: SimMatch, key: string, raw: unknown) => number | null;
    isRosterTeamsReliable: (match: SimMatch) => boolean;
    applyRosterTeamsAlive: (match: SimMatch, teams: number) => number | null;
    isImpossibleSummaryRank: (match: SimMatch, rank: number, summaryTeams: number) => boolean;
    isPlaceholderTabsSample: (tabs: object) => boolean;
    trackMinTeamsAlive: (match: SimMatch, teamsRaw: number) => number | null;
    applyPlacementEstimate: (match: SimMatch, teamsAlive?: number) => number | null;
    hasLivingTeammate: (match: SimMatch) => boolean;
};

type FixtureEvent =
    | { type: 'match_start' }
    | { type: 'tabs'; teams?: number; players?: unknown }
    | { type: 'roster'; key: string; teamId?: number | null }
    | { type: 'local_death' }
    | { type: 'squad_eliminated' };

const loadUtils = (): UtilsApi => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const src = readFileSync(resolve(__dirname, '../../../public/background/utils.js'), 'utf8');
    const window: Record<string, unknown> = {};
    vm.runInNewContext(src, { window, console, setTimeout, clearTimeout });
    return window.Utils as UtilsApi;
};

const Utils = loadUtils();

const baseMatch = (): SimMatch => ({
    matchId: 'm',
    isDead: true,
    _maxTeamsAlive: 20,
    _rosterPeakTeams: 20,
    _minTeamsAlive: 7,
    teamStats: [{ state: 'alive' }],
});

const fixture = JSON.parse(
    readFileSync(resolve(__dirname, 'fixtures/roster-2026-11-28-storm-point.json'), 'utf8'),
) as { events: FixtureEvent[] };

const replay = (ignoreRoster: boolean) => {
    const match: SimMatch & {
        matchId: string;
        isDead: boolean;
        placement: number;
        teamStats: { name: string; state: string }[];
    } = {
        matchId: 'fx',
        isDead: false,
        placement: 20,
        teamStats: [{ name: 'a', state: 'alive' }, { name: 'b', state: 'alive' }],
    };
    let started = false;
    for (const e of fixture.events) {
        if (!started) {
            if (e.type === 'match_start') started = true;
            continue;
        }
        if (e.type === 'tabs') {
            if (!Utils.isPlaceholderTabsSample(e) && e.teams) {
                const t = Utils.trackMinTeamsAlive(match, e.teams);
                if (t) Utils.applyPlacementEstimate(match, t);
            }
        } else if (e.type === 'roster') {
            if (ignoreRoster) continue;
            const n = Utils.trackRosterTeam(
                match,
                e.key,
                e.teamId == null ? null : JSON.stringify({ team_id: e.teamId }),
            );
            if (n != null) Utils.applyRosterTeamsAlive(match, n);
        } else if (e.type === 'local_death') {
            if (Utils.hasLivingTeammate(match)) match._squadOutlivedLocal = true;
            match.isDead = true;
        } else if (e.type === 'squad_eliminated') {
            match._squadEliminated = true;
            match.teamStats.forEach((t) => { t.state = 'death'; });
            Utils.applyPlacementEstimate(match);
        }
    }
    return match;
};

describe('parseRosterTeamId', () => {
    it('rejects empty and invalid payloads and reads team_id', () => {
        for (const raw of [null, undefined, '', 'null', '{}', 'not json', {}]) {
            expect(Utils.parseRosterTeamId(raw)).toBeNull();
        }
        expect(Utils.parseRosterTeamId('{"team_id":5}')).toBe(5);
        expect(Utils.parseRosterTeamId({ team_id: '13' })).toBe(13);
        expect(Utils.parseRosterTeamId('{"team_id":0}')).toBe(0);
    });
});

describe('trackRosterTeam', () => {
    it('counts distinct teams, keeps the peak, and ignores non-roster keys', () => {
        const match: SimMatch = {};
        Utils.trackRosterTeam(match, 'roster_1', { team_id: 3 });
        Utils.trackRosterTeam(match, 'roster_2', { team_id: 3 });
        expect(Utils.trackRosterTeam(match, 'roster_3', { team_id: 7 })).toBe(2);
        expect(match._rosterPeakTeams).toBe(2);
        expect(Utils.trackRosterTeam(match, 'roster_3', 'null')).toBe(1);
        expect(match._rosterPeakTeams).toBe(2);
        expect(Utils.trackRosterTeam(match, 'teammate_0', { team_id: 1 })).toBeNull();
    });
});

describe('isRosterTeamsReliable', () => {
    it('requires the roster peak to cover the max teams-alive sample', () => {
        expect(Utils.isRosterTeamsReliable({ _maxTeamsAlive: 20, _rosterPeakTeams: 20 })).toBe(true);
        expect(Utils.isRosterTeamsReliable({ _maxTeamsAlive: 20, _rosterPeakTeams: 19 })).toBe(false);
        expect(Utils.isRosterTeamsReliable({})).toBe(false);
    });
});

describe('applyRosterTeamsAlive', () => {
    it('lowers the minimum only when the roster guard passes', () => {
        const match = baseMatch();
        expect(Utils.applyRosterTeamsAlive(match, 4)).toBe(4);
        expect(match._minTeamsAlive).toBe(4);

        for (const patch of [
            { isDead: false },
            { _squadEliminated: true },
            { _matchSummaryRank: 3 },
            { _rosterPeakTeams: 10 },
        ]) {
            const blocked = { ...baseMatch(), ...patch };
            expect(Utils.applyRosterTeamsAlive(blocked, 4)).toBeNull();
            expect(blocked._minTeamsAlive).toBe(7);
        }

        const oneTeam = baseMatch();
        expect(Utils.applyRosterTeamsAlive(oneTeam, 1)).toBeNull();
        expect(oneTeam._minTeamsAlive).toBe(7);
    });
});

describe('isImpossibleSummaryRank', () => {
    it('keeps the stale-rank rule and widens tolerance when the squad outlived local', () => {
        expect(Utils.isImpossibleSummaryRank({ _minTeamsAlive: 7 }, 3, 20)).toBe(true);
        expect(Utils.isImpossibleSummaryRank({ _minTeamsAlive: 7, _squadOutlivedLocal: true }, 3, 20)).toBe(false);
        const reliable = {
            _minTeamsAlive: 5,
            _squadOutlivedLocal: true,
            _maxTeamsAlive: 20,
            _rosterPeakTeams: 20,
        };
        expect(Utils.isImpossibleSummaryRank(reliable, 3, 20)).toBe(false);
        expect(Utils.isImpossibleSummaryRank(reliable, 2, 20)).toBe(true);
    });
});

describe('roster fixture replay', () => {
    it('estimates 4th once roster teams replace the stale tabs minimum', () => {
        const match = replay(false);
        expect(match._estimatedPlacement).toBe(4);
        expect(match.placement).toBe(4);
        expect(match._placementEstimateFrozen).toBe(true);
        expect(Utils.isImpossibleSummaryRank(match, 3, 20)).toBe(false);
    });

    it('stays at 7 when roster events are ignored', () => {
        const match = replay(true);
        expect(match._estimatedPlacement).toBe(7);
        expect(Utils.isImpossibleSummaryRank(match, 3, 20)).toBe(false);
    });
});
