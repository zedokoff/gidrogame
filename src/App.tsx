import { useState } from "react";
import Game from "./components/Game";
import Menu, { type Session } from "./components/Menu";

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [notice, setNotice] = useState("");

  function exit(message = "") {
    setSession(null);
    setNotice(message);
  }

  function start(next: Session) {
    if (next.mode === "online") next.peer.onClose = exit;
    setNotice("");
    setSession(next);
  }

  if (!session) return <Menu notice={notice} onStart={start} />;

  // StrictMode повторно запускает эффекты Game. Закрываем сокет только при выходе из матча.
  return (
    <Game
      session={session}
      onExit={() => {
        if (session.mode === "online") session.peer.close();
        exit();
      }}
    />
  );
}
