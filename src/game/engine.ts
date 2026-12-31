import { insertAt, insertSorted, isPlacementCorrect } from './rules';
import type { Challenge, GameAction, GameState, RoundResult, TeamIndex, Team } from './types';

export const DEFAULT_TARGET = 10;
export const MIN_TEAMS = 2;
export const MAX_TEAMS = 4;
/** Tokens the active team pays to skip a song. */
export const SKIP_COST = 3;
/** Tokens a team gets for naming the exact year. */
export const EXACT_YEAR_TOKENS = 2;

export function createInitialState(): GameState {
  return {
    phase: 'finished',
    teams: [
      { name: 'Team A', timeline: [] },
      { name: 'Team B', timeline: [] },
    ],
    activeTeam: 0,
    current: null,
    deck: [],
    discarded: [],
    target: DEFAULT_TARGET,
    placement: null,
    tokens: [0, 0],
    challenges: false,
    bonus: [false, false],
    exact: [false, false],
    result: null,
    winner: null,
  };
}

/** All team indices in turn order, starting with `first`. */
export const teamOrder = (state: GameState, first: TeamIndex = 0): TeamIndex[] =>
  state.teams.map((_, i) => (first + i) % state.teams.length);

const withTeam = (teams: Team[], index: TeamIndex, team: Team): Team[] =>
  teams.map((t, i) => (i === index ? team : t));

/** Per-team token counts after `team` gained (or paid) `amount`. */
const addTokens = (state: GameState, team: TeamIndex, amount: number): number[] =>
  state.teams.map((_, i) => tokensOf(state, i) + (i === team ? amount : 0));

/** Per-team flags with the one of `team` set. */
const withFlag = (state: GameState, flags: boolean[] | undefined, team: TeamIndex): boolean[] =>
  state.teams.map((_, i) => i === team || !!flags?.[i]);

/** Challenge tokens left for `team` (0 for games saved before challenges existed). */
export const tokensOf = (state: GameState, team: TeamIndex): number => state.tokens?.[team] ?? 0;

/** Does `team` have what it takes to challenge the active team (not on turn, tokens left)? */
export const canChallenge = (state: GameState, team: TeamIndex): boolean =>
  team !== state.activeTeam && tokensOf(state, team) > 0;

/** Can `team` still claim the bonus token for naming title and artist of the revealed song? */
export const canClaimBonus = (state: GameState, team: TeamIndex): boolean =>
  !!state.challenges &&
  state.phase === 'revealed' &&
  // in the opening, knowing the song already earns the card
  state.result?.type === 'placement' &&
  !state.bonus?.[team];

/** Can `team` still claim the tokens for naming the exact year of the revealed song? */
export const canClaimExactYear = (state: GameState, team: TeamIndex): boolean =>
  !!state.challenges &&
  state.phase === 'revealed' &&
  state.result?.type === 'placement' &&
  !state.exact?.[team];

/** Can the active team trade tokens to skip the current song? */
export const canSkip = (state: GameState): boolean =>
  !!state.challenges &&
  (state.phase === 'placing' || state.phase === 'pending') &&
  tokensOf(state, state.activeTeam) >= SKIP_COST;

/** Team that got the card in this round, or null if it was discarded. */
export function cardOwner(result: RoundResult): TeamIndex | null {
  if (result.type === 'opening') return result.team;
  // results saved before challenges existed have no winner
  return result.winner !== undefined ? result.winner : result.correct ? result.team : null;
}

/**
 * Reveals the current song placed at gap `index` by the active team, optionally
 * challenged by another team at a different gap of the same timeline.
 * The active team wins ties; a challenger only gets the card if the active team was wrong.
 */
function resolve(
  state: GameState,
  index: number,
  by: { team: TeamIndex; index: number } | null,
): GameState {
  const current = state.current!;
  const active = state.activeTeam;
  const team = state.teams[active];
  const correct = isPlacementCorrect(team.timeline, index, current.year);
  const challenge: Challenge | undefined =
    by === null
      ? undefined
      : { ...by, correct: isPlacementCorrect(team.timeline, by.index, current.year) };
  const winner = correct ? active : challenge?.correct ? challenge.team : null;
  let teams = state.teams;
  if (winner === active) {
    teams = withTeam(teams, active, {
      ...team,
      timeline: insertAt(team.timeline, index, current),
    });
  } else if (winner !== null) {
    const challenger = teams[winner];
    teams = withTeam(teams, winner, {
      ...challenger,
      timeline: insertSorted(challenger.timeline, current),
    });
  }
  return {
    ...state,
    phase: 'revealed',
    teams,
    placement: null,
    discarded: winner === null ? [...state.discarded, current] : state.discarded,
    result: { type: 'placement', team: active, index, correct, challenge, winner },
  };
}

