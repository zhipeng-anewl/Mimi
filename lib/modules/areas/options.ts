import type { BuildingRecord } from "@/lib/modules/addresses/types";

import { roomsForFloor } from "./catalog";

export interface DormFloorOption {
  readonly floor: number;
  readonly rooms: readonly string[];
}

export interface DormBuildingOption {
  readonly id: string;
  readonly name: string;
  readonly floorCount: number;
  readonly downstairsEnabled: boolean;
  readonly doorEnabled: boolean;
  readonly floors: readonly DormFloorOption[];
}

export function toDormBuildingOptions(
  buildings: readonly BuildingRecord[],
): DormBuildingOption[] {
  return buildings.map((building) => ({
    id: building.id,
    name: building.name,
    floorCount: building.floorCount,
    downstairsEnabled: building.downstairsEnabled,
    doorEnabled: building.doorEnabled,
    floors: Array.from({ length: building.floorCount }, (_, index) => {
      const floor = index + 1;
      return { floor, rooms: roomsForFloor(floor) };
    }),
  }));
}
