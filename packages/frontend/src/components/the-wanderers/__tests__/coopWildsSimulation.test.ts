import { describe, expect, test } from "bun:test";
import {
  getWanderersCoopSpawn,
  type WanderersCoopFrameBroadcast,
  type WanderersCoopWorldCheckpoint,
} from "@resync-game-framework/api";
import type { CoopPartyMember } from "../logic/coopMultiplayer";
import {
  applyCoopRecoverySnapshot,
  applyIncomingCoopFrame,
  buildHostCoopWorldCheckpoint,
  buildLocalCoopPlayerState,
  type CoopWildsSession,
  createCoopWildsSession,
  drainQueuedCoopEvents,
  observeAndStepCoopTick,
} from "../logic/coopWildsRuntime";
import { buildClassAbilityForEvolution } from "../logic/evolutions";
import {
  castEquippedAbility,
  type GameplayState,
  requestBasicAttack,
  selectEvolutionChoice,
  setEquippedAbilityAtSlot,
  stepGameplayLoop,
} from "../logic/gameplayLoop";
import {
  ascendTowerStaircasePortal,
  createWildsGameplayState,
} from "../logic/homeTown";
import { liveCollision } from "../logic/livePower";
import {
  applyAttackLunge,
  createInitialWandererState,
  DEFAULT_WANDERER_CONFIG,
  type GridPoint,
  stepWanderer,
  type WandererState,
} from "../logic/wandererSimulation";
import { spawnWorldWeaponPickup } from "../logic/weaponGems";
import { collectNearestWorldLoot } from "../logic/wildsLoot";
import {
  generateSketchWorld,
  getTowerFloorForX,
  resolveWorldPosition,
} from "../logic/worldMap";

const world = generateSketchWorld();
const resolvePos = (pt: GridPoint) => resolveWorldPosition(pt, world);

interface QueuedWirePacket {
  deliverAtMs: number;
  frame: WanderersCoopFrameBroadcast;
  senderId: string;
}

interface VirtualPeer {
  actor: WandererState;
  game: GameplayState;
  hasLivingTeammates: boolean;
  id: string;
  isHost: boolean;
  lastSyncMs: number;
  moveInput: GridPoint;
  name: string;
  session: CoopWildsSession;
  teammates: CoopPartyMember[];
}

/**
 * Deterministic multi-peer 60fps Wilds co-op simulator with configurable
 * one-way network latency, modeling the exact `GridPlaneCanvas` + `WanderersRoomService` loop.
 */
class CoopWildsSimulator {
  public clockMs = 0;
  public latestWorldCheckpoint: WanderersCoopWorldCheckpoint | null = null;
  public maxPacketBytes = 0;
  public readonly peers: VirtualPeer[] = [];
  public phase: "playing" | "victory" | "wiped" = "playing";
  public readonly runId = "sim-run-1";
  public readonly seed = 424242;
  private readonly wireQueue: QueuedWirePacket[] = [];

  public constructor(
    roster: ReadonlyArray<{ id: string; isHost?: boolean; name: string }>,
    private readonly latencyMs = 25,
  ) {
    roster.forEach((entry, index) => {
      const spawn = getWanderersCoopSpawn("wilds", index);
      const game = createWildsGameplayState(
        roster.length,
        null,
        {},
        {},
        DEFAULT_WANDERER_CONFIG,
        undefined,
        this.seed,
      );
      const baseActor = createInitialWandererState(
        world.bounds,
        DEFAULT_WANDERER_CONFIG,
      );
      const actor: WandererState = {
        ...baseActor,
        health: game.stats.maxHealth,
        mana: game.stats.maxMana,
        maxHealth: game.stats.maxHealth,
        maxMana: game.stats.maxMana,
        mode: "paused",
        position: { ...spawn },
        target: { ...spawn },
        trail: [{ ...spawn }],
      };
      this.peers.push({
        actor,
        game,
        hasLivingTeammates: roster.length > 1,
        id: entry.id,
        isHost: Boolean(entry.isHost),
        lastSyncMs: -100,
        moveInput: { x: 0, y: 0 },
        name: entry.name,
        session: createCoopWildsSession(entry.id, entry.name, game),
        teammates: [],
      });
    });
  }

  public get rosterPlayers(): Array<{ id: string; name: string }> {
    return this.peers.map((p) => ({ id: p.id, name: p.name }));
  }

