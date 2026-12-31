import { useEffect, useState, type Dispatch } from 'react';
import { AudioError, type AudioProvider } from '../audio/AudioProvider';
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
import type { Layout } from '../settings';
import { Fireworks } from './Fireworks';
import { FullscreenButton } from './FullscreenButton';
import { TableLayout } from './TableLayout';
import { Timeline } from './Timeline';
import { useWakeLock } from './useWakeLock';

interface Props {
  game: GameState;
  dispatch: Dispatch<GameAction>;
  provider: AudioProvider;
  layout: Layout;
  onExit: () => void;
}

export function GameScreen({ game, dispatch, provider, layout, onExit }: Props) {
  useWakeLock();
  const { phase, current, teams, activeTeam, result, placement } = game;
  const [audioError, setAudioError] = useState<string | null>(null);
  const [showHost, setShowHost] = useState(false);
  // challenging team (classic layout), bound to the song so the mode ends with the round
  const [challenge, setChallenge] = useState<{ songId: string; team: TeamIndex } | null>(null);
  const challenger =
    phase === 'pending' && challenge?.songId === current?.id ? (challenge?.team ?? null) : null;
  const challenging = challenger !== null;
  const order = teamOrder(game);
  const hidden = phase === 'opening' || phase === 'placing' || phase === 'pending';
  const turnOf =
    phase === 'placing' ||
    phase === 'pending' ||
    (phase === 'revealed' && result?.type === 'placement')
      ? activeTeam
      : null;
  const showTokens = !!game.challenges || order.some((i) => tokensOf(game, i) > 0);

  const reportError = (e: Error) => setAudioError(e.message);

  /** Plays the current song; songs missing on Spotify are replaced by the next one. */
  const play = () => {
    if (!current) return;
    const { id } = current;
    provider.play(current).then(
      () => setAudioError(null),
      (e: Error) => {
        if (e instanceof AudioError && e.code === 'not-found') {
          setAudioError('Lied nicht auf Spotify gefunden – nächstes Lied');
          dispatch({ type: 'unavailable', id });
        } else {
          setAudioError(e.message);
        }
      },
    );
  };

  const pause = () => {
    provider.pause().catch(reportError);
  };

  // start the music whenever a new song comes up
  const currentId = current?.id;
  useEffect(() => {
    if (!current || !hidden) return;
    play();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId]);

  useEffect(() => {
    if (phase === 'finished') provider.pause().catch(() => {});
  }, [phase, provider]);

  const next = () => {
    setShowHost(false);
    dispatch({ type: 'next' });
  };

  // the game is saved, so leaving needs no confirmation
  const exit = () => {
    pause();
    onExit();
  };

  if (layout === 'table') {
    return (
      <>
        {phase === 'finished' && <Fireworks />}
        <TableLayout
          game={game}
          dispatch={dispatch}
          hidden={hidden}
          onNext={next}
          onExit={onExit}
          controls={
            <>
              <button type="button" className="btn" onClick={play}>
                ▶ Von vorne
              </button>
              <button type="button" className="btn" onClick={pause}>
                ❚❚ Pause
              </button>
              {provider.kind === 'mock' && current && hidden && (
                <button type="button" className="btn link" onClick={() => setShowHost((v) => !v)}>
                  {showHost
                    ? `${current.artist} – ${current.title}`
                    : 'Titel für Spielleitung zeigen'}
                </button>
              )}
              <div className="row">
                <FullscreenButton />
                <button type="button" className="btn small" onClick={exit}>
                  Menü
                </button>
              </div>
              {audioError && (
                <p className="error" role="alert">
                  {audioError}
                </p>
              )}
            </>
          }
        />
      </>
    );
  }

  return (
    <main className="game">
      {phase === 'finished' && <Fireworks />}
      <header className={`scoreboard teams-${teams.length}`}>
        {order.map((i) => (
          <div key={i} className={`score team-${i} ${turnOf === i ? 'active' : ''}`}>
            <span className="name">
              {teams[i].name}
              {showTokens && (
                <small className="tokens" title="Einspruch-Jetons">
                  {' '}
                  ✋ {tokensOf(game, i)}
                </small>
              )}
            </span>
            <span className="count">
              {teams[i].timeline.length}
              <small>/{game.target}</small>
            </span>
          </div>
        ))}
        <div className="exit row">
          <FullscreenButton />
          <button type="button" className="btn small" onClick={exit}>
            Menü
          </button>
        </div>
      </header>

      {phase === 'finished' ? (
        <Finished game={game} onExit={onExit} />
      ) : (
        <>
          <section className="stage">
            <div className={`mystery ${hidden ? '' : 'open'}`}>
              {hidden ? (
                <>
                  <span className="q">?</span>
                  <div className="row">
                    <button type="button" className="btn" onClick={play}>
                      ▶ Von vorne
                    </button>
                    <button type="button" className="btn" onClick={pause}>
                      ❚❚ Pause
                    </button>
                  </div>
                  {provider.kind === 'mock' && current && (
                    <button
                      type="button"
                      className="btn link"
                      onClick={() => setShowHost((v) => !v)}
                    >
                      {showHost
                        ? `${current.artist} – ${current.title}`
                        : 'Titel für Spielleitung zeigen'}
                    </button>
                  )}
                </>
              ) : (
                current && (
                  <>
                    <span className="year big">{current.year}</span>
                    <span className="title">{current.title}</span>
                    <span className="artist">{current.artist}</span>
                  </>
                )
              )}
            </div>
            <div className="instructions">
              <Instructions game={game} challenger={challenger} />
              {audioError && (
                <p className="error" role="alert">
                  {audioError}{' '}
                  <button type="button" className="btn small" onClick={play}>
                    Nochmal versuchen
                  </button>
                </p>
              )}
              {phase === 'opening' && (
                <div className="row">
                  {order.map((i) => (
                    <button
                      type="button"
                      key={i}
                      className={`btn big team-${i}`}
                      onClick={() => dispatch({ type: 'claimOpening', team: i })}
                    >
                      {teams[i].name} wusste es
                    </button>
                  ))}
                  <button
                    type="button"
                    className="btn big secondary"
                    onClick={() => dispatch({ type: 'claimOpening', team: null })}
                  >
                    Keiner
                  </button>
                </div>
              )}
              {phase === 'pending' && (
                <div className="row">
                  {!challenging && (
                    <button
                      type="button"
                      className="btn primary big"
                      onClick={() => dispatch({ type: 'reveal' })}
                    >
                      Aufdecken
                    </button>
                  )}
                  {challenging ? (
                    <button
                      type="button"
                      className="btn big secondary"
                      onClick={() => setChallenge(null)}
                    >
                      Abbrechen
                    </button>
                  ) : (
                    teamOrder(game, activeTeam)
                      .slice(1)
                      .map((i) => (
                        <button
                          type="button"
                          key={i}
                          className={`btn big team-${i}`}
                          disabled={!canChallenge(game, i)}
                          onClick={() => current && setChallenge({ songId: current.id, team: i })}
                        >
                          {canChallenge(game, i)
                            ? `Einspruch! (${teams[i].name})`
                            : `${teams[i].name}: keine Jetons`}
                        </button>
                      ))
                  )}
                </div>
              )}
              {(phase === 'placing' || phase === 'pending') && game.challenges && !challenging && (
                <button
                  type="button"
                  className={`btn team-${activeTeam}`}
                  disabled={!canSkip(game)}
                  onClick={() => dispatch({ type: 'skip' })}
                >
                  {teams[activeTeam].name}: Lied überspringen −{SKIP_COST} ✋
                </button>
              )}
              {phase === 'revealed' && game.challenges && result?.type === 'placement' && (
                <div className="row">
                  {order.map((i) =>
                    canClaimExactYear(game, i) ? (
                      <button
                        type="button"
                        key={i}
                        className={`btn team-${i}`}
                        onClick={() => dispatch({ type: 'exactYear', team: i })}
                      >
                        {teams[i].name}: Jahr genau gewusst +{EXACT_YEAR_TOKENS} ✋
                      </button>
                    ) : (
                      <span key={i} className="bonus">
                        {teams[i].name}: +{EXACT_YEAR_TOKENS} Jetons!
                      </span>
                    ),
                  )}
                </div>
              )}
              {phase === 'revealed' && game.challenges && result?.type === 'placement' && (
                <div className="row">
                  {order.map((i) =>
                    canClaimBonus(game, i) ? (
                      <button
                        type="button"
                        key={i}
                        className={`btn team-${i}`}
                        onClick={() => dispatch({ type: 'bonus', team: i })}
                      >
                        {teams[i].name}: Titel & Interpret gewusst +1 ✋
                      </button>
                    ) : (
                      <span key={i} className="bonus">
                        {teams[i].name}: +1 Jeton!
                      </span>
                    ),
                  )}
                </div>
              )}
              {phase === 'revealed' && (
                <button type="button" className="btn primary big" onClick={next}>
                  Weiter
                </button>
              )}
            </div>
          </section>

          <section className="timelines">
            {teamOrder(game, activeTeam).map((i, pos) => (
              <div key={i} className={`timeline-row team-${i} ${pos === 0 ? 'main' : ''}`}>
                <h3>{teams[i].name}</h3>
                <Timeline
                  songs={teams[i].timeline}
                  compact={pos !== 0}
                  highlightId={
                    phase === 'revealed' && result && cardOwner(result) === i
                      ? current?.id
                      : undefined
                  }
                  markedGap={
                    phase === 'pending' && pos === 0 ? (placement ?? undefined) : undefined
                  }
                  onPick={
                    (phase === 'placing' || phase === 'pending') && pos === 0
                      ? (index) => {
                          if (challenger === null) return dispatch({ type: 'place', index });
                          setChallenge(null);
                          dispatch({ type: 'challenge', team: challenger, index });
                        }
                      : undefined
                  }
                />
              </div>
            ))}
          </section>
        </>
      )}
    </main>
  );
}

