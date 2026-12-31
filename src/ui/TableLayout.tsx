import { useState, type Dispatch, type ReactNode } from 'react';
import {
  canChallenge,
  canClaimBonus,
  canClaimExactYear,
  canSkip,
  cardOwner,
  EXACT_YEAR_TOKENS,
  teamOrder,
  SKIP_COST,
  tokensOf,
} from '../game/engine';
import type { GameAction, GameState, TeamIndex } from '../game/types';
import { Timeline } from './Timeline';

interface Props {
  game: GameState;
  dispatch: Dispatch<GameAction>;
  hidden: boolean;
  /** Center controls (play/pause, host hint, errors, menu). */
  controls: ReactNode;
  onNext: () => void;
  onExit: () => void;
}

/**
 * Seats per team count, as [far side, near side] from left to right. The turn
 * order (0, 1, 2, …) runs clockwise around the tablet, starting at the near left.
 */
const SEATS: Record<number, [TeamIndex[], TeamIndex[]]> = {
  2: [[1], [0]],
  3: [[1], [0, 2]],
  4: [
    [1, 2],
    [0, 3],
  ],
};

/**
 * Tablet lies flat between the teams: each team gets an area on the side it
 * sits at, the far side is rotated by 180°. Shared controls sit in the middle.
 */
export function TableLayout({ game, dispatch, hidden, controls, onNext, onExit }: Props) {
  const finished = game.phase === 'finished';
  // challenging team, bound to the song so the mode ends with the round
  const [challenge, setChallenge] = useState<{ songId: string; team: TeamIndex } | null>(null);
  const challenger =
    game.phase === 'pending' && challenge?.songId === game.current?.id
      ? (challenge?.team ?? null)
      : null;
  const setChallenger = (team: TeamIndex | null) =>
    setChallenge(team !== null && game.current ? { songId: game.current.id, team } : null);
  const [far, near] = SEATS[game.teams.length];
  const area = (team: TeamIndex, crowded: boolean, flipped?: boolean) => (
    <TeamArea
      key={team}
      team={team}
      game={game}
      dispatch={dispatch}
      onNext={onNext}
      challenger={challenger}
      setChallenger={setChallenger}
      crowded={crowded}
      flipped={flipped}
    />
  );
  return (
    <main className="game table">
      <div className={`side seats-${far.length}`}>
        {far.map((team) => area(team, far.length > 1, true))}
      </div>
      <section className="center">
        {!finished && hidden && <span className="disc">?</span>}
        {!finished && controls}
        {game.phase === 'opening' && (
          <button
            type="button"
            className="btn secondary"
            onClick={() => dispatch({ type: 'claimOpening', team: null })}
          >
            Keiner
          </button>
        )}
        {finished && (
          <button type="button" className="btn primary big" onClick={onExit}>
            Neues Spiel
          </button>
        )}
      </section>
      <div className={`side seats-${near.length}`}>
        {near.map((team) => area(team, near.length > 1))}
      </div>
    </main>
  );
}

interface AreaProps {
  team: TeamIndex;
  game: GameState;
  dispatch: Dispatch<GameAction>;
  onNext: () => void;
  /** Team that is picking a gap for its challenge, if any. */
  challenger: TeamIndex | null;
  setChallenger: (team: TeamIndex | null) => void;
  /** Shares its side with another team: only show years, so the whole timeline fits. */
  crowded: boolean;
  flipped?: boolean;
}

