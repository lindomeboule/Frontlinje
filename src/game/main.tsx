import { StrictMode, useCallback, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { loadKey, parseRoute, storeKey } from '../net/routes';
import { App } from './App';
import { CreateMatch } from './lobby/CreateMatch';
import { Help } from './lobby/Help';
import { Home } from './lobby/Home';
import { JoinMatch } from './lobby/JoinMatch';
import { ErrorText, LobbyMap, LobbyPanel, secondaryButton } from './lobby/LobbyParts';
import { WaitingRoom } from './lobby/WaitingRoom';
import { MatchApp } from './MatchApp';
import { NO_KEY } from './lobby/text';
import './styles.css';

/** A match the player is in: the waiting room until the start, then the match itself. */
function PlayRoute({ code, hashKey }: { code: string; hashKey: string | null }) {
  // a key from the link is kept in this browser; the link itself keeps its hash so it can be copied again
  const key = useMemo(() => {
    if (hashKey) storeKey(code, hashKey);
    return hashKey ?? loadKey(code);
  }, [code, hashKey]);
  const [started, setStarted] = useState(false);
  const onStarted = useCallback(() => setStarted(true), []);

  if (!key) {
    return (
      <div className="flex h-full flex-col">
        <main className="relative min-h-0 flex-1">
          <LobbyMap choice={null} />
          <LobbyPanel label={NO_KEY.label} title={`Match ${code}`}>
            <ErrorText>{NO_KEY.message}</ErrorText>
            <a href={`/m/${code}`} className={secondaryButton}>
              {NO_KEY.toInvite}
            </a>
          </LobbyPanel>
        </main>
      </div>
    );
  }
  return started ? <MatchApp code={code} playerKey={key} /> : <WaitingRoom code={code} playerKey={key} onStarted={onStarted} />;
}

function Root() {
  const route = useMemo(() => parseRoute(window.location.pathname, window.location.hash), []);
  if (route.kind === 'invite') return <JoinMatch code={route.code} />;
  if (route.kind === 'play') return <PlayRoute code={route.code} hashKey={route.key} />;
  if (route.kind === 'create') return <CreateMatch />;
  if (route.kind === 'single') return <App />;
  if (route.kind === 'help') return <Help />;
  return <Home />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
