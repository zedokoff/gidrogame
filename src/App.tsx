
import { useState } from "react";
import Game from "./components/Game";
import Menu, { Session } from "./components/Menu";

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [notice, setNotice] = useState("");
  const [n, setN] = useState(0);

  if (session) {
    return (
      <Game
        key={n}
        session={session}
        onExit={(m) => {
          setSession(null);
          setNotice(m ?? "");
        }}
      />
    );
  }
  return (
    <Menu
      notice={notice}
      onStart={(s) => {
        setNotice("");
        setN((v) => v + 1);
        setSession(s);
      }}
    />
  );
}
