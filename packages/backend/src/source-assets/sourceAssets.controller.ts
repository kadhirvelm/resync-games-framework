import { Body, Controller, Get, Param, Req, Res } from "@nestjs/common";
import {
  type SourceAssetServiceApi,
  SourceAssetServiceDefinition,
} from "@resync-game-framework/api";
import type { Request, Response } from "express";
import { ConfigurationService } from "src/configuration/configuration.service";
import {
  getDecorator,
  type ServiceControllerInterface,
} from "src/genericTypes/controller";
import { resolvePlayerId } from "src/player/playerCookie";
import { SourceAssetsService } from "./sourceAssets.service";

type Payload<Key extends keyof SourceAssetServiceApi> =
  SourceAssetServiceApi[Key]["payload"];

/**
 * REST entry point for ingesting private source images, creating derived
 * content-addressed PNG renditions, and serving owner-scoped original bytes.
 */
@Controller(SourceAssetServiceDefinition.controller)
export class SourceAssetsController
  implements ServiceControllerInterface<SourceAssetServiceApi>
{
  public constructor(
    private readonly sourceAssetsService: SourceAssetsService,
    private readonly configurationService: ConfigurationService,
  ) {}

  /**
   * @param payload - Source asset id, purpose, and transform settings
   * @param request - Incoming request carrying the player cookie
   * @returns The persisted derived rendition record
   */
  @getDecorator(SourceAssetServiceDefinition.endpoints.createRendition)
  public createRendition(
    @Body() payload: Payload<"createRendition">,
    @Req() request: Request,
  ) {
    return this.sourceAssetsService.createRendition(
      this.playerId(request),
      payload,
    );
  }

  /**
   * @param payload - Source asset id and optional optimistic revision guard
   * @param request - Incoming request carrying the player cookie
   * @returns Deletion confirmation
   */
  @getDecorator(SourceAssetServiceDefinition.endpoints.delete)
  public delete(@Body() payload: Payload<"delete">, @Req() request: Request) {
    return this.sourceAssetsService.delete(this.playerId(request), payload);
  }

  /**
   * @param payload - Source asset id
   * @param request - Incoming request carrying the player cookie
   * @returns Source asset record and derived renditions
   */
  @getDecorator(SourceAssetServiceDefinition.endpoints.get)
  public get(@Body() payload: Payload<"get">, @Req() request: Request) {
    return this.sourceAssetsService.get(this.playerId(request), payload);
  }

  /**
   * Streams the private original image bytes exclusively to its owning browser
   * player with `Cache-Control: private, no-store`.
   * @param id - Source asset id
   * @param request - Incoming request carrying the player cookie
   * @param response - Express response receiving the binary image bytes
   */
  @Get(":id/original")
  public async getOriginal(
    @Param("id") id: string,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const file = await this.sourceAssetsService.getOriginal(
      this.playerId(request),
      id,
    );
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("Content-Type", file.mimeType);
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader(
      "Content-Disposition",
      `inline; filename="${file.originalFilename}"`,
    );
    response.send(file.buffer);
  }

  /**
   * @param payload - Raw base64 image bytes and metadata
   * @param request - Incoming request carrying the player cookie
   * @returns The persisted source asset record
   */
  @getDecorator(SourceAssetServiceDefinition.endpoints.ingest)
  public ingest(@Body() payload: Payload<"ingest">, @Req() request: Request) {
    return this.sourceAssetsService.ingest(this.playerId(request), payload);
  }

  /**
   * @param payload - Optional list filters
   * @param request - Incoming request carrying the player cookie
   * @returns Matching source assets and associated renditions
   */
  @getDecorator(SourceAssetServiceDefinition.endpoints.list)
  public list(@Body() payload: Payload<"list">, @Req() request: Request) {
    return this.sourceAssetsService.list(this.playerId(request), payload);
  }

  private playerId(request: Request): string {
    return resolvePlayerId(
      request,
      this.configurationService.get("BACKEND_API_URL"),
    );
  }
}