  public stepFrames(
    frameCount: number,
    dtSeconds = 1 / 60,
    onEachFrame?: (frameIdx: number) => void,
  ): void {
    for (let f = 0; f < frameCount; f += 1) {
      this.clockMs += dtSeconds * 1000;

      // 1. Deliver due wire packets
      const remainingQueue: QueuedWirePacket[] = [];
      for (const pkt of this.wireQueue) {
        if (pkt.deliverAtMs <= this.clockMs) {
          for (const receiver of this.peers) {
            if (receiver.id === pkt.senderId) continue;
            const applied = applyIncomingCoopFrame(
              receiver.session,
              receiver.game,
              receiver.actor,
              pkt.frame,
              receiver.isHost,
              resolvePos,
              this.clockMs,
            );
            receiver.game = applied.gameplay;
            receiver.actor = applied.wanderer;
          }
        } else {
          remainingQueue.push(pkt);
        }
      }
      this.wireQueue.length = 0;
      this.wireQueue.push(...remainingQueue);

      // 2. Step each peer at 60fps
      for (const peer of this.peers) {
        const isDowned =
          peer.game.runStatus === "downed" || peer.game.runStatus === "dead";
        const nextActor = isDowned
          ? peer.actor
          : stepWanderer(
              peer.actor,
              dtSeconds,
              DEFAULT_WANDERER_CONFIG,
              Math.random,
              peer.moveInput,
              resolvePos,
            );

        const capturedEnemyAoes: Array<{
          beamEnd?: GridPoint;
          center: GridPoint;
          damage: number;
          radius: number;
          shape: "beam" | "circle";
        }> = [];

        const stepRes = stepGameplayLoop(
          peer.game,
          nextActor.position,
          nextActor.activity === "dodging",
          dtSeconds,
          resolvePos,
          Math.random,
          nextActor,
          liveCollision(world),
          {
            allies: peer.teammates,
            capturedEnemyAoes,
            role: peer.isHost ? "host" : "client",
          },
        );
        peer.game = stepRes.gameplay;

        let updatedActor = nextActor;
        if (stepRes.lungeDistance && stepRes.lungeDirection) {
          updatedActor = applyAttackLunge(
            updatedActor,
            stepRes.lungeDirection,
            stepRes.lungeDistance,
          );
        }
        const maxHp = peer.game.stats.maxHealth;
        const maxMp = peer.game.stats.maxMana;
        const nextHp = Math.min(
          maxHp,
          Math.max(
            0,
            updatedActor.health -
              stepRes.playerDamageTaken +
              stepRes.playerHealAmount,
          ),
        );
        updatedActor = {
          ...updatedActor,
          health: nextHp,
          mana: Math.min(
            maxMp,
            Math.max(0, updatedActor.mana + (stepRes.playerManaRefund ?? 0)),
          ),
          maxHealth: maxHp,
          maxMana: maxMp,
        };
        if (nextHp <= 0 && peer.game.runStatus === "playing") {
          peer.game = {
            ...peer.game,
            runStatus: peer.hasLivingTeammates ? "downed" : "dead",
          };
        }
        peer.actor = updatedActor;

        const coopStep = observeAndStepCoopTick(
          peer.session,
          peer.game,
          peer.actor,
          {
            capturedEnemyAoes,
            dtSeconds,
            isHost: peer.isHost,
            nowMs: this.clockMs,
            rosterPlayers: this.rosterPlayers,
          },
        );
        peer.game = coopStep.gameplay;
        peer.teammates = coopStep.teammates;
        peer.hasLivingTeammates = coopStep.hasLivingTeammates;

        const urgent = peer.session.queuedEvents.length > 0;
        const interval = urgent ? 28 : 55;
        if (this.clockMs - peer.lastSyncMs >= interval) {
          peer.lastSyncMs = this.clockMs;
          const events = drainQueuedCoopEvents(peer.session);
          const playerPacket = buildLocalCoopPlayerState(
            peer.session,
            peer.game,
            peer.actor,
            this.clockMs,
          );
          const worldPacket = peer.isHost
            ? buildHostCoopWorldCheckpoint(peer.session, peer.game)
            : undefined;
          if (worldPacket) {
            this.latestWorldCheckpoint = worldPacket;
            if (worldPacket.bossDefeated && this.phase === "playing") {
              this.phase = "victory";
            }
          }

          // Server party-wipe rule: only wipe when ALL peers are downed
          const allDowned = this.peers.every(
            (candidate) =>
              candidate.game.runStatus === "downed" ||
              candidate.game.runStatus === "dead" ||
              candidate.actor.health <= 0,
          );
          if (allDowned && this.phase === "playing") {
            this.phase = "wiped";
          }

          const frame: WanderersCoopFrameBroadcast = {
            events,
            phase: this.phase,
            player: playerPacket,
            roomId: "SIM1",
            runId: this.runId,
            world: worldPacket,
          };
          const bytes = Buffer.byteLength(JSON.stringify(frame), "utf8");
          if (bytes > this.maxPacketBytes) {
            this.maxPacketBytes = bytes;
          }
          this.wireQueue.push({
            deliverAtMs: this.clockMs + this.latencyMs,
            frame,
            senderId: peer.id,
          });
        }
      }

      onEachFrame?.(f);
    }
  }
}