function Instructions({ game, challenger }: { game: GameState; challenger: TeamIndex | null }) {
  const { phase, teams, activeTeam, result, current } = game;
  if (phase === 'opening') {
    return (
      <p className="lead">Wer kennt Titel oder Interpret? Das Team bekommt die erste Karte.</p>
    );
  }
  if (phase === 'placing') {
    return (
      <p className="lead">
        <strong>{teams[activeTeam].name}</strong> ist dran: Wann ist das Lied erschienen? Tippt auf
        die passende Stelle in eurer Zeitleiste.
      </p>
    );
  }
  if (phase === 'pending') {
    const others = teamOrder(game, activeTeam).slice(1);
    const able = others.filter((i) => canChallenge(game, i));
    return challenger !== null ? (
      <p className="lead">
        <strong>{teams[challenger].name}</strong> erhebt Einspruch: Tippt auf die Stelle in der
        Zeitleiste von {teams[activeTeam].name}, an der das Lied eurer Meinung nach liegt.
      </p>
    ) : (
      <p className="lead">
        <strong>{teams[activeTeam].name}</strong> hat eingeordnet (die Stelle kann noch geändert
        werden).{' '}
        {able.length === 0
          ? 'Niemand sonst hat noch Einspruch-Jetons.'
          : able.length === 1
            ? `${teams[able[0]].name} kann mit einem Jeton Einspruch erheben.`
            : 'Die anderen Teams können mit einem Jeton Einspruch erheben – wer zuerst tippt.'}
      </p>
    );
  }
  if (phase === 'revealed' && result) {
    if (result.type === 'opening') {
      return (
        <p className="lead">
          {result.team === null
            ? 'Keiner wusste es – das Lied wird verworfen.'
            : `${teams[result.team].name} bekommt die erste Karte!`}
        </p>
      );
    }
    const owner = cardOwner(result);
    if (owner === null) {
      return (
        <p className="lead bad">
          {result.challenge ? 'Beide falsch' : 'Leider falsch'} – das Lied ist von {current?.year}.
          Die Karte wird verworfen.
        </p>
      );
    }
    if (owner !== result.team) {
      return (
        <p className="lead good">
          Einspruch erfolgreich! Das Lied ist von {current?.year}, {teams[owner].name} bekommt die
          Karte.
        </p>
      );
    }
    return (
      <p className="lead good">
        Richtig!{result.challenge && ' Einspruch abgewiesen.'} {teams[owner].name} behält die Karte.
      </p>
    );
  }
  return null;
}

function Finished({ game, onExit }: { game: GameState; onExit: () => void }) {
  const { winner, teams } = game;
  return (
    <section className="finished">
      <h2>
        {winner === 'draw' ? 'Unentschieden!' : winner !== null && `${teams[winner].name} gewinnt!`}
      </h2>
      <div className="timelines">
        {teams.map((team, i) => (
          <div key={i} className={`timeline-row main team-${i}`}>
            <h3>
              {team.name} – {team.timeline.length} Karten
            </h3>
            <Timeline songs={team.timeline} />
          </div>
        ))}
      </div>
      <button type="button" className="btn primary big" onClick={onExit}>
        Neues Spiel
      </button>
    </section>
  );
}
