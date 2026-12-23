"use client";

import {
  Check,
  Copy,
  Crown,
  Flame,
  Link2,
  LogOut,
  Play,
  ShieldAlert,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { type CSSProperties, useState } from "react";
import type {
  MultiplayerRoomState,
  MultiplayerRoomStatus,
} from "@/services/multiplayer";
import {
  getCoopEnemyHealthMultiplier,
  MAX_COOP_PLAYERS,
  type WanderersCoopState,
} from "../logic/coopMultiplayer";
import styles from "./CoopLobbyModal.module.scss";

interface CoopLobbyModalProps {
  error: string | null;
  isHost: boolean;
  localPlayerId: string;
  onClose: () => void;
  onCreateRoom: () => Promise<void>;
  onJoinRoom: (roomCode: string) => Promise<void>;
  onLeaveRoom: () => Promise<void>;
  onPlayerNameChange?: (name: string) => void;
  onStartRun: () => Promise<void>;
  playerName?: string;
  room: MultiplayerRoomState<WanderersCoopState> | null;
  status: MultiplayerRoomStatus;
}

const SEAT_POSITIONS = [
  { x: 46, y: 122 },
  { x: 134, y: 122 },
  { x: 64, y: 148 },
  { x: 116, y: 148 },
] as const;

/**
 * Illustrated campfire stage showing 1–4 Wanderer seats filling up as teammates join.
 */
function CampfirePartyStage({
  room,
}: {
  room: MultiplayerRoomState<WanderersCoopState> | null;
}) {
  const seatedColors = room
    ? room.players.map((p) => room.gameState.members[p.id]?.color ?? "#2563eb")
    : ["#d97706"];

  return (
    <div className={styles.stageFigureWrap}>
      <svg
        aria-hidden="true"
        className={styles.landscape}
        preserveAspectRatio="none"
        viewBox="0 0 300 250"
      >
        <circle cx="150" cy="112" fill="#ffe29b" r="96" />
        <circle
          cx="150"
          cy="112"
          fill="none"
          r="106"
          stroke="#cf9d50"
          strokeDasharray="3 7"
        />
        <path
          d="M0 170 45 100 87 156 124 126 193 160 249 88 300 150V250H0Z"
          fill="#a3bcac"
        />
        <path
          d="M27 128 45 100 65 127 46 118 40 124ZM228 115 249 88 270 113 249 104 244 114Z"
          fill="#fff8df"
        />
        <path d="M0 148Q182 232 300 138V250H0Z" fill="#668f7f" />
        <path
          d="M0 202 23 160 13 163 32 124 50 163 41 160 64 201ZM246 196 266 156 257 159 274 120 294 157 285 156 300 183V202Z"
          fill="#35665e"
        />
        <path d="M0 186Q90 170 173 190T300 174V250H0Z" fill="#b5ca86" />
        <path d="M0 208Q110 232 300 192V250H0Z" fill="#7cab77" />
        <path
          d="M53 42l3 9 9 3-9 3-3 9-3-9-9-3 9-3ZM246 32l4 11 11 4-11 4-4 11-4-11-11-4 11-4Z"
          fill="#fffdf3"
        />
      </svg>

      <svg aria-hidden="true" className={styles.campSvg} viewBox="0 0 180 180">
        {/* Warm campfire glow */}
        <circle
          className={styles.fireGlow}
          cx="90"
          cy="118"
          fill="#fbbf24"
          fillOpacity="0.28"
          r="34"
        />

        {/* Campfire logs */}
        <rect
          fill="#7f5539"
          height="10"
          rx="4"
          stroke="#263349"
          strokeWidth="3"
          transform="rotate(-18 90 132)"
          width="46"
          x="67"
          y="127"
        />
        <rect
          fill="#9c6644"
          height="10"
          rx="4"
          stroke="#263349"
          strokeWidth="3"
          transform="rotate(18 90 132)"
          width="46"
          x="67"
          y="127"
        />

        {/* Crackling flame */}
        <g className={styles.fireFlame}>
          <path
            d="M90 84c14 14 18 28 14 40-3 8-25 8-28 0-4-12 0-26 14-40Z"
            fill="#f97316"
            stroke="#263349"
            strokeLinejoin="round"
            strokeWidth="3.5"
          />
          <path
            d="M90 98c7 8 9 16 7 23-2 4-12 4-14 0-2-7 0-15 7-23Z"
            fill="#ffe494"
          />
        </g>

        {/* 4 party seats around the campfire */}
        {SEAT_POSITIONS.map((pos, idx) => {
          const color = seatedColors[idx];
          if (!color) {
            return (
              <g key={`empty-seat-${pos.x}-${pos.y}`} opacity="0.55">
                <ellipse
                  cx={pos.x}
                  cy={pos.y + 10}
                  fill="#efe6d0"
                  rx="14"
                  ry="6"
                  stroke="#263349"
                  strokeDasharray="4 4"
                  strokeWidth="2"
                />
              </g>
            );
          }
          return (
            <g key={`seat-${pos.x}-${pos.y}`}>
              <ellipse
                cx={pos.x}
                cy={pos.y + 14}
                fill="#263349"
                fillOpacity="0.22"
                rx="13"
                ry="5"
              />
              <rect
                fill={color}
                height="24"
                rx="8"
                stroke="#263349"
                strokeWidth="3"
                width="20"
                x={pos.x - 10}
                y={pos.y - 10}
              />
              <circle
                cx={pos.x}
                cy={pos.y - 18}
                fill="#fffaf0"
                r="10"
                stroke="#263349"
                strokeWidth="3"
              />
              <circle cx={pos.x - 3} cy={pos.y - 19} fill="#263349" r="1.6" />
              <circle cx={pos.x + 3} cy={pos.y - 19} fill="#263349" r="1.6" />
            </g>
          );
        })}
      </svg>

      <div aria-hidden="true" className={styles.stageFloorPad} />
    </div>
  );
}

/**
 * Storybook two-column 1–4 player Co-op Lobby Modal matching
 * `CharacterSheetModal`, `NpcInteractionModal`, and `BackpackModal`.
 * @param props - Room state, connection status, and lobby action callbacks
 * @returns Accessible two-column co-op lobby dialog
 */
export function CoopLobbyModal({
  error,
  isHost,
  localPlayerId,
  onClose,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onPlayerNameChange,
  onStartRun,
  playerName,
  room,
  status,
}: CoopLobbyModalProps) {
  const [joinCode, setJoinCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [busy, setBusy] = useState(false);

  const playerCount = room ? room.players.length : 1;
  const maxPlayers = room ? room.maxPlayers : MAX_COOP_PLAYERS;
  const hpMult = getCoopEnemyHealthMultiplier(playerCount);
  const seatPct = Math.min(100, (playerCount / maxPlayers) * 100);

  /**
   * Copies the active room code to the clipboard.
   */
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

  /**
   * Copies a shareable URL containing the active room code query parameter.
   */
  const handleCopyInviteLink = async () => {
    if (!room || typeof window === "undefined") return;
    const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${room.id}`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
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
    <div className={styles.backdrop}>
      <button
        aria-label="Close co-op lobby"
        className={styles.dismissLayer}
        onClick={onClose}
        tabIndex={-1}
        type="button"
      />
      <div
        aria-labelledby="wanderers-coop-title"
        aria-modal="true"
        className={styles.modal}
        role="dialog"
      >
        {/* LEFT PANE — Illustrated Party Camp stage & scaling footer */}
        <aside className={styles.coopLeft}>
          <div className={styles.coopIdentity}>
            <span className={styles.rolePill}>
              1–{MAX_COOP_PLAYERS} Player Co-op
            </span>
            <h2 className={styles.coopName} id="wanderers-coop-title">
              Party Camp
            </h2>
            <span className={styles.coopSub}>
              {room
                ? room.gameState.phase === "playing"
                  ? "Expedition in progress"
                  : "Waiting around the fire"
                : "Gather up to 4 Wanderers"}
            </span>
          </div>

          <CampfirePartyStage room={room} />

          <div className={styles.coopFooterBar}>
            <div className={styles.miniBarRow}>
              <Users aria-hidden="true" color="#ffe494" size={15} />
              <b>Party</b>
              <div className={styles.miniTrack}>
                <div
                  className={styles.miniFillSeats}
                  style={{ width: `${seatPct}%` }}
                />
              </div>
              <span>
                {playerCount}/{maxPlayers}
              </span>
            </div>
            <div className={styles.scalingRow}>
              <Flame aria-hidden="true" color="#ff8576" size={15} />
              <b>Enemy HP Scaling</b>
              <span>{hpMult.toFixed(2)}×</span>
            </div>
          </div>
        </aside>

        {/* RIGHT PANE — Create/Join or Room Code + Party Roster */}
        <div className={styles.coopRight}>
          <div className={styles.coopTopBar}>
            <h3>Party Lobby</h3>
            {room ? (
              <span className={styles.statusChip}>
                <Sparkles aria-hidden="true" size={13} />
                {isHost ? "Host" : "Joined"}
              </span>
            ) : null}
            <button
              aria-label="Close co-op lobby"
              className={styles.closeBtn}
              onClick={onClose}
              type="button"
            >
              <X aria-hidden="true" size={18} />
            </button>
          </div>

          <div className={styles.ruleCallout}>
            Downed teammates enter a revive circle instead of ending the run.
            You only lose if everyone falls at once.
          </div>

          {error ? (
            <p className={styles.errorBanner} role="alert">
              <ShieldAlert aria-hidden="true" size={15} />
              {error}
            </p>
          ) : null}

          {!room ? (
            <div className={styles.createJoinWrap}>
              {onPlayerNameChange ? (
                <div className={styles.nameField}>
                  <label
                    className={styles.fieldLabel}
                    htmlFor="wanderers-coop-player-name"
                  >
                    Your Wanderer Name
                  </label>
                  <input
                    className={styles.nameInput}
                    id="wanderers-coop-player-name"
                    maxLength={40}
                    onChange={(e) => onPlayerNameChange(e.target.value)}
                    placeholder="e.g. Fernfoot"
                    type="text"
                    value={playerName ?? ""}
                  />
                </div>
              ) : null}

              <button
                className={styles.chunkyPrimaryBtn}
                disabled={busy || status === "connecting"}
                onClick={() => void handleCreate()}
                type="button"
              >
                <Users aria-hidden="true" size={16} />
                {busy ? "Creating room..." : "Create Co-op Room (Up to 4)"}
              </button>

              <div className={styles.dividerLabel}>
                <span>or join a friend&apos;s camp</span>
              </div>

              <form
                className={styles.joinForm}
                onSubmit={(e) => void handleJoin(e)}
              >
                <input
                  aria-label="Room code"
                  className={styles.codeInput}
                  maxLength={32}
                  onChange={(e) => setJoinCode(e.target.value)}
                  placeholder="e.g. SUNNY-FOX-42"
                  type="text"
                  value={joinCode}
                />
                <button
                  className={styles.chunkySecondaryBtn}
                  disabled={busy || !joinCode.trim()}
                  type="submit"
                >
                  Join
                </button>
              </form>
            </div>
          ) : (
            <div className={styles.roomBody}>
              <div className={styles.codeTicket}>
                <div>
                  <span className={styles.codeTicketLabel}>Room Code</span>
                  <strong className={styles.codeTicketValue}>{room.id}</strong>
                </div>
                <div className={styles.copyActions}>
                  <button
                    className={styles.copyBtn}
                    onClick={() => void handleCopyCode()}
                    type="button"
                  >
                    {copied ? (
                      <Check aria-hidden="true" size={14} />
                    ) : (
                      <Copy aria-hidden="true" size={14} />
                    )}
                    {copied ? "Copied!" : "Copy Code"}
                  </button>
                  <button
                    className={styles.copyBtn}
                    onClick={() => void handleCopyInviteLink()}
                    type="button"
                  >
                    {copiedLink ? (
                      <Check aria-hidden="true" size={14} />
                    ) : (
                      <Link2 aria-hidden="true" size={14} />
                    )}
                    {copiedLink ? "Copied!" : "Copy Invite Link"}
                  </button>
                </div>
              </div>

              <ul className={styles.rosterList}>
                {room.players.map((player, index) => {
                  const member = room.gameState.members[player.id];
                  const isYou = player.id === localPlayerId;
                  const isRoomHost = player.id === room.hostPlayerId;
                  return (
                    <li
                      className={styles.rosterRow}
                      key={player.id}
                      style={
                        {
                          "--seat-color": member?.color ?? "#2563eb",
                        } as CSSProperties
                      }
                    >
                      <span className={styles.seatBadge}>
                        {(player.name || `W${index + 1}`)
                          .slice(0, 1)
                          .toUpperCase()}
                      </span>
                      <span className={styles.seatName}>
                        {player.name || `Wanderer ${index + 1}`}
                        {isYou ? " (You)" : ""}
                      </span>
                      {isRoomHost ? (
                        <span className={styles.hostPill}>
                          <Crown aria-hidden="true" size={12} /> Host
                        </span>
                      ) : null}
                      {member?.status === "downed" ? (
                        <span className={styles.downedPill}>Downed</span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>

              <div className={styles.roomActions}>
                {isHost ? (
                  <button
                    className={styles.chunkyPrimaryBtn}
                    disabled={busy}
                    onClick={() => void handleStart()}
                    type="button"
                  >
                    <Play aria-hidden="true" size={16} />
                    {room.gameState.phase === "playing"
                      ? "Return to Run"
                      : "Start Co-op Run"}
                  </button>
                ) : (
                  <button
                    className={styles.chunkyPrimaryBtn}
                    onClick={onClose}
                    type="button"
                  >
                    <Play aria-hidden="true" size={16} />
                    Return to World
                  </button>
                )}
                <button
                  className={styles.leaveBtn}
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
    </div>
  );
}
