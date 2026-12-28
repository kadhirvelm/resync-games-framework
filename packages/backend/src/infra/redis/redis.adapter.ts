import { INestApplicationContext } from "@nestjs/common";
import { IoAdapter } from "@nestjs/platform-socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { ServerOptions } from "socket.io";
import { RedisService } from "./redis.service";

/**
 * Smallest message worth compressing. Position updates are a few hundred bytes
 * and sent constantly, so only large ones, such as full co-op worlds, qualify.
 */
const COMPRESSION_THRESHOLD_BYTES = 2_048;

export class RedisIoAdapter extends IoAdapter {
  private adapterConstructor: ReturnType<typeof createAdapter> | null = null;

  constructor(
    app: INestApplicationContext,
    private readonly redisService: RedisService,
  ) {
    super(app);
  }

  async connectToRedis() {
    const pubClient = this.redisService.getPublisher();
    const subClient = this.redisService.getSubscriber();

    this.adapterConstructor = createAdapter(pubClient, subClient);
  }

  createIOServer(port: number, options?: ServerOptions) {
    const server = super.createIOServer(port, {
      ...options,
      perMessageDeflate: {
        // Fresh state per message keeps idle connections from holding memory.
        clientNoContextTakeover: true,
        serverNoContextTakeover: true,
        threshold: COMPRESSION_THRESHOLD_BYTES,
      },
    } as ServerOptions);
    if (!this.adapterConstructor) {
      throw new Error(
        "Redis adapter not initialized - call connectToRedis() first",
      );
    }
    server.adapter(this.adapterConstructor);
    return server;
  }
}
