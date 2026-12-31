export interface Song {
  id: string;
  title: string;
  artist: string;
  /** Original release year (manually verified, not taken from Spotify). */
  year: number;
  genre: string;
  /** Further genres the song can also be filtered by. */
  moreGenres?: string[];
  /** Optional: pin an exact Spotify track. Otherwise it is resolved via search. */
  spotifyUri?: string;
}

/** Index into `GameState.teams` (2 to 4 teams, in turn order). */
export type TeamIndex = number;

export interface Team {
  name: string;
  /** Always sorted by year (ascending). */
  timeline: Song[];
}

/** 'pending': the active team has placed the song tentatively, another team may challenge. */
export type Phase = 'opening' | 'placing' | 'pending' | 'revealed' | 'finished';

export interface Challenge {
  team: TeamIndex;
  /** Gap in the active team's timeline the challenging team picked. */
  index: number;
  correct: boolean;
}

export type RoundResult =
  | { type: 'opening'; team: TeamIndex | null }
  | {
      type: 'placement';
      team: TeamIndex;
      index: number;
      correct: boolean;
      challenge?: Challenge;
      /** Team that got the card (missing in results saved before challenges existed). */
      winner?: TeamIndex | null;
    };

export interface GameState {
  phase: Phase;
  teams: Team[];
  /** Team whose turn it is (only meaningful in 'placing', 'pending' and 'revealed'). */
  activeTeam: TeamIndex;
  /** Song currently being played, null when the game is over. */
  current: Song | null;
  /** Songs still to be played, next one first. */
  deck: Song[];
  discarded: Song[];
  /** Number of cards needed to win. */
  target: number;
  /** Tentative gap picked by the active team (phase 'pending'). */
  placement: number | null;
  /** Challenge tokens left per team. Missing in games saved before challenges existed. */
  tokens?: number[];
  /** Challenges are enabled (tokens at start > 0). Missing in older saved games. */
  challenges?: boolean;
  /** Per team: bonus token for naming title and artist already claimed this round. */
  bonus?: boolean[];
  /** Per team: tokens for naming the exact year already claimed this round. */
  exact?: boolean[];
  result: RoundResult | null;
  winner: TeamIndex | 'draw' | null;
}

export type GameAction =
  | {
      type: 'start';
      teamNames: string[];
      songs: Song[];
      target: number;
      /** Challenge tokens per team (0 = no challenges). */
      tokens?: number;
    }
  | { type: 'claimOpening'; team: TeamIndex | null }
  | { type: 'place'; index: number }
  | { type: 'reveal' }
  /** `team` challenges the tentative placement (one challenge per song, first come first served). */
  | { type: 'challenge'; team: TeamIndex; index: number }
  /** Team named title and artist: one extra challenge token. */
  | { type: 'bonus'; team: TeamIndex }
  /** Team named the exact year: two extra challenge tokens. */
  | { type: 'exactYear'; team: TeamIndex }
  /** Active team trades tokens to skip the current song and get the next one. */
  | { type: 'skip' }
  /** The current song can't be played (e.g. not on Spotify): replace it for free. */
  | { type: 'unavailable'; id: string }
  | { type: 'next' };