function TeamArea({
  crowded,
  team,
  game,
  dispatch,
  onNext,
  challenger,
  setChallenger,
  flipped,
}: AreaProps) {
  const { phase, teams, activeTeam, result, current, placement } = game;
  const own = teams[team];
  const challenging = challenger !== null;
  const isActive = activeTeam === team;
  const onTurn =
    (phase === 'placing' ||
      phase === 'pending' ||
      (phase === 'revealed' && result?.type === 'placement')) &&
    isActive;
  const tokens = tokensOf(game, team);
  const showTokens = !!game.challenges || teamOrder(game).some((i) => tokensOf(game, i) > 0);
  // the challenging team picks a gap in the active team's timeline, shown in its own area
  const pickForChallenge = challenger === team;

  return (
    <section
      className={`half team-${team} ${flipped ? 'flipped' : ''} ${onTurn ? 'active' : ''}`}
      aria-label={own.name}
    >
      <header className="half-head">
        <h2>{own.name}</h2>
        {onTurn && <span className="badge">Am Zug</span>}
        {showTokens && (
          <span className="tokens" title="Einspruch-Jetons">
            ✋ {tokens}
          </span>
        )}
        <span className="count">
          {own.timeline.length}
          <small>/{game.target}</small>
        </span>
      </header>

      <div className="half-status">
        {phase === 'revealed' && current && (
          <div className="reveal">
            <span className="year">{current.year}</span>
            <span className="song">
              <span className="title">{current.title}</span>
              <span className="artist">{current.artist}</span>
            </span>
          </div>
        )}
        <p className={`lead ${statusTone(game, team)}`}>{statusText(game, team, challenger)}</p>
        {phase === 'opening' && (
          <button
            type="button"
            className={`btn big team-${team}`}
            onClick={() => dispatch({ type: 'claimOpening', team })}
          >
            {own.name} wusste es
          </button>
        )}
        {phase === 'pending' && isActive && !challenging && (
          <button
            type="button"
            className="btn primary"
            onClick={() => dispatch({ type: 'reveal' })}
          >
            Aufdecken
          </button>
        )}
        {phase === 'pending' && !isActive && (!challenging || pickForChallenge) && (
          <button
            type="button"
            className={challenging ? 'btn secondary' : `btn big team-${team}`}
            disabled={!challenging && !canChallenge(game, team)}
            onClick={() => setChallenger(challenging ? null : team)}
          >
            {challenging ? 'Abbrechen' : canChallenge(game, team) ? 'Einspruch!' : 'Keine Jetons'}
          </button>
        )}
        {(phase === 'placing' || phase === 'pending') &&
          isActive &&
          !challenging &&
          game.challenges && (
            <button
              type="button"
              className="btn secondary"
              disabled={!canSkip(game)}
              onClick={() => dispatch({ type: 'skip' })}
            >
              Lied überspringen −{SKIP_COST} ✋
            </button>
          )}
        {canClaimExactYear(game, team) && (
          <button
            type="button"
            className={`btn team-${team}`}
            onClick={() => dispatch({ type: 'exactYear', team })}
          >
            Jahr genau gewusst +{EXACT_YEAR_TOKENS} ✋
          </button>
        )}
        {phase === 'revealed' && game.exact?.[team] && (
          <p className="bonus">+{EXACT_YEAR_TOKENS} Jetons!</p>
        )}
        {canClaimBonus(game, team) && (
          <button
            type="button"
            className={`btn team-${team}`}
            onClick={() => dispatch({ type: 'bonus', team })}
          >
            Titel & Interpret gewusst +1 ✋
          </button>
        )}
        {phase === 'revealed' && game.bonus?.[team] && <p className="bonus">+1 Jeton!</p>}
        {phase === 'revealed' && (
          <button type="button" className="btn primary" onClick={onNext}>
            Weiter
          </button>
        )}
      </div>

      {pickForChallenge ? (
        <>
          <h3 className="challenge-head">Zeitleiste von {teams[activeTeam].name}</h3>
          <Timeline
            songs={teams[activeTeam].timeline}
            wrap
            compact={crowded}
            markedGap={placement ?? undefined}
            onPick={(index) => {
              setChallenger(null);
              dispatch({ type: 'challenge', team, index });
            }}
          />
        </>
      ) : (
        <Timeline
          songs={own.timeline}
          wrap
          compact={crowded}
          highlightId={
            phase === 'revealed' && result && cardOwner(result) === team ? current?.id : undefined
          }
          markedGap={phase === 'pending' && isActive ? (placement ?? undefined) : undefined}
          onPick={
            // the placement is locked while another team picks its challenge
            (phase === 'placing' || phase === 'pending') && isActive && !challenging
              ? (index) => dispatch({ type: 'place', index })
              : undefined
          }
        />
      )}
    </section>
  );
}

function statusTone(game: GameState, team: TeamIndex): string {
  const { phase, result, winner } = game;
  if (phase === 'revealed' && result?.type === 'placement') {
    const owner = cardOwner(result);
    // a successful challenge is good news only for the challenger
    if (result.challenge && owner !== null) {
      if (owner === team) return 'good';
      return team === result.team || team === result.challenge.team ? 'bad' : '';
    }
    return owner === null ? 'bad' : 'good';
  }
  if (phase === 'finished' && winner !== 'draw') return winner === team ? 'good' : '';
  return '';
}

/** Status line from the perspective of the team sitting at this area. */
function statusText(game: GameState, team: TeamIndex, challenger: TeamIndex | null): string {
  const { phase, teams, activeTeam, result, winner } = game;
  const activeName = teams[activeTeam].name;
  switch (phase) {
    case 'opening':
      return 'Wer kennt Titel oder Interpret? Das Team bekommt die erste Karte.';
    case 'placing':
      return activeTeam === team
        ? 'Ihr seid dran: Wann ist das Lied erschienen? Tippt auf die passende Stelle.'
        : `${activeName} ist dran.`;
    case 'pending':
      if (challenger !== null && challenger !== team) {
        return `${teams[challenger].name} erhebt Einspruch …`;
      }
      if (activeTeam === team) {
        return 'Eingeordnet! Ihr könnt die Stelle noch ändern, dann aufdecken.';
      }
      if (challenger === team) {
        return `Tippt auf die Stelle bei ${activeName}, an der das Lied eurer Meinung nach liegt.`;
      }
      return canChallenge(game, team)
        ? `${activeName} hat eingeordnet. Liegen sie falsch? Mit einem Einspruch-Jeton könnt ihr die Karte holen.`
        : `${activeName} hat eingeordnet. Ihr habt keine Einspruch-Jetons mehr.`;
    case 'revealed': {
      if (!result) return '';
      if (result.type === 'opening') {
        if (result.team === null) return 'Keiner wusste es – das Lied wird verworfen.';
        return result.team === team
          ? 'Ihr bekommt die erste Karte!'
          : `${teams[result.team].name} bekommt die erste Karte!`;
      }
      const owner = cardOwner(result);
      if (result.challenge) {
        if (owner === null) return 'Beide falsch – die Karte wird verworfen.';
        if (owner !== result.team) {
          return owner === team
            ? 'Einspruch erfolgreich! Ihr bekommt die Karte.'
            : `Leider falsch – ${teams[owner].name} bekommt die Karte durch Einspruch.`;
        }
        return owner === team
          ? 'Richtig! Einspruch abgewiesen, ihr behaltet die Karte.'
          : `Einspruch abgewiesen – ${teams[owner].name} behält die Karte.`;
      }
      if (owner === null) return 'Leider falsch – die Karte wird verworfen.';
      return owner === team
        ? 'Richtig! Ihr behaltet die Karte.'
        : `Richtig! ${teams[owner].name} behält die Karte.`;
    }
    case 'finished':
      if (winner === 'draw') return 'Unentschieden!';
      if (winner === null) return '';
      return winner === team ? 'Ihr habt gewonnen!' : `${teams[winner].name} gewinnt!`;
  }
}
