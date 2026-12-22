import { describe, expect, it } from "vitest";

import {
  DORM_BUILDINGS,
  floorCountForBuilding,
  isValidRoomForFloor,
  roomsForFloor,
} from "@/lib/modules/areas/catalog";

describe("Donghe dorm catalog", () => {
  it("defines 11 buildings with the expected floor counts", () => {
    expect(DORM_BUILDINGS).toHaveLength(11);

    for (const building of DORM_BUILDINGS) {
      const expected = [4, 5, 8, 11].includes(building.number) ? 7 : 6;
      expect(building.floorCount).toBe(expected);
      expect(floorCountForBuilding(building.number)).toBe(expected);
    }
  });

  it("defines 28 rooms on floors 1-6 and 14 rooms on floor 7", () => {
    expect(roomsForFloor(1)).toHaveLength(28);
    expect(roomsForFloor(1)[0]).toBe("101");
    expect(roomsForFloor(1)[27]).toBe("128");
    expect(roomsForFloor(6)[0]).toBe("601");
    expect(roomsForFloor(6)[27]).toBe("628");
    expect(roomsForFloor(7)).toHaveLength(14);
    expect(roomsForFloor(7)[0]).toBe("701");
    expect(roomsForFloor(7)[13]).toBe("714");
  });

  it("validates room numbers against the floor", () => {
    expect(isValidRoomForFloor(3, "305")).toBe(true);
    expect(isValidRoomForFloor(5, "516")).toBe(true);
    expect(isValidRoomForFloor(7, "714")).toBe(true);
    expect(isValidRoomForFloor(1, "102")).toBe(true);
    expect(isValidRoomForFloor(1, "129")).toBe(false);
    expect(isValidRoomForFloor(7, "715")).toBe(false);
    expect(isValidRoomForFloor(8, "801")).toBe(false);
  });
});
