import { Body, Controller, Req } from "@nestjs/common";
import {
  type WanderersContentServiceApi,
  WanderersContentServiceDefinition,
} from "@resync-game-framework/api";
import type { Request } from "express";
import { ConfigurationService } from "src/configuration/configuration.service";
import {
  getDecorator,
  type ServiceControllerInterface,
} from "src/genericTypes/controller";
import { resolvePlayerId } from "src/player/playerCookie";
import { WanderersContentService } from "./wanderersContent.service";

type Payload<Key extends keyof WanderersContentServiceApi> =
  WanderersContentServiceApi[Key]["payload"];

/**
 * REST entry point for The Wanderers drawing-to-playable content definitions,
 * lifecycle transitions, world placements, immutable releases, and rollbacks.
 */
@Controller(WanderersContentServiceDefinition.controller)
export class WanderersContentController
  implements ServiceControllerInterface<WanderersContentServiceApi>
{
  public constructor(
    private readonly wanderersContentService: WanderersContentService,
    private readonly configurationService: ConfigurationService,
  ) {}

  /**
   * @param payload - Content id, revision, and optional optimistic guard
   * @param request - Incoming request carrying the player cookie
   * @returns Approved content definition record
   */
  @getDecorator(WanderersContentServiceDefinition.endpoints.approve)
  public approve(@Body() payload: Payload<"approve">, @Req() request: Request) {
    return this.wanderersContentService.approve(
      this.playerId(request),
      payload,
    );
  }

  /**
   * @param payload - Content id and optional reason
   * @param request - Incoming request carrying the player cookie
   * @returns Archived content definition record
   */
  @getDecorator(WanderersContentServiceDefinition.endpoints.archive)
  public archive(@Body() payload: Payload<"archive">, @Req() request: Request) {
    return this.wanderersContentService.archive(
      this.playerId(request),
      payload,
    );
  }

  /**
   * @param payload - Placement id and optional optimistic guard
   * @param request - Incoming request carrying the player cookie
   * @returns Deletion confirmation
   */
  @getDecorator(WanderersContentServiceDefinition.endpoints.deletePlacement)
  public deletePlacement(
    @Body() payload: Payload<"deletePlacement">,
    @Req() request: Request,
  ) {
    return this.wanderersContentService.deletePlacement(
      this.playerId(request),
      payload,
    );
  }

  /**
   * @param payload - Content id and optional revision
   * @param request - Incoming request carrying the player cookie
   * @returns Hydrated content definition bundle
   */
  @getDecorator(WanderersContentServiceDefinition.endpoints.get)
  public get(@Body() payload: Payload<"get">, @Req() request: Request) {
    return this.wanderersContentService.get(this.playerId(request), payload);
  }

  /**
   * @param payload - Release id
   * @param request - Incoming request carrying the player cookie
   * @returns Published immutable release manifest
   */
  @getDecorator(WanderersContentServiceDefinition.endpoints.getRelease)
  public getRelease(
    @Body() payload: Payload<"getRelease">,
    @Req() request: Request,
  ) {
    return this.wanderersContentService.getRelease(
      this.playerId(request),
      payload,
    );
  }

  /**
   * @param payload - Optional list filters
   * @param request - Incoming request carrying the player cookie
   * @returns Matching definitions and placements
   */
  @getDecorator(WanderersContentServiceDefinition.endpoints.list)
  public list(@Body() payload: Payload<"list">, @Req() request: Request) {
    return this.wanderersContentService.list(this.playerId(request), payload);
  }

  /**
   * @param payload - Optional limit
   * @param request - Incoming request carrying the player cookie
   * @returns Active release id and summary list
   */
  @getDecorator(WanderersContentServiceDefinition.endpoints.listReleases)
  public listReleases(
    @Body() payload: Payload<"listReleases">,
    @Req() request: Request,
  ) {
    return this.wanderersContentService.listReleases(
      this.playerId(request),
      payload,
    );
  }

  /**
   * @param payload - Release id, includeDrafts, and optional regionId
   * @param request - Incoming request carrying the player cookie
   * @returns Resolved manifest and validation result
   */
  @getDecorator(WanderersContentServiceDefinition.endpoints.previewResolve)
  public previewResolve(
    @Body() payload: Payload<"previewResolve">,
    @Req() request: Request,
  ) {
    return this.wanderersContentService.previewResolve(
      this.playerId(request),
      payload,
    );
  }

  /**
   * @param payload - Release label, optional explicit refs/placements, and idempotencyKey
   * @param request - Incoming request carrying the player cookie
   * @returns Published immutable release manifest
   */
  @getDecorator(WanderersContentServiceDefinition.endpoints.publishRelease)
  public publishRelease(
    @Body() payload: Payload<"publishRelease">,
    @Req() request: Request,
  ) {
    return this.wanderersContentService.publishRelease(
      this.playerId(request),
      payload,
    );
  }

  /**
   * @param payload - Target release id and optional reason
   * @param request - Incoming request carrying the player cookie
   * @returns Rollback confirmation
   */
  @getDecorator(WanderersContentServiceDefinition.endpoints.rollbackRelease)
  public rollbackRelease(
    @Body() payload: Payload<"rollbackRelease">,
    @Req() request: Request,
  ) {
    return this.wanderersContentService.rollbackRelease(
      this.playerId(request),
      payload,
    );
  }

  /**
   * @param payload - Draft definition, optional expectedRevision, and idempotencyKey
   * @param request - Incoming request carrying the player cookie
   * @returns Persisted draft revision
   */
  @getDecorator(WanderersContentServiceDefinition.endpoints.saveDraft)
  public saveDraft(
    @Body() payload: Payload<"saveDraft">,
    @Req() request: Request,
  ) {
    return this.wanderersContentService.saveDraft(
      this.playerId(request),
      payload,
    );
  }

  /**
   * @param payload - Placement data, optional expectedRevision, and idempotencyKey
   * @param request - Incoming request carrying the player cookie
   * @returns Persisted placement record
   */
  @getDecorator(WanderersContentServiceDefinition.endpoints.savePlacement)
  public savePlacement(
    @Body() payload: Payload<"savePlacement">,
    @Req() request: Request,
  ) {
    return this.wanderersContentService.savePlacement(
      this.playerId(request),
      payload,
    );
  }

  /**
   * @param payload - Stored id/revision or inline definition/placement
   * @param request - Incoming request carrying the player cookie
   * @returns Structured validation result
   */
  @getDecorator(WanderersContentServiceDefinition.endpoints.validate)
  public validate(
    @Body() payload: Payload<"validate">,
    @Req() request: Request,
  ) {
    return this.wanderersContentService.validate(
      this.playerId(request),
      payload,
    );
  }

  private playerId(request: Request): string {
    return resolvePlayerId(
      request,
      this.configurationService.get("BACKEND_API_URL"),
    );
  }
}