describe("Co-op Full Wilds 60fps Simulation & Synchronization Audit", () => {
  test("1. Sanctum safety & seeded parity: 30s (1,800 frames) in Origin Clearing takes 0 damage with identical initial world", () => {
    const sim = new CoopWildsSimulator([
      { id: "host-a", isHost: true, name: "Host" },
      { id: "ally-b", name: "Ally" },
    ]);
    const [host, ally] = sim.peers;
    expect(host).toBeDefined();
    expect(ally).toBeDefined();
    if (!host || !ally) return;

    // Seeded initial loot & enemies must match 100% across peers
    expect(host.game.enemies.map((e) => e.id)).toEqual(
      ally.game.enemies.map((e) => e.id),
    );
    expect((host.game.lootPickups ?? []).map((l) => l.id)).toEqual(
      (ally.game.lootPickups ?? []).map((l) => l.id),
    );

    // Stand & gently patrol inside Origin Clearing for 30 full seconds (1,800 frames)
    sim.stepFrames(1800, 1 / 60, (frame) => {
      host.moveInput = frame < 120 ? { x: 0, y: 1 } : { x: 0, y: 0 };
      ally.moveInput = frame < 120 ? { x: 0, y: -1 } : { x: 0, y: 0 };
    });

    expect(host.game.runStatus).toBe("playing");
    expect(ally.game.runStatus).toBe("playing");
    expect(host.actor.health).toBe(host.actor.maxHealth);
    expect(ally.actor.health).toBe(ally.actor.maxHealth);

    // Mutual teammate positions match within < 0.08 world units
    const allyAsSeenByHost = host.teammates.find((t) => t.id === "ally-b");
    const hostAsSeenByAlly = ally.teammates.find((t) => t.id === "host-a");
    expect(
      Math.hypot(
        (allyAsSeenByHost?.position.x ?? 999) - ally.actor.position.x,
        (allyAsSeenByHost?.position.y ?? 999) - ally.actor.position.y,
      ),
    ).toBeLessThan(0.08);
    expect(
      Math.hypot(
        (hostAsSeenByAlly?.position.x ?? 999) - host.actor.position.x,
        (hostAsSeenByAlly?.position.y ?? 999) - host.actor.position.y,
      ),
    ).toBeLessThan(0.08);
  });

  test("2. Full map traversal beyond legacy 24×18 box: teammates sync cleanly out to r = 45+", () => {
    const sim = new CoopWildsSimulator([
      { id: "host-a", isHost: true, name: "Host" },
      { id: "ally-b", name: "Ally" },
    ]);
    const [host, ally] = sim.peers;
    if (!host || !ally) return;

    // Teleport/walk outside the old [-24..24, -18..18] box into deep Mossroot & Ember Caldera
    host.actor = { ...host.actor, position: { x: 34, y: 19 } };
    ally.actor = { ...ally.actor, position: { x: -6, y: -36 } };

    sim.stepFrames(60);

    const allyOnHost = host.teammates.find((t) => t.id === "ally-b");
    const hostOnAlly = ally.teammates.find((t) => t.id === "host-a");
    expect(allyOnHost?.position.y).toBeLessThan(-35);
    expect(hostOnAlly?.position.x).toBeGreaterThan(33);
  });

  test("3. Multi-player enemy aggro, zero HP rubber-banding under latency, and single shared kill XP", () => {
    const sim = new CoopWildsSimulator(
      [
        { id: "host-a", isHost: true, name: "Host" },
        { id: "ally-b", name: "Ally" },
      ],
      35,
    );
    const [host, ally] = sim.peers;
    if (!host || !ally) return;

    // Host stays safe in Origin Clearing (-236, 0); Ally stands just north of slime-1 (-217, -6.5)
    const initialSlime = host.game.enemies.find((e) => e.id === "slime-1");
    const startSlimeY = initialSlime?.position.y ?? -6.5;
    ally.actor = {
      ...ally.actor,
      position: { x: initialSlime?.position.x ?? -217, y: startSlimeY + 3.2 },
    };

    // Step 1.5s so slime-1 aggros onto Ally (NOT Host!) and moves north toward Ally
    sim.stepFrames(90);
    const aggroSlimeHost = host.game.enemies.find((e) => e.id === "slime-1");
    const aggroSlimeAlly = ally.game.enemies.find((e) => e.id === "slime-1");
    expect(aggroSlimeHost?.position.y).toBeGreaterThan(startSlimeY + 0.4);
    expect(aggroSlimeAlly?.position.y).toBeGreaterThan(startSlimeY + 0.3);

    // Move Ally into melee range and strike slime-1 repeatedly while tracking HP every frame
    ally.actor = {
      ...ally.actor,
      position: {
        x: aggroSlimeAlly?.position.x ?? -217,
        y: (aggroSlimeAlly?.position.y ?? -5.5) + 1.0,
      },
    };

    let lastSeenAllySlimeHp = aggroSlimeAlly?.health ?? 999;
    let upwardRubberBandJumps = 0;

    for (let cycle = 0; cycle < 8; cycle += 1) {
      const target = ally.game.enemies.find((e) => e.id === "slime-1");
      if (!target) break;
      ally.actor = {
        ...ally.actor,
        position: { x: target.position.x, y: target.position.y + 1.0 },
      };
      const aim = {
        x: target.position.x - ally.actor.position.x,
        y: target.position.y - ally.actor.position.y,
      };
      const atk = requestBasicAttack(
        { ...ally.game, attackCooldownSeconds: 0 },
        ally.actor.position,
        aim,
        resolvePos,
        undefined,
        1, // Full charged punch!
      );
      ally.game = atk.gameplay;

      sim.stepFrames(15, 1 / 60, () => {
        const cur = ally.game.enemies.find((e) => e.id === "slime-1");
        const hp = cur ? cur.health : 0;
        if (hp > lastSeenAllySlimeHp) {
          upwardRubberBandJumps += 1;
        }
        lastSeenAllySlimeHp = hp;
      });
    }

    // Flush remaining wire packets
    sim.stepFrames(30);

    expect(upwardRubberBandJumps).toBe(0);
    expect(host.game.enemies.find((e) => e.id === "slime-1")).toBeUndefined();
    expect(ally.game.enemies.find((e) => e.id === "slime-1")).toBeUndefined();

    // Single slime-1 awards half of the doubled pair's 80 XP (40 XP), synced identically on both peers.
    expect(host.game.level).toBe(1);
    expect(ally.game.level).toBe(1);
    expect(host.game.xp).toBe(40);
    expect(ally.game.xp).toBe(40);
  });

  test("4. Weapon drop & pickup sync: spawned Spear & Prism Staff appear for ally and vanish on pickup", () => {
    const sim = new CoopWildsSimulator([
      { id: "host-a", isHost: true, name: "Host" },
      { id: "ally-b", name: "Ally" },
    ]);
    const [host, ally] = sim.peers;
    if (!host || !ally) return;

    host.game = spawnWorldWeaponPickup(host.game, "melee:spear", {
      x: 2.5,
      y: 0,
    });
    host.game = spawnWorldWeaponPickup(host.game, "beam:prism-staff", {
      x: 3.8,
      y: 0,
    });
    const spawnedSpear = host.game.weaponPickups?.find(
      (w) => w.baseId === "melee:spear" && w.point.x === 2.5,
    );
    expect(spawnedSpear).toBeDefined();

    sim.stepFrames(20);

    // Ally sees both dropped weapons on pedestals
    expect(
      ally.game.weaponPickups?.some((w) => w.id === spawnedSpear?.id),
    ).toBe(true);
    expect(
      ally.game.weaponPickups?.some((w) => w.baseId === "beam:prism-staff"),
    ).toBe(true);

    // Ally collects the Spear
    ally.game = {
      ...ally.game,
      weaponPickups: (ally.game.weaponPickups ?? []).filter(
        (w) => w.id !== spawnedSpear?.id,
      ),
    };

    sim.stepFrames(20);

    // Spear is gone from Host's ground too, while Prism Staff remains
    expect(
      host.game.weaponPickups?.some((w) => w.id === spawnedSpear?.id),
    ).toBe(false);
    expect(
      host.game.weaponPickups?.some((w) => w.baseId === "beam:prism-staff"),
    ).toBe(true);
  });

  test("evolution skills cast by a guest damage the host's enemies and show their art", () => {
    const sim = new CoopWildsSimulator([
      { id: "host-a", isHost: true, name: "Host" },
      { id: "ally-b", name: "Ally" },
    ]);
    const [host, ally] = sim.peers;
    if (!host || !ally) throw new Error("Missing peers");
    const prey = ally.game.enemies.find((e) => !e.isBoss && !e.isAlpha);
    if (!prey) throw new Error("Missing enemy");
    const near = { x: prey.position.x - 2, y: prey.position.y };
    ally.actor = { ...ally.actor, position: near, target: near };
    host.actor = {
      ...host.actor,
      position: { x: near.x - 3, y: near.y },
      target: { x: near.x - 3, y: near.y },
    };
    ally.game = setEquippedAbilityAtSlot(
      selectEvolutionChoice(
        { ...ally.game, level: 10, pendingEvolutionChoice: true },
        "ember",
      ).gameplay,
      1,
      buildClassAbilityForEvolution("ember", 3, "ember-inferno"),
    );
    sim.stepFrames(10);
    ally.game = castEquippedAbility(
      ally.game,
      1,
      ally.actor.position,
      { x: 1, y: 0 },
      999,
    ).gameplay;

    const artSeen = new Set<string>();
    sim.stepFrames(90, 1 / 60, () => {
      for (const effect of host.game.activeEffects) {
        if (effect.id.startsWith("coop-vfx-") && effect.visualParticleSlot) {
          artSeen.add(effect.visualParticleSlot);
        }
      }
    });
    const survivor = host.game.enemies.find((e) => e.id === prey.id);
    expect(survivor?.health ?? 0).toBeLessThan(prey.maxHealth);
    expect(artSeen.has("evo-meteor")).toBe(true);
  });

  test("5. Downed, teammate revive channel, full party wipe, late-join recovery, and packet size budget", () => {
    const sim = new CoopWildsSimulator([
      { id: "host-a", isHost: true, name: "Host" },
      { id: "ally-b", name: "Ally" },
    ]);
    const [host, ally] = sim.peers;
    if (!host || !ally) return;

    // Ally takes lethal hit inside Sanctum -> enters "downed", NOT "dead"
    ally.actor = { ...ally.actor, health: 0, position: { x: -235, y: 0 } };
    ally.game = { ...ally.game, runStatus: "downed" };

    sim.stepFrames(20);
    expect(ally.game.runStatus).toBe("downed");
    expect(host.game.runStatus).toBe("playing");
    expect(sim.phase).toBe("playing");

    // Host walks next to Ally (within REVIVE_RADIUS = 2.6) and channels for ~2.8s
    host.actor = { ...host.actor, position: { x: -236, y: 0 } };
    sim.stepFrames(175);

    expect(ally.game.runStatus).toBe("playing");
    expect(ally.actor.health).toBeGreaterThanOrEqual(55);

    // Late joiner C hydrates from latest recovery snapshot
    const lateSession = createCoopWildsSession("ally-c", "LateJoiner");
    let lateGame = createWildsGameplayState(
      3,
      null,
      {},
      {},
      DEFAULT_WANDERER_CONFIG,
      undefined,
      sim.seed,
    );
    expect(sim.latestWorldCheckpoint).not.toBeNull();
    if (sim.latestWorldCheckpoint) {
      lateGame = applyCoopRecoverySnapshot(
        lateSession,
        lateGame,
        {
          coopWorld: sim.latestWorldCheckpoint,
          roomState: {
            allowLabMutations: false,
            defeatedEnemyIds: sim.latestWorldCheckpoint.defeatedEnemyIds,
            enemies: [],
            members: {},
            mode: "coop-wilds",
            phase: "playing",
            runId: sim.runId,
            runNonce: 1,
            seed: sim.seed,
            tick: sim.latestWorldCheckpoint.tick,
          },
          seq: 1,
        },
        false,
      );
    }
    expect(lateGame.enemies.length).toBe(host.game.enemies.length);

    // Now BOTH Host and Ally fall -> full party wipe transitions both to "dead"!
    host.actor = { ...host.actor, health: 0 };
    host.game = { ...host.game, runStatus: "downed" };
    ally.actor = { ...ally.actor, health: 0 };
    ally.game = { ...ally.game, runStatus: "downed" };

    sim.stepFrames(20);
    expect(sim.phase).toBe("wiped");
    expect(host.game.runStatus).toBe("dead");
    expect(ally.game.runStatus).toBe("dead");

    // Packet size budget audit: every single sync packet stays compact (< 64 KiB across 138 multi-room enemies)
    expect(sim.maxPacketBytes).toBeLessThan(64 * 1024);
  });

  test("6. Boss Arena awakening & shared two-player boss fight: non-host enters Mossroot Golem arena, awakens boss for party, and both players' damage combines accurately", () => {
    const sim = new CoopWildsSimulator([
      { id: "host-a", isHost: true, name: "Host" },
      { id: "ally-b", name: "Ally" },
    ]);
    const [host, ally] = sim.peers;
    if (!host || !ally) return;

    const initialGolem = host.game.enemies.find(
      (e) => e.id === "boss-meadow-golem",
    );
    expect(initialGolem?.bossActivated).toBe(false);
    const startBossHp = initialGolem?.health ?? 0;
    expect(startBossHp).toBeGreaterThan(400);

    // Non-host Ally steps into Mossroot Golem's arena while Host stays in Sanctum
    const golemCenter = initialGolem?.homePoint ?? { x: -89, y: 0 };
    ally.actor = {
      ...ally.actor,
      position: { x: golemCenter.x - 1.5, y: golemCenter.y },
    };
    sim.stepFrames(25);

    // Boss awakens on BOTH Host and Ally!
    expect(
      host.game.enemies.find((e) => e.id === "boss-meadow-golem")
        ?.bossActivated,
    ).toBe(true);
    expect(
      ally.game.enemies.find((e) => e.id === "boss-meadow-golem")
        ?.bossActivated,
    ).toBe(true);

    // Wait for the boss intro cutscene to finish before players deal damage
    sim.stepFrames(180);

    // Host teleports in to join the fight; BOTH players strike the boss simultaneously
    host.actor = {
      ...host.actor,
      position: { x: golemCenter.x - 1.4, y: golemCenter.y + 0.5 },
    };
    const hostHit = requestBasicAttack(
      { ...host.game, attackCooldownSeconds: 0 },
      host.actor.position,
      { x: 1, y: -0.3 },
      resolvePos,
      undefined,
      1,
    );
    host.game = hostHit.gameplay;

    const allyHit = requestBasicAttack(
      { ...ally.game, attackCooldownSeconds: 0 },
      ally.actor.position,
      { x: 1, y: 0 },
      resolvePos,
      undefined,
      1,
    );
    ally.game = allyHit.gameplay;

    // Step frames so damage + VFX sync in both directions
    sim.stepFrames(25);

    const hostGolemAfter = host.game.enemies.find(
      (e) => e.id === "boss-meadow-golem",
    );
    const allyGolemAfter = ally.game.enemies.find(
      (e) => e.id === "boss-meadow-golem",
    );
    const hostDamage =
      startBossHp -
      (hostHit.gameplay.enemies.find((e) => e.id === "boss-meadow-golem")
        ?.health ?? startBossHp);
    expect(hostDamage).toBeGreaterThan(0);
    expect(hostGolemAfter?.health).toBeLessThan(startBossHp - hostDamage);
    // Both peers agree on the exact authoritative boss HP!
    expect(allyGolemAfter?.health).toBe(hostGolemAfter?.health);
  });

  test("7. Shared relics/treasures, instanced boss drops, single-copy scattered map gear scaling with party size, and simultaneous Lv. 10 evolution", () => {
    const sim = new CoopWildsSimulator([
      { id: "host-a", isHost: true, name: "Host" },
      { id: "ally-b", name: "Ally" },
    ]);
    const [host, ally] = sim.peers;
    if (!host || !ally) return;

    // 0. Scattered single-copy weapons & gems scale up for 2-player co-op (15 each vs 9 solo)
    expect(host.game.weaponPickups?.length).toBe(8);
    expect(host.game.gemPickups?.length).toBe(8);
    expect(ally.game.weaponPickups?.length).toBe(8);
    expect(ally.game.gemPickups?.length).toBe(8);

    // 1. Ally walks over a world treasure pickup -> stays on ground until [G], then BOTH Host and Ally receive a copy!
    const firstLoot = ally.game.lootPickups?.[0];
    expect(firstLoot).toBeDefined();
    if (!firstLoot) return;
    ally.actor = { ...ally.actor, position: { ...firstLoot.point } };
    sim.stepFrames(10);
    expect(ally.game.lootPickups?.some((l) => l.id === firstLoot.id)).toBe(
      true,
    );
    expect((ally.game.backpack?.slots ?? []).filter(Boolean).length).toBe(0);

    const grabbed = collectNearestWorldLoot(ally.game, ally.actor.position);
    expect(grabbed.collected).toBe(true);
    ally.game = grabbed.gameplay;
    sim.stepFrames(20);

    const allySlotCount = (ally.game.backpack?.slots ?? []).filter(
      Boolean,
    ).length;
    const hostSlotCount = (host.game.backpack?.slots ?? []).filter(
      Boolean,
    ).length;
    expect(allySlotCount).toBeGreaterThanOrEqual(1);
    expect(hostSlotCount).toBe(allySlotCount);

    // 2. Host picks up a scattered world Gem & Ability shrine -> ONLY ONE COPY (vanishes for Ally!)
    const worldGem = host.game.gemPickups?.[0];
    expect(worldGem).toBeDefined();
    if (worldGem) {
      host.game = {
        ...host.game,
        gemPickups: (host.game.gemPickups ?? []).filter(
          (g) => g.id !== worldGem.id,
        ),
      };
      sim.stepFrames(20);
      expect(ally.game.gemPickups?.some((g) => g.id === worldGem.id)).toBe(
        false,
      );
    }

    const novaShrine = host.game.boostPickups.find(
      (b) => b.boost.abilityId === "ink-nova",
    );
    expect(novaShrine).toBeDefined();
    if (novaShrine) {
      host.game = {
        ...host.game,
        boostPickups: host.game.boostPickups.filter(
          (b) => b.id !== novaShrine.id,
        ),
        unlockedAbilities: [...host.game.unlockedAbilities, "ink-nova"],
      };
      sim.stepFrames(20);
      expect(ally.game.boostPickups.some((b) => b.id === novaShrine.id)).toBe(
        false,
      );
      expect(ally.game.unlockedAbilities).not.toContain("ink-nova");
    }

    // 3. Boss drops (`boss-wpn-*` / `boss-gem-*`) stay instanced per player: Host grabs theirs, Ally keeps theirs!
    host.game = {
      ...host.game,
      weaponPickups: [
        ...(host.game.weaponPickups ?? []),
        {
          baseId: "melee:katana",
          id: "boss-wpn-boss-meadow-golem",
          point: { x: -89, y: 0 },
        },
      ],
    };
    sim.stepFrames(20);
    expect(
      ally.game.weaponPickups?.some(
        (w) => w.id === "boss-wpn-boss-meadow-golem",
      ),
    ).toBe(true);

    // Host collects their copy -> Ally STILL keeps their own copy on the ground!
    host.game = {
      ...host.game,
      weaponPickups: (host.game.weaponPickups ?? []).filter(
        (w) => w.id !== "boss-wpn-boss-meadow-golem",
      ),
    };
    sim.stepFrames(70);
    expect(
      host.game.weaponPickups?.some(
        (w) => w.id === "boss-wpn-boss-meadow-golem",
      ),
    ).toBe(false);
    expect(
      ally.game.weaponPickups?.some(
        (w) => w.id === "boss-wpn-boss-meadow-golem",
      ),
    ).toBe(true);

    // 4. Ally collects a forage spot near Lv. 10 -> BOTH Host and Ally cross Level 10 and unlock Evolution together!
    host.game = { ...host.game, level: 9, xp: 450, xpToNextLevel: 500 };
    ally.game = { ...ally.game, level: 9, xp: 450, xpToNextLevel: 500 };
    host.session.lastObservedGameplay = host.game;
    ally.session.lastObservedGameplay = ally.game;

    const forage = ally.game.foragePickups.find((f) => f.xpAmount >= 60);
    expect(forage).toBeDefined();
    if (forage) {
      ally.actor = { ...ally.actor, position: { ...forage.point } };
      sim.stepFrames(25);
      expect(ally.game.level).toBe(10);
      expect(host.game.level).toBe(10);
      expect(ally.game.pendingEvolutionChoice).toBe(true);
      expect(host.game.pendingEvolutionChoice).toBe(true);
    }
  });

  test("8. Full Tower floor progression: Origin Clearing -> Floor 1 -> Boss kill -> Rest Landing -> Floor 2 Frostspire", () => {
    const sim = new CoopWildsSimulator([
      { id: "host-a", isHost: true, name: "Host" },
      { id: "ally-b", name: "Ally" },
    ]);
    const [host, ally] = sim.peers;
    if (!host || !ally) return;

    // 1. Both start in Tower Base · Origin Clearing (x < -224)
    expect(getTowerFloorForX(host.actor.position.x).shortLabel).toBe("BASE");
    expect(getTowerFloorForX(ally.actor.position.x).shortLabel).toBe("BASE");

    // 2. Floor 2 staircase is sealed before Mossroot Golem is defeated
    expect(
      ascendTowerStaircasePortal(host.game, host.actor, "npc-stairs-floor-2")
        .ok,
    ).toBe(false);

    // 3. Both climb npc-stairs-floor-1 into Floor 1 · Mossroot Hollow
    const hostF1 = ascendTowerStaircasePortal(
      host.game,
      host.actor,
      "npc-stairs-floor-1",
    );
    const allyF1 = ascendTowerStaircasePortal(
      ally.game,
      ally.actor,
      "npc-stairs-floor-1",
    );
    expect(hostF1.ok).toBe(true);
    expect(allyF1.ok).toBe(true);
    host.game = hostF1.gameplay;
    host.actor = hostF1.wanderer;
    ally.game = allyF1.gameplay;
    ally.actor = allyF1.wanderer;
    expect(getTowerFloorForX(host.actor.position.x).shortLabel).toBe("FLOOR 1");
    expect(getTowerFloorForX(ally.actor.position.x).shortLabel).toBe("FLOOR 1");

    // 4. Ally lands the killing blow on Mossroot Golem in its final phase -> staircase unseals for BOTH players
    host.game = {
      ...host.game,
      enemies: host.game.enemies.map((e) =>
        e.id === "boss-meadow-golem" && e.bossRuntime
          ? {
              ...e,
              bossActivated: true,
              bossRevealSeconds: 0,
              bossRuntime: {
                ...e.bossRuntime,
                activePhaseIndex: 2,
                triggeredPhaseIndices: [0, 1, 2],
              },
              health: 10,
            }
          : e,
      ),
    };
    ally.game = {
      ...ally.game,
      enemies: ally.game.enemies.map((e) =>
        e.id === "boss-meadow-golem" && e.bossRuntime
          ? {
              ...e,
              bossActivated: true,
              bossRevealSeconds: 0,
              bossRuntime: {
                ...e.bossRuntime,
                activePhaseIndex: 2,
                triggeredPhaseIndices: [0, 1, 2],
              },
              health: 10,
            }
          : e,
      ),
    };
    host.session.lastObservedGameplay = host.game;
    ally.session.lastObservedGameplay = ally.game;

    const golem = ally.game.enemies.find((e) => e.id === "boss-meadow-golem");
    expect(golem).toBeDefined();
    if (!golem) return;
    ally.actor = {
      ...ally.actor,
      position: { x: golem.position.x - 1.2, y: golem.position.y },
    };
    const finisher = requestBasicAttack(
      { ...ally.game, attackCooldownSeconds: 0 },
      ally.actor.position,
      { x: 1, y: 0 },
      resolvePos,
      undefined,
      1,
    );
    ally.game = finisher.gameplay;
    sim.stepFrames(30);

    // 5. Both climb npc-stairs-floor-2 -> Moss-Frost Rest Landing -> npc-stairs-landing-1-2 -> Floor 2 · Frostspire Reach
    const hostRest = ascendTowerStaircasePortal(
      host.game,
      host.actor,
      "npc-stairs-floor-2",
    );
    const allyRest = ascendTowerStaircasePortal(
      ally.game,
      ally.actor,
      "npc-stairs-floor-2",
    );
    expect(hostRest.ok).toBe(true);
    expect(allyRest.ok).toBe(true);
    expect(getTowerFloorForX(hostRest.wanderer.position.x).shortLabel).toBe(
      "LANDING 1",
    );
    expect(getTowerFloorForX(allyRest.wanderer.position.x).shortLabel).toBe(
      "LANDING 1",
    );

    const hostF2 = ascendTowerStaircasePortal(
      hostRest.gameplay,
      hostRest.wanderer,
      "npc-stairs-landing-1-2",
    );
    const allyF2 = ascendTowerStaircasePortal(
      allyRest.gameplay,
      allyRest.wanderer,
      "npc-stairs-landing-1-2",
    );
    expect(hostF2.ok).toBe(true);
    expect(allyF2.ok).toBe(true);
    host.game = hostF2.gameplay;
    host.actor = hostF2.wanderer;
    ally.game = allyF2.gameplay;
    ally.actor = allyF2.wanderer;

    expect(getTowerFloorForX(host.actor.position.x).name).toBe(
      "Frostspire Reach",
    );
    expect(getTowerFloorForX(ally.actor.position.x).name).toBe(
      "Frostspire Reach",
    );
    sim.stepFrames(20);

    // Frostbound Monolith (Act 2 boss) is present on both Host and Guest in Floor 2
    expect(
      host.game.enemies.some((e) => e.id === "zone-boss-frost-colossus"),
    ).toBe(true);
    expect(
      ally.game.enemies.some((e) => e.id === "zone-boss-frost-colossus"),
    ).toBe(true);
  });
});
