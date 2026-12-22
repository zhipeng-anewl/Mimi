import { createDrizzleConfigRepository } from "./repository";
import { createConfigService, type ConfigService } from "./service";

let service: ConfigService | null = null;

export function getConfigService(): ConfigService {
  if (service === null) {
    service = createConfigService({
      repository: createDrizzleConfigRepository(),
    });
  }

  return service;
}
