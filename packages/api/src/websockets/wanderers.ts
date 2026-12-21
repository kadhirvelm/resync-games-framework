import type {
  WebsocketEvents,
  WebsocketEventsDefinition,
} from "../genericTypes/websocket";
import type {
  PowerRecipe,
  WanderersCombatCommand,
  WanderersCompactSnapshot,
  WanderersContentReleasePin,
  WanderersDeltaFrame,
  WanderersPoint,
  WanderersServerRoomState,
} from "../wanderers/types";
import type { GameRoomCommandError, GameRoomState } from "./game";

/** Payload to start or restart an authoritative Wanderers co-op run. */
export interface WanderersStartRunPayload {
  allowLabMutations?: boolean;
  /** Optional published content release pin to lock onto the room state. */
  contentReleasePin?: WanderersContentReleasePin;
  roomId: string;
  seed?: number;
}

/** Payload for submitting one sequenced player combat/movement intent. */
export interface WanderersSubmitCommandPayload {
  command: WanderersCombatCommand;
  roomId: string;
  runId: string;
}

/** Payload for an explicit lab/admin action in solo or authorized test rooms. */
export interface WanderersAdminActionPayload {
  action:
    | { kind: "equip-slot"; recipe: PowerRecipe; slotIndex: 0 | 1 | 2 }
    | { kind: "full-restore" }
    | {
        isAlpha?: boolean;
        kind: "spawn-enemy";
        enemyKind: "meadow-boss" | "slime" | "sprite";
        position: WanderersPoint;
      };
  roomId: string;
  runId: string;
}

/** Payload requesting an immediate recovery snapshot on join/reconnect. */
export interface WanderersRequestSyncPayload {
  /** Optional client content release pin checked for compatibility with the room. */
  contentReleasePin?: WanderersContentReleasePin;
  lastSeenTick?: number;
  roomId: string;
}

/** Standard acknowledgement returned by Wanderers authoritative room commands. */
export type WanderersCommandAck =
  | {
      deduplicated?: boolean;
      delta?: WanderersDeltaFrame;
      ok: true;
      room?: GameRoomState<WanderersServerRoomState>;
      snapshot?: WanderersCompactSnapshot;
    }
  | {
      error: GameRoomCommandError;
      ok: false;
      room?: GameRoomState<WanderersServerRoomState>;
    };

/** Typed Socket.IO events for Wanderers server-authoritative co-op combat. */
export interface WanderersWebsocketEvents extends WebsocketEvents {
  clientToServer: {
    wanderersAdminAction: {
      payload: WanderersAdminActionPayload;
      response: WanderersCommandAck;
    };
    wanderersRequestSync: {
      payload: WanderersRequestSyncPayload;
      response: WanderersCommandAck;
    };
    wanderersStartRun: {
      payload: WanderersStartRunPayload;
      response: WanderersCommandAck;
    };
    wanderersSubmitCommand: {
      payload: WanderersSubmitCommandPayload;
      response: WanderersCommandAck;
    };
  };
  serverToClient: {
    wanderersCombatDelta: {
      response: WanderersDeltaFrame;
    };
    wanderersCombatSnapshot: {
      response: WanderersCompactSnapshot;
    };
  };
}

/** Canonical Socket.IO event names shared by backend C5 and frontend D5. */
export const WanderersCombatEventsDefinition: WebsocketEventsDefinition<WanderersWebsocketEvents> =
  {
    clientToServer: {
      wanderersAdminAction: "wanderersAdminAction",
      wanderersRequestSync: "wanderersRequestSync",
      wanderersStartRun: "wanderersStartRun",
      wanderersSubmitCommand: "wanderersSubmitCommand",
    },
    serverToClient: {
      wanderersCombatDelta: "wanderersCombatDelta",
      wanderersCombatSnapshot: "wanderersCombatSnapshot",
    },
  };
