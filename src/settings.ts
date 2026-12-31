import { allSongs, listGenres } from './data/pool';
import { DEFAULT_TARGET, MAX_TEAMS, MIN_TEAMS } from './game/engine';
import { readJson, writeJson } from './storage';

export type AudioMode = 'spotify' | 'mock';
/** 'table': tablet lies between the teams, each team has its own area facing it. */
export type Layout = 'table' | 'classic';

export interface Settings {
  /** Number of teams playing (2 to 4). */
  teamCount: number;
  /** Always MAX_TEAMS names, so names survive changing the team count. */
  teamNames: string[];
  target: number;
  /** Challenge tokens per team (0 = no challenges). */
  challengeTokens: number;
  genres: string[];
  decades: number[];
  audio: AudioMode;
  deviceId: string | null;
  layout: Layout;
}

const KEY = 'mmq.settings';

export const defaultSettings: Settings = {
  teamCount: MIN_TEAMS,
  teamNames: ['Team A', 'Team B', 'Team C', 'Team D'],
  target: DEFAULT_TARGET,
  challengeTokens: 3,
  genres: [],
  decades: [],
  audio: 'spotify',
  deviceId: null,
  layout: 'table',
};

export function loadSettings(): Settings {
  const settings = { ...defaultSettings, ...readJson<Settings>(KEY) };
  // Drop genres that no longer exist in songs.json (e.g. after the song list changed).
  const known = listGenres(allSongs);
  return {
    ...settings,
    teamCount: Math.min(MAX_TEAMS, Math.max(MIN_TEAMS, settings.teamCount)),
    // settings saved before 3 and 4 teams existed only have two names
    teamNames: defaultSettings.teamNames.map((name, i) => settings.teamNames[i] ?? name),
    genres: settings.genres.filter((g) => known.includes(g)),
  };
}

export const saveSettings = (settings: Settings): void => writeJson(KEY, settings);