/** Team with the most cards, 'draw' if several teams share the lead. */
function decideWinner(teams: Team[]): TeamIndex | 'draw' {
  const counts = teams.map((t) => t.timeline.length);
  const max = Math.max(...counts);
  const leader = counts.indexOf(max);
  return counts.lastIndexOf(max) === leader ? leader : 'draw';
}

function finish(state: GameState): GameState {
  return { ...state, phase: 'finished', current: null, winner: decideWinner(state.teams) };
}

export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'start': {
      const [first, ...deck] = action.songs;
      const base: GameState = {
        ...createInitialState(),
        teams: action.teamNames.map((name) => ({ name, timeline: [] })),
        target: action.target,
        tokens: action.teamNames.map(() => action.tokens ?? 0),
        bonus: action.teamNames.map(() => false),
        exact: action.teamNames.map(() => false),
        challenges: (action.tokens ?? 0) > 0,
      };
      if (!first) return finish(base);
      return { ...base, phase: 'opening', current: first, deck };
    }

    case 'claimOpening': {
      if (state.phase !== 'opening' || !state.current) return state;
      if (action.team === null) {
        return {
          ...state,
          phase: 'revealed',
          discarded: [...state.discarded, state.current],
          result: { type: 'opening', team: null },
        };
      }
      const team = state.teams[action.team];
      return {
        ...state,
        phase: 'revealed',
        activeTeam: action.team,
        teams: withTeam(state.teams, action.team, { ...team, timeline: [state.current] }),
        result: { type: 'opening', team: action.team },
      };
    }

    case 'place': {
      if ((state.phase !== 'placing' && state.phase !== 'pending') || !state.current) return state;
      const { timeline } = state.teams[state.activeTeam];
      if (action.index < 0 || action.index > timeline.length) return state;
      // With challenges on, a placement stays tentative even if the other teams are out of
      // tokens, so every turn works the same way and a mis-tap can still be corrected.
      // The first card of a team can't be wrong, so there is nothing to challenge.
      if (state.challenges && timeline.length > 0) {
        return { ...state, phase: 'pending', placement: action.index };
      }
      return resolve(state, action.index, null);
    }

    case 'reveal': {
      if (state.phase !== 'pending' || state.placement === null) return state;
      return resolve(state, state.placement, null);
    }

    case 'challenge': {
      if (!state.teams[action.team]) return state;
      if (
        state.phase !== 'pending' ||
        state.placement === null ||
        !canChallenge(state, action.team)
      ) {
        return state;
      }
      const { timeline } = state.teams[state.activeTeam];
      if (action.index === state.placement || action.index < 0 || action.index > timeline.length) {
        return state;
      }
      const tokens = addTokens(state, action.team, -1);
      return resolve({ ...state, tokens }, state.placement, {
        team: action.team,
        index: action.index,
      });
    }

    case 'bonus': {
      if (!canClaimBonus(state, action.team)) return state;
      const tokens = addTokens(state, action.team, 1);
      const bonus = withFlag(state, state.bonus, action.team);
      return { ...state, tokens, bonus };
    }

    case 'exactYear': {
      if (!canClaimExactYear(state, action.team)) return state;
      const tokens = addTokens(state, action.team, EXACT_YEAR_TOKENS);
      const exact = withFlag(state, state.exact, action.team);
      return { ...state, tokens, exact };
    }

    case 'skip': {
      if (!canSkip(state) || !state.current) return state;
      const tokens = addTokens(state, state.activeTeam, -SKIP_COST);
      const discarded = [...state.discarded, state.current];
      const [next, ...deck] = state.deck;
      if (!next) return finish({ ...state, tokens, discarded });
      // same team stays on turn with a fresh song
      return {
        ...state,
        phase: 'placing',
        tokens,
        discarded,
        current: next,
        deck,
        placement: null,
      };
    }

    case 'unavailable': {
      const hidden =
        state.phase === 'opening' || state.phase === 'placing' || state.phase === 'pending';
      // the id guards against a late audio error for a song that is already gone
      if (!hidden || state.current?.id !== action.id) return state;
      const [next, ...deck] = state.deck;
      if (!next) return finish(state);
      // nobody has heard it, so the same team simply gets the next song
      return {
        ...state,
        phase: state.phase === 'opening' ? 'opening' : 'placing',
        current: next,
        deck,
        placement: null,
      };
    }

    case 'next': {
      if (state.phase !== 'revealed' || !state.result) return state;
      if (state.teams.some((t) => t.timeline.length >= state.target)) return finish(state);
      const [next, ...deck] = state.deck;
      if (!next) return finish(state);
      const openingUnclaimed = state.result.type === 'opening' && state.result.team === null;
      return {
        ...state,
        phase: openingUnclaimed ? 'opening' : 'placing',
        activeTeam: openingUnclaimed
          ? state.activeTeam
          : (state.activeTeam + 1) % state.teams.length,
        current: next,
        deck,
        placement: null,
        bonus: state.teams.map(() => false),
        exact: state.teams.map(() => false),
        result: null,
      };
    }
  }
}
