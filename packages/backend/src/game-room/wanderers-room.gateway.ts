import { Injectable } from "@nestjs/common";
import { ConnectedSocket, MessageBody } from "@nestjs/websockets";
import {
  RoomEventsDefinition,
  type WanderersAdminActionPayload,
  WanderersCombatEventsDefinition,
  type WanderersCommandAck,
  type WanderersCoopSyncPayload,
  type WanderersRequestSyncPayload,
  type WanderersStartRunPayload,
  type WanderersSubmitCommandPayload,
  type WanderersWebsocketEvents,
} from "@resync-game-framework/api";
import {
  getSocketDecorator,
  SocketGatewayHandler,
} from "src/websockets/socket";
import { SocketGateway } from "src/websockets/socket.gateway";
import type { TypedSocketClient } from "src/websockets/types";
import { WanderersRoomService } from "./wanderers-room.service";

/**
 * Authoritative Socket.IO gateway for The Wanderers co-op combat rooms.
 * Consumes `WanderersCombatEventsDefinition` from `@resync-game-framework/api`
 * and delegates simulation/validation to `WanderersRoomService`.
 */
@Injectable()
export class WanderersRoomGateway
  extends SocketGateway<WanderersWebsocketEvents>
  implements SocketGatewayHandler<WanderersWebsocketEvents>
{
  /**
   * Creates the gateway and connects the authoritative room broadcaster.
   * @param wanderersRoomService - Authoritative Wanderers combat and room service
   */
  public constructor(
    private readonly wanderersRoomService: WanderersRoomService,
  ) {
    super(WanderersCombatEventsDefinition);
    this.wanderersRoomService.setBroadcaster({
      emitCoopFrame: (roomId, frame, excludeSocketId) => {
        if (!this.isServerReady || !this.server) {
          return;
        }
        // Guests send no world checkpoint. Their casts can live entirely on the
        // player packet, even when the discrete event queue is empty.
        const isEphemeralPositionOnly =
          frame.events.length === 0 &&
          frame.world === undefined &&
          !frame.player.visuals &&
          !frame.player.echoes?.length;
        if (excludeSocketId) {
          const target = this.server.to(roomId).except(excludeSocketId);
          const emitter =
            isEphemeralPositionOnly && "volatile" in target
              ? target.volatile
              : target;
          emitter.emit(
            WanderersCombatEventsDefinition.serverToClient.wanderersCoopFrame,
            frame,
          );
          return;
        }
        if (isEphemeralPositionOnly && "volatile" in this.server) {
          this.server.volatile
            .to(roomId)
            .emit(
              WanderersCombatEventsDefinition.serverToClient.wanderersCoopFrame,
              frame,
            );
          return;
        }
        this.getServerEmitter(roomId).wanderersCoopFrame(frame);
      },
      emitDelta: (roomId, delta) => {
        if (!this.isServerReady) {
          return;
        }
        this.getServerEmitter(roomId).wanderersCombatDelta(delta);
      },
      emitSnapshot: (roomId, snapshot) => {
        if (!this.isServerReady) {
          return;
        }
        this.getServerEmitter(roomId).wanderersCombatSnapshot(snapshot);
      },
    });
  }

  /**
   * Starts or restarts a seeded authoritative Wanderers co-op run (host only).
   * @param payload - Room code, optional seed, and explicit lab mutation flag
   * @param client - Requesting host socket
   * @returns Command ack containing updated room and recovery snapshot
   */
  @getSocketDecorator(
    WanderersCombatEventsDefinition.clientToServer.wanderersStartRun,
  )
  public async wanderersStartRun(
    @MessageBody() payload: WanderersStartRunPayload,
    @ConnectedSocket() client: TypedSocketClient,
  ): Promise<WanderersCommandAck> {
    const result = await this.wanderersRoomService.startRun(payload, client.id);
    if (result.ok && result.room && this.isServerReady && this.server) {
      this.server
        .to(result.room.id)
        .emit(
          RoomEventsDefinition.serverToClient.roomStateChanged,
          result.room,
        );
    }
    return result;
  }

  /**
   * Submits one sequenced player movement/combat intent to the authoritative room.
   * @param payload - Room code, active runId, and sequenced combat command
   * @param client - Issuing player's socket
   * @returns Command ack with delta frame or deduplication flag
   */
  @getSocketDecorator(
    WanderersCombatEventsDefinition.clientToServer.wanderersSubmitCommand,
  )
  public async wanderersSubmitCommand(
    @MessageBody() payload: WanderersSubmitCommandPayload,
    @ConnectedSocket() client: TypedSocketClient,
  ): Promise<WanderersCommandAck> {
    return this.wanderersRoomService.submitCommand(payload, client.id);
  }

  /**
   * Relays and validates a full-Wilds co-op frame (`coop-wilds` mode).
   * @param payload - Player state, gameplay events, and optional host world checkpoint
   * @param client - Issuing player's socket
   * @returns Command ack (also broadcasts room state when phase changes)
   */
  @getSocketDecorator(
    WanderersCombatEventsDefinition.clientToServer.wanderersSyncCoopFrame,
  )
  public async wanderersSyncCoopFrame(
    @MessageBody() payload: WanderersCoopSyncPayload,
    @ConnectedSocket() client: TypedSocketClient,
  ): Promise<WanderersCommandAck> {
    const result = await this.wanderersRoomService.syncCoopFrame(
      payload,
      client.id,
    );
    if (result.ok && result.room && this.isServerReady && this.server) {
      this.server
        .to(result.room.id)
        .emit(
          RoomEventsDefinition.serverToClient.roomStateChanged,
          result.room,
        );
    }
    return result;
  }

  /**
   * Executes an explicit lab/admin action in solo or `allowLabMutations` rooms.
   * @param payload - Room code, active runId, and requested admin action
   * @param client - Issuing player's socket
   * @returns Command ack with updated snapshot or authorization error
   */
  @getSocketDecorator(
    WanderersCombatEventsDefinition.clientToServer.wanderersAdminAction,
  )
  public async wanderersAdminAction(
    @MessageBody() payload: WanderersAdminActionPayload,
    @ConnectedSocket() client: TypedSocketClient,
  ): Promise<WanderersCommandAck> {
    return this.wanderersRoomService.adminAction(payload, client.id);
  }

  /**
   * Sends a compact recovery snapshot to a joining, late-joining, or reconnecting player.
   * @param payload - Room code and optional last seen tick
   * @param client - Requesting player's socket
   * @returns Recovery snapshot ack
   */
  @getSocketDecorator(
    WanderersCombatEventsDefinition.clientToServer.wanderersRequestSync,
  )
  public async wanderersRequestSync(
    @MessageBody() payload: WanderersRequestSyncPayload,
    @ConnectedSocket() client: TypedSocketClient,
  ): Promise<WanderersCommandAck> {
    return this.wanderersRoomService.requestSync(payload, client.id);
  }

  /**
   * Notifies the authoritative room service when a socket disconnects so actor
   * state is preserved for reconnect and empty room timers stop cleanly.
   * @param client - Disconnected Socket.IO client
   */
  public override async handleDisconnect(
    client: TypedSocketClient,
  ): Promise<void> {
    super.handleDisconnect(client);
    await this.wanderersRoomService.handleDisconnect(client.id);
  }
}
