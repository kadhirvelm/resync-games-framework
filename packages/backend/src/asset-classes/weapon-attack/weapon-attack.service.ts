import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  OnModuleInit,
  Optional,
} from "@nestjs/common";
import {
  WEAPON_ATTACK_PROVIDERS,
  WEAPON_ATTACK_STYLES,
  type WeaponAttackProvider,
  type WeaponAttackServiceApi,
  type WeaponAttackStyle,
} from "@resync-game-framework/api";
import { ConfigurationService } from "src/configuration/configuration.service";
import {
  ASSET_GENERATION_JOB_TIMEOUT_MS,
  GenerationQueueService,
} from "src/generation-queue/generationQueue.service";
import { WeaponAttackAgent } from "src/mastra/agents/weapon-attack/weaponAttackAgent";
import { requireGenerationId } from "../shared/requireGenerationId";
import { readWeaponAttack, readWeaponAttacks } from "./readWeaponAttacks";
import { WEAPON_ATTACK_STORAGE } from "./weaponAttackStorage";

const DATA_URL_PREFIX = /^data:image\/(png|jpeg|jpg|webp);base64,/i;
const MAX_PROMPT_LENGTH = 2000;
const MAX_TITLE_LENGTH = 100;

interface QueuedWeaponAttack {
  generationId: string;
  prompt: string;
  provider: WeaponAttackProvider;
  sourceImageDataUrl: string;
  title: string;
  weaponStyle: WeaponAttackStyle;
}

/** Generates and lists active weapon attack kits built from single static drawings. */
@Injectable()
export class WeaponAttackService implements OnModuleInit {
  public constructor(
    private readonly agent: WeaponAttackAgent,
    private readonly configurationService: ConfigurationService,
    @Optional()
    private readonly generationQueue?: GenerationQueueService,
  ) {}

  /** Registers this asset class on worker-enabled processes. */
  public onModuleInit(): void {
    this.generationQueue?.register(
      "weapon-attack",
      (input: QueuedWeaponAttack) => this.executeGeneration(input),
      {
        onTimeout: (input) => this.agent.abort(input.generationId),
        timeoutMs: ASSET_GENERATION_JOB_TIMEOUT_MS,
      },
    );
  }

  /**
   * Stops an in-flight weapon attack generation.
   * @param payload - Client generation id
   * @returns Whether a queued or active run was stopped
   */
  public async cancel(
    payload: WeaponAttackServiceApi["cancel"]["payload"],
  ): Promise<WeaponAttackServiceApi["cancel"]["response"]> {
    const generationId = requireGenerationId(payload.generationId);
    const [queued, active] = await Promise.all([
      this.generationQueue?.cancel(generationId) ?? false,
      this.agent.abort(generationId),
    ]);
    return { stopped: queued || active };
  }

  /**
   * Durably queues one weapon attack conversion without blocking HTTP.
   * @param payload - Source weapon drawing, style, optional title/notes, and provider
   * @returns Resolves after BullMQ records the job
   */
  public async enqueue(
    payload: WeaponAttackServiceApi["generate"]["payload"],
  ): Promise<void> {
    const input = this.prepareGeneration(payload);
    if (!this.generationQueue) {
      throw new InternalServerErrorException(
        "Asset generation queue is unavailable.",
      );
    }
    await this.generationQueue.enqueue(
      "weapon-attack",
      input.generationId,
      input,
    );
  }

  /**
   * Generates icon, horizontal held/attack/effect sprites, and a 3-frame attack strip.
   * @param payload - Source weapon drawing, style, optional title/notes, and provider
   * @returns Stored weapon attack asset
   */
  public async generate(
    payload: WeaponAttackServiceApi["generate"]["payload"],
  ): Promise<WeaponAttackServiceApi["generate"]["response"]> {
    const input = this.prepareGeneration(payload);
    if (this.generationQueue) {
      return this.generationQueue.enqueueAndWait(
        "weapon-attack",
        input.generationId,
        input,
      );
    }
    return this.executeGeneration(input);
  }

  /**
   * Lists stored weapon attack kits, newest first.
   * @returns Hydrated list response
   */
  public async list(): Promise<WeaponAttackServiceApi["list"]["response"]> {
    const weaponAttacks = await readWeaponAttacks(
      WEAPON_ATTACK_STORAGE.rootPath(),
      this.getPublicBaseUrl(),
    );
    return { weaponAttacks };
  }

  private async executeGeneration(
    input: QueuedWeaponAttack,
  ): Promise<WeaponAttackServiceApi["generate"]["response"]> {
    const existing = await readWeaponAttack(
      WEAPON_ATTACK_STORAGE.rootPath(),
      input.generationId,
      this.getPublicBaseUrl(),
    );
    if (existing) return existing;

    const generated = await this.agent.query(input);
    const asset = await readWeaponAttack(
      WEAPON_ATTACK_STORAGE.rootPath(),
      generated.id,
      this.getPublicBaseUrl(),
    );
    if (!asset) {
      throw new InternalServerErrorException(
        `Weapon attack generation completed without writing ${generated.id}.`,
      );
    }
    return asset;
  }

  /** @returns Absolute public URL of the weapon-attacks folder */
  private getPublicBaseUrl(): string {
    return WEAPON_ATTACK_STORAGE.publicUrl(
      this.configurationService.get("BACKEND_API_URL"),
    );
  }

  private prepareGeneration(
    payload: WeaponAttackServiceApi["generate"]["payload"],
  ): QueuedWeaponAttack {
    const generationId = requireGenerationId(payload.generationId);
    const sourceImageDataUrl = payload.sourceImageDataUrl?.trim() ?? "";
    if (!DATA_URL_PREFIX.test(sourceImageDataUrl)) {
      throw new BadRequestException(
        "Source image must be a base64 PNG, JPEG, or WebP data URL.",
      );
    }
    const prompt = (payload.prompt ?? "").trim();
    if (prompt.length > MAX_PROMPT_LENGTH) {
      throw new BadRequestException(
        `Notes must be ${MAX_PROMPT_LENGTH} characters or fewer.`,
      );
    }
    const title = (payload.title ?? "").trim();
    if (title.length > MAX_TITLE_LENGTH) {
      throw new BadRequestException(
        `Title must be ${MAX_TITLE_LENGTH} characters or fewer.`,
      );
    }
    const provider = requireProvider(payload.provider);
    const weaponStyle = requireWeaponStyle(payload.weaponStyle);

    return {
      generationId,
      prompt,
      provider,
      sourceImageDataUrl,
      title,
      weaponStyle,
    };
  }
}

function requireProvider(
  value: WeaponAttackProvider | undefined,
): WeaponAttackProvider {
  if (value === undefined) return "gemini";
  if (WEAPON_ATTACK_PROVIDERS.includes(value)) return value;
  throw new BadRequestException(
    `Provider must be one of: ${WEAPON_ATTACK_PROVIDERS.join(", ")}.`,
  );
}

function requireWeaponStyle(
  value: WeaponAttackStyle | undefined,
): WeaponAttackStyle {
  if (value === undefined) return "thrust";
  if (WEAPON_ATTACK_STYLES.includes(value)) return value;
  throw new BadRequestException(
    `Weapon style must be one of: ${WEAPON_ATTACK_STYLES.join(", ")}.`,
  );
}
