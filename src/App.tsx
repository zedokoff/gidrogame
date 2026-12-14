import { useEffect } from "react";
import { MARKUP } from "./game/markup";
import { startGame } from "./game/game";
import "./game/game.css";

export default function App() {
  useEffect(() => {
    startGame();
  }, []);
  return <div dangerouslySetInnerHTML={{ __html: MARKUP }} />;
}
