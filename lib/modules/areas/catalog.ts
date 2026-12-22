export const CAMPUS_NAME = "示例大学示例校区";
export const DORM_ZONE_NAME = "示例公寓";
export const DORM_BUILDING_COUNT = 11;

const SEVEN_FLOOR_BUILDINGS: ReadonlySet<number> = new Set([4, 5, 8, 11]);
const ROOMS_PER_LOWER_FLOOR = 28;
const ROOMS_ON_TOP_FLOOR = 14;

export interface DormFloorDefinition {
  readonly floor: number;
  readonly rooms: readonly string[];
}

export interface DormBuildingDefinition {
  readonly number: number;
  readonly name: string;
  readonly floorCount: number;
  readonly floors: readonly DormFloorDefinition[];
}

export function floorCountForBuilding(buildingNumber: number): number {
  if (
    !Number.isInteger(buildingNumber) ||
    buildingNumber < 1 ||
    buildingNumber > DORM_BUILDING_COUNT
  ) {
    throw new RangeError(`楼栋编号必须在 1-${DORM_BUILDING_COUNT} 之间`);
  }

  return SEVEN_FLOOR_BUILDINGS.has(buildingNumber) ? 7 : 6;
}

export function roomsForFloor(floor: number): readonly string[] {
  if (!Number.isInteger(floor) || floor < 1 || floor > 7) {
    throw new RangeError("楼层必须在 1-7 之间");
  }

  const count = floor === 7 ? ROOMS_ON_TOP_FLOOR : ROOMS_PER_LOWER_FLOOR;

  return Array.from({ length: count }, (_, index) => {
    const roomNumber = index + 1;
    return `${floor}${roomNumber.toString().padStart(2, "0")}`;
  });
}

export function isValidRoomForFloor(floor: number, room: string): boolean {
  try {
    return roomsForFloor(floor).includes(room);
  } catch {
    return false;
  }
}

export function isValidFloorForBuilding(
  buildingNumber: number,
  floor: number,
): boolean {
  return (
    Number.isInteger(floor) &&
    floor >= 1 &&
    floor <= floorCountForBuilding(buildingNumber)
  );
}

function createBuilding(
  buildingNumber: number,
): DormBuildingDefinition {
  const floorCount = floorCountForBuilding(buildingNumber);
  const floors = Array.from({ length: floorCount }, (_, index) => {
    const floor = index + 1;

    return { floor, rooms: roomsForFloor(floor) };
  });

  return {
    number: buildingNumber,
    name: `${buildingNumber}栋`,
    floorCount,
    floors,
  };
}

export const DORM_BUILDINGS: readonly DormBuildingDefinition[] = Array.from(
  { length: DORM_BUILDING_COUNT },
  (_, index) => createBuilding(index + 1),
);
