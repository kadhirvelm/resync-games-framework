"use client";

import { Check, Copy, Crown, LogOut, Play, Users, X } from "lucide-react";
import { useState } from "react";
import type {
  MultiplayerRoomState,
  MultiplayerRoomStatus,
} from "@/services/multiplayer";
import {
  getCoopEnemyHealthMultiplier,
  MAX_COOP_PLAYERS,
  type WanderersCoopState,
} from "../logic/coopMultiplayer";
import styles from "../TheWanderersExperience.module.scss";

interface CoopLobbyModalProps {
  error: string | null;
  isHost: boolean;
  localPlayerId: string;
  onClose: () => void;
  onCreateRoom: () => Promise<void>;
  onJoinRoom: (roomCode: string) => Promise<void>;
  onLeaveRoom: () => Promise<void>;
  onStartRun: () => Promise<void>;
  room: MultiplayerRoomState<WanderersCoopState> | null;
  status: MultiplayerRoomStatus;
}

/**
 * Lightweight 1–4 player co-op lobby modal powered by the shared
 * `useMultiplayerRoom` gateway. Supports creating a room, joining by code,
 * viewing party seats & scaling, and launching a co-op run.
 * @param props - Room state, connection status, and lobby action callbacks
 * @returns Accessible co-op lobby dialog
 */
export function CoopLobbyModal({
  error,
  isHost,
  localPlayerId,
  onClose,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onStartRun,
  room,
  status,
}: CoopLobbyModalProps) {
  const [joinCode, setJoinCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  const playerCount = room ? room.players.length : 1;
  const hpMult = getCoopEnemyHealthMultiplier(playerCount);

  const handleCopyCode = async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(room.id);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const handleCreate = async () => {
    setBusy(true);
    try {
      await onCreateRoom();
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = joinCode.trim().toUpperCase();
    if (!trimmed) return;
    setBusy(true);
    try {
      await onJoinRoom(trimmed);
    } finally {
      setBusy(false);
    }
  };

  const handleStart = async () => {
    setBusy(true);
    try {
      await onStartRun();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleLeave = async () => {
    setBusy(true);
    try {
      await onLeaveRoom();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.menuBackdrop}>
      <div
        aria-labelledby="wanderers-coop-title"
        aria-modal="true"
        className={styles.menuCard}
        role="dialog"
      >
        <div className={styles.coopHeaderRow}>
          <div>
            <span className={styles.menuKicker}>
              1–{MAX_COOP_PLAYERS} Player Co-op
            </span>
            <h2 className={styles.menuTitle} id="wanderers-coop-title">
              Party Lobby
            </h2>
          </div>
          <button
            aria-label="Close co-op lobby"
            className={styles.coopCloseBtn}
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" size={16} />
          </button>
        </div>

        <p className={styles.menuBody}>
          Downed teammates enter a revive circle instead of ending the run. You
          only lose if everyone falls at once.
        </p>

        {error ? <p className={styles.coopError}>{error}</p> : null}

        {!room ? (
          <div className={styles.coopActions}>
            <button
              className={styles.menuPrimary}
              disabled={busy || status === "connecting"}
              onClick={() => void handleCreate()}
              type="button"
            >
              <Users aria-hidden="true" size={15} />
              {busy ? "Creating..." : "Create Co-op Room (Up to 4)"}
            </button>

            <form
              className={styles.coopJoinForm}
              onSubmit={(e) => void handleJoin(e)}
            >
              <input
                aria-label="Room code"
                className={styles.coopInput}
                maxLength={12}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder="Enter room code..."
                type="text"
                value={joinCode}
              />
              <button
                className={styles.menuItem}
                disabled={busy || !joinCode.trim()}
                type="submit"
              >
                Join
              </button>
            </form>
          </div>
        ) : (
          <div className={styles.coopRoomSection}>
            <div className={styles.coopCodeRow}>
              <div>
                <span className={styles.coopCodeLabel}>Room Code</span>
                <strong className={styles.coopCodeValue}>{room.id}</strong>
              </div>
              <button
                className={styles.menuItem}
                onClick={() => void handleCopyCode()}
                type="button"
              >
                {copied ? (
                  <Check aria-hidden="true" size={14} />
                ) : (
                  <Copy aria-hidden="true" size={14} />
                )}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>

            <div className={styles.coopMetaRow}>
              <span>
                Party: {room.players.length}/{room.maxPlayers}
              </span>
              <span>Enemy HP Scaling: {hpMult.toFixed(2)}×</span>
            </div>

            <ul className={styles.coopRoster}>
              {room.players.map((player, index) => {
                const member = room.gameState.members[player.id];
                const isYou = player.id === localPlayerId;
                const isRoomHost = player.id === room.hostPlayerId;
                return (
                  <li className={styles.coopRosterItem} key={player.id}>
                    <span
                      className={styles.coopSeatDot}
                      style={{ background: member?.color ?? "#2563eb" }}
                    />
                    <span className={styles.coopSeatName}>
                      {player.name || `Wanderer ${index + 1}`}
                      {isYou ? " (You)" : ""}
                    </span>
                    {isRoomHost ? (
                      <span className={styles.coopHostTag}>
                        <Crown aria-hidden="true" size={12} /> Host
                      </span>
                    ) : null}
                    {member?.status === "downed" ? (
                      <span className={styles.coopDownedTag}>Downed</span>
                    ) : null}
                  </li>
                );
              })}
            </ul>

            <div className={styles.menuList}>
              {isHost ? (
                <button
                  className={styles.menuPrimary}
                  disabled={busy}
                  onClick={() => void handleStart()}
                  type="button"
                >
                  <Play aria-hidden="true" size={15} />
                  {room.gameState.phase === "playing"
                    ? "Return to Run"
                    : "Start Co-op Run"}
                </button>
              ) : (
                <button
                  className={styles.menuPrimary}
                  onClick={onClose}
                  type="button"
                >
                  <Play aria-hidden="true" size={15} />
                  Return to World
                </button>
              )}
              <button
                className={styles.menuExit}
                disabled={busy}
                onClick={() => void handleLeave()}
                type="button"
              >
                <LogOut aria-hidden="true" size={15} />
                Leave Room
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
