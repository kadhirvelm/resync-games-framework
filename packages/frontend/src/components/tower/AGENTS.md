# Towers of Coreborn (`towers-of-coreborn`)

Solo card-battling roguelike mounted at `/towers-of-coreborn`. Keep this game strictly isolated from `descent`, `crossword-crypt`, and `babylonGame`.

## Owned directories

- **Frontend game & shell**: `packages/frontend/src/components/tower/`
- **Frontend Phaser battle renderer** (Towers of Coreborn only): `packages/frontend/src/components/phaserGame/`
- **Backend modules**: `packages/backend/src/dungeon/` and `packages/backend/src/player/`

## Frontend architecture

- `logic/` — Pure, seeded rules (keep all game rules out of React screens and Phaser):
  - `buildTowerContent` turns a dungeon package (or loose gallery / built-in content) into a tower, filling missing assets with stand-ins.
  - `generateTower` lays out linear floors, scales enemies to `FLOOR_PLANS`, and assigns room rewards.
  - `combat.ts` runs turn-based battles and returns `CombatStep` lists for animation.
  - `run` owns recruiting, party order, merging, rewards, and death.
  - `cultivators` & `cultivatorRealm` attach cultivator name, 4 realm portraits, and battle sprite to the tower's built-in cultivator, raising the portrait a realm per quarter of the climb.
  - `saveGame` keys saved climbs by climb id with a content snapshot; `progression` (Jade Essence, permanent upgrades, ascension unlocks, codex, history) and `settings` live in local storage. Upgrades enter a climb only via `RunOptions` passed to `startRun` — `run` never reads the profile.
- `TowerGame.tsx` & `shell/` — Title menu, cultivators, tower select, cultivation, chronicle, and `useCurtain` paper curtain transitions. `usePlayer` syncs cultivators/climbs through `climbSyncQueue`; `useGameData` keeps saves/profile/settings aligned.
- `components/phaserGame/` — Draws only the battle from `BattleSceneInput` and reports back via `onFinish`. Long-lived views live in `phaserGame/views/` (units, cards, HUD, stage) and update in place. Rules resolve immediately while `stepTimeline` replays each `CombatStep`. `handFan` + `cardAim` handle card dragging/aiming; `battleSprites.ts` maps combat events to idle/attack/defend/hurt strips. Battle respects pace and reduced-motion flags from `BattleSceneInput`.
- `audio/sound.ts` — Synthesized UI sounds and fallback score; climbs with generated dungeon audio play that package's room tone, enemy attacks, stingers, and camp/battle/boss beds.

## Backend architecture (`dungeon/` & `player/`)

- `packages/backend/src/dungeon/`: `DungeonBlueprintStore` owns package JSON files, locking, and API hydration; `DungeonSlotGenerator` owns slot-to-agent dispatch. In-flight slot runs are stored in Redis so refreshes keep state across dungeon and asset tabs. Generating a character/enemy also starts its sprite slot (party faces right, enemies face left); generating a room/enemy also starts its audio. Packages auto-gain missing sprite slots and climb audio slots on read.
- `packages/backend/src/player/`: stores cultivators and saved climbs in Postgres scoped by the anonymous `resync_player` cookie. `CultivatorPainter` paints 4 realm portraits (`card-character`) and a right-facing `sprite-sheet` in the background, writing back only while the row still names that run.
