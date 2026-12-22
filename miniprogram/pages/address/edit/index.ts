import {
  createAddress,
  fetchAddress,
  fetchDormBuildings,
  updateAddress,
  type AddressUpdateInput,
  type DormBuildingOption,
  type DormFloorOption,
} from "../../../api/addresses";
import { ApiError } from "../../../utils/request";
import {
  clearSession,
  getValidSession,
} from "../../../utils/session";

interface PickerEvent {
  detail: {
    value: string;
  };
}

interface InputEvent {
  detail: {
    value: string;
  };
}

interface SwitchEvent {
  detail: {
    value: boolean;
  };
}

interface AddressEditData {
  loading: boolean;
  saving: boolean;
  isEdit: boolean;
  addressId: string;
  buildings: DormBuildingOption[];
  buildingIndex: number;
  floorOptions: DormFloorOption[];
  floorIndex: number;
  roomOptions: string[];
  roomIndex: number;
  contactName: string;
  phone: string;
  isDefault: boolean;
  error: string;
}

interface AddressEditCustom {
  loadPage(): Promise<void>;
  goLogin(): void;
  applyBuildingIndex(index: number): void;
  onBuildingChange(event: PickerEvent): void;
  onFloorChange(event: PickerEvent): void;
  onRoomChange(event: PickerEvent): void;
  onContactInput(event: InputEvent): void;
  onPhoneInput(event: InputEvent): void;
  onDefaultChange(event: SwitchEvent): void;
  save(): Promise<void>;
}

Page<AddressEditData, AddressEditCustom>({
  data: {
    loading: true,
    saving: false,
    isEdit: false,
    addressId: "",
    buildings: [],
    buildingIndex: 0,
    floorOptions: [],
    floorIndex: 0,
    roomOptions: [],
    roomIndex: 0,
    contactName: "",
    phone: "",
    isDefault: false,
    error: "",
  },

  onLoad(options) {
    const addressId = options.id ?? "";

    this.setData({
      addressId,
      isEdit: addressId.length > 0,
    });
    void this.loadPage();
  },

  onShow() {
    if (!this.data.loading && this.data.buildings.length === 0) {
      void this.loadPage();
    }
  },

  async loadPage() {
    const session = getValidSession();

    if (session === null) {
      this.setData({ loading: false });
      this.goLogin();
      return;
    }

    this.setData({ loading: true, error: "" });

    try {
      const result = await fetchDormBuildings(session.token);
      this.setData({ buildings: result.buildings });

      if (this.data.addressId.length > 0) {
        const address = await fetchAddress(session.token, this.data.addressId);
        const buildingIndex = result.buildings.findIndex(
          (building) => building.id === address.buildingId,
        );
        const building =
          result.buildings[buildingIndex === -1 ? 0 : buildingIndex];
        const floorOptions = building?.floors ?? [];
        const floorIndex = Math.max(
          0,
          floorOptions.findIndex((floor) => floor.floor === address.floor),
        );

        this.setData({
          buildingIndex: buildingIndex === -1 ? 0 : buildingIndex,
          floorOptions,
          floorIndex,
          roomOptions: floorOptions[floorIndex]?.rooms ?? [],
          roomIndex: Math.max(
            0,
            (floorOptions[floorIndex]?.rooms ?? []).indexOf(address.room),
          ),
          contactName: address.contactName,
          phone: "",
          isDefault: address.isDefault,
        });
      } else if (result.buildings.length > 0) {
        this.applyBuildingIndex(0);
      }
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        clearSession();
        this.goLogin();
        return;
      }

      this.setData({
        error: error instanceof Error ? error.message : "加载地址信息失败",
      });
    } finally {
      this.setData({ loading: false });
    }
  },

  goLogin() {
    wx.navigateTo({ url: "/pages/login/login" });
  },

  applyBuildingIndex(index) {
    const building = this.data.buildings[index];
    const floorOptions = building?.floors ?? [];
    const firstFloor = floorOptions[0];

    this.setData({
      buildingIndex: index,
      floorOptions,
      floorIndex: 0,
      roomOptions: firstFloor?.rooms ?? [],
      roomIndex: 0,
    });
  },

  onBuildingChange(event) {
    this.applyBuildingIndex(Number(event.detail.value));
  },

  onFloorChange(event) {
    const floorIndex = Number(event.detail.value);
    const floor = this.data.floorOptions[floorIndex];

    this.setData({
      floorIndex,
      roomOptions: floor?.rooms ?? [],
      roomIndex: 0,
    });
  },

  onRoomChange(event) {
    this.setData({ roomIndex: Number(event.detail.value) });
  },

  onContactInput(event) {
    this.setData({ contactName: event.detail.value });
  },

  onPhoneInput(event) {
    this.setData({ phone: event.detail.value });
  },

  onDefaultChange(event) {
    this.setData({ isDefault: event.detail.value });
  },

  async save() {
    if (this.data.saving) {
      return;
    }

    const session = getValidSession();

    if (session === null) {
      this.goLogin();
      return;
    }

    const building = this.data.buildings[this.data.buildingIndex];
    const floor = this.data.floorOptions[this.data.floorIndex];
    const room = this.data.roomOptions[this.data.roomIndex];
    const contactName = this.data.contactName.trim();
    const phone = this.data.phone.trim();

    if (building === undefined || floor === undefined || room === undefined) {
      this.setData({ error: "请选择楼栋、楼层和房间" });
      return;
    }

    if (contactName.length === 0) {
      this.setData({ error: "请填写联系人" });
      return;
    }

    if (!this.data.isEdit && phone.length === 0) {
      this.setData({ error: "请填写手机号" });
      return;
    }

    this.setData({ saving: true, error: "" });

    try {
      if (this.data.isEdit) {
        const input: AddressUpdateInput = {
          buildingId: building.id,
          floor: floor.floor,
          room,
          contactName,
          isDefault: this.data.isDefault,
          ...(phone.length > 0 ? { phone } : {}),
        };

        await updateAddress(session.token, this.data.addressId, input);
      } else {
        await createAddress(session.token, {
          buildingId: building.id,
          floor: floor.floor,
          room,
          contactName,
          phone,
          isDefault: this.data.isDefault,
        });
      }

      wx.showToast({ title: "已保存", icon: "success" });
      setTimeout(() => {
        wx.navigateBack({ delta: 1 });
      }, 400);
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        clearSession();
        this.goLogin();
        return;
      }

      this.setData({
        error: error instanceof Error ? error.message : "保存地址失败",
      });
    } finally {
      this.setData({ saving: false });
    }
  },
});
