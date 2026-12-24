import type { GameState, Input } from "./types";

export const GAME_PATH = "/ws";
export const CODE_LENGTH = 6;
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export type Options = { water: boolean; shovel: boolean };
export type JoinRequest = ({ type: "create" } & Options) | { type: "join"; code: string };
export type ClientMessage =
  | JoinRequest
  | { type: "ready" }
  | { type: "input"; input: Input }
  | { type: "ping"; time: number };

export type ServerMessage =
  | { type: "created"; code: string }
  | { type: "start"; id: 0 | 1; seed: number; state: GameState }
  | { type: "frame"; state: GameState; events: unknown[][] }
  | { type: "pong"; time: number };

export const Close = {
  missing: 4001,
  full: 4002,
  left: 4003,
  expired: 4004,
  busy: 4005,
  invalid: 4006,
  slow: 4007,
} as const;
