import { createDrizzleCatalogRepository } from "./repository";
import type { CatalogServiceDependencies } from "./service";

export function createCatalogServiceDependencies(): CatalogServiceDependencies {
  return {
    repository: createDrizzleCatalogRepository(),
  };
}
