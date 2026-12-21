import { Body, Controller, Req } from "@nestjs/common";
import {
  type WanderersProgressionServiceApi,
  WanderersProgressionServiceDefinition,
} from "@resync-game-framework/api";
import type { Request } from "express";
import { ConfigurationService } from "src/configuration/configuration.service";
import {
  getDecorator,
  type ServiceControllerInterface,
} from "src/genericTypes/controller";
import { resolvePlayerId } from "src/player/playerCookie";
import { WanderersProgressionService } from "./wanderersProgression.service";

type Payload<Key extends keyof WanderersProgressionServiceApi> =
  WanderersProgressionServiceApi[Key]["payload"];

/**
 * REST entry point for The Wanderers persistent progression across Haven Town
 * (`"home"`) and the Wilds (`"wilds"`). Uses the anonymous `resync_player`
 * cookie to identify the browser player.
 */
@Controller(WanderersProgressionServiceDefinition.controller)
export class WanderersProgressionController
  implements ServiceControllerInterface<WanderersProgressionServiceApi>
{
  public constructor(
    private readonly progressionService: WanderersProgressionService,
    private readonly configurationService: ConfigurationService,
  ) {}

  /**
   * @param payload - Spawn position and optional initial run snapshot
   * @param request - Incoming request carrying the player cookie
   * @returns Updated progression record in `"wilds"`
   */
  @getDecorator(WanderersProgressionServiceDefinition.endpoints.enterWilds)
  public enterWilds(
    @Body() payload: Payload<"enterWilds">,
    @Req() request: Request,
  ) {
    return this.progressionService.enterWilds(
      this.playerId(request),
      payload ?? {},
    );
  }

  /**
   * @param request - Incoming request carrying the player cookie
   * @returns Current or newly initialized progression record
   */
  @getDecorator(WanderersProgressionServiceDefinition.endpoints.get)
  public get(@Req() request: Request) {
    return this.progressionService.get(this.playerId(request));
  }

  /**
   * @param request - Incoming request carrying the player cookie
   * @returns Reset progression record starting fresh in `"home"`
   */
  @getDecorator(WanderersProgressionServiceDefinition.endpoints.reset)
  public reset(@Req() request: Request) {
    return this.progressionService.reset(this.playerId(request));
  }

  /**
   * @param payload - Run summary stats and optional meta updates
   * @param request - Incoming request carrying the player cookie
   * @returns Updated progression record back in `"home"` with cleared run state
   */
  @getDecorator(WanderersProgressionServiceDefinition.endpoints.returnHome)
  public returnHome(
    @Body() payload: Payload<"returnHome">,
    @Req() request: Request,
  ) {
    return this.progressionService.returnHome(
      this.playerId(request),
      payload ?? {},
    );
  }

  /**
   * @param payload - Partial zone, position, flags, wallet, or run snapshot
   * @param request - Incoming request carrying the player cookie
   * @returns Updated progression record
   */
  @getDecorator(WanderersProgressionServiceDefinition.endpoints.save)
  public save(@Body() payload: Payload<"save">, @Req() request: Request) {
    return this.progressionService.save(this.playerId(request), payload ?? {});
  }

  /**
   * Resolves (or issues) the anonymous player UUID cookie.
   * @param request - Incoming Express request
   * @returns Browser player UUID
   */
  private playerId(request: Request): string {
    return resolvePlayerId(
      request,
      this.configurationService.get("BACKEND_API_URL"),
    );
  }
}
