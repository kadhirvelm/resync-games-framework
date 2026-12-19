import { Module } from "@nestjs/common";
import { RedisModule } from "../infra/redis/redis.module";
import { GameRoomGateway } from "./game-room.gateway";
import { GameRoomStore } from "./game-room.store";
import { WanderersRoomGateway } from "./wanderers-room.gateway";
import { WanderersRoomService } from "./wanderers-room.service";

/**
 * WebSocket room handling for the game client (join, leave, room state)
 * and authoritative Wanderers co-op combat commands.
 */
@Module({
  exports: [
    GameRoomGateway,
    GameRoomStore,
    WanderersRoomGateway,
    WanderersRoomService,
  ],
  imports: [RedisModule],
  providers: [
    GameRoomGateway,
    GameRoomStore,
    WanderersRoomGateway,
    WanderersRoomService,
  ],
})
export class GameRoomModule {}
