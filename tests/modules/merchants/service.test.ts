import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import type {
  MerchantAdminView,
  MerchantContext,
  MerchantRecord,
  MerchantRepository,
  MerchantStaffRecord,
  MerchantView,
} from "@/lib/modules/merchants/types";
import {
  applyMerchant,
  approveMerchant,
  requireMerchantContext,
  updateMerchantProfile,
} from "@/lib/modules/merchants/service";
import { toMerchantView } from "@/lib/modules/merchants/view";
import { createSecretBoxKeyring } from "@/lib/modules/privacy/secret-box";
import { DomainError } from "@/lib/shared/errors";

const KEY = Buffer.alloc(32, 8).toString("base64");

class MemoryMerchantRepository implements MerchantRepository {
  readonly merchants = new Map<string, MerchantRecord>();
  readonly staff = new Map<string, MerchantStaffRecord>();
  private readonly users = new Map<
    string,
    { id: string; displayName: string | null; status: "active" | "disabled" }
  >();

  addUser(userId: string): void {
    this.users.set(userId, {
      id: userId,
      displayName: "测试用户",
      status: "active",
    });
  }

  async findActiveZoneId(): Promise<string> {
    return "zone-1";
  }

  async findUser(userId: string) {
    return this.users.get(userId) ?? null;
  }

  async findStaffByUserId(userId: string): Promise<MerchantContext | null> {
    const staff = [...this.staff.values()].find(
      (item) => item.userId === userId,
    );

    if (staff === undefined) {
      return null;
    }

    const merchant = this.merchants.get(staff.merchantId);

    return merchant === undefined ? null : { merchant, staff };
  }

  async findStaff(
    userId: string,
    merchantId: string,
  ): Promise<MerchantStaffRecord | null> {
    return (
      [...this.staff.values()].find(
        (item) => item.userId === userId && item.merchantId === merchantId,
      ) ?? null
    );
  }

  async findMerchantById(merchantId: string): Promise<MerchantRecord | null> {
    return this.merchants.get(merchantId) ?? null;
  }

  async listMerchants(): Promise<MerchantAdminView[]> {
    return [...this.merchants.values()].map((merchant) => ({
      ...toMerchantView(merchant),
      ownerUserId: null,
      ownerDisplayName: null,
    }));
  }

  async listActiveMerchants(): Promise<MerchantView[]> {
    return [...this.merchants.values()]
      .filter((merchant) => merchant.status === "active")
      .map(toMerchantView);
  }

  async applyMerchant(input: {
    userId: string;
    zoneId: string;
    name: string;
    description: string;
    pickupPointId: string | null;
    phone: {
      ciphertext: string;
      iv: string;
      keyVersion: number;
      last4: string;
    };
  }): Promise<MerchantRecord> {
    const now = new Date();
    const merchant: MerchantRecord = {
      id: randomUUID(),
      zoneId: input.zoneId,
      name: input.name,
      description: input.description,
      logoFileId: null,
      pickupPointId: input.pickupPointId,
      status: "pending",
      acceptingOrders: false,
      prepMinutes: 15,
      minOrderCents: 0,
      packFeeCents: 0,
      supportsSelfDelivery: false,
      supportsPlatformDelivery: true,
      commissionRateBps: null,
      wechatSubMchId: null,
      wechatSubMchStatus: "pending",
      contactPhoneCiphertext: input.phone.ciphertext,
      contactPhoneIv: input.phone.iv,
      piiKeyVersion: input.phone.keyVersion,
      contactPhoneLast4: input.phone.last4,
      createdAt: now,
      updatedAt: now,
    };
    this.merchants.set(merchant.id, merchant);
    this.staff.set(randomUUID(), {
      id: randomUUID(),
      merchantId: merchant.id,
      userId: input.userId,
      role: "owner",
      status: "active",
    });
    return merchant;
  }

  async approveMerchant(merchantId: string): Promise<void> {
    const merchant = this.merchants.get(merchantId);

    if (merchant !== undefined) {
      this.merchants.set(merchantId, {
        ...merchant,
        status: "active",
      });
    }

    for (const [key, staff] of this.staff) {
      if (staff.merchantId === merchantId) {
        this.staff.set(key, { ...staff, status: "active" });
      }
    }
  }

  async setMerchantStatus(
    merchantId: string,
    status: "rejected" | "suspended" | "closed",
  ): Promise<void> {
    const merchant = this.merchants.get(merchantId);

    if (merchant !== undefined) {
      this.merchants.set(merchantId, { ...merchant, status });
    }
  }

  async updateMerchantProfile(
    merchantId: string,
    input: {
      name?: string;
      description?: string;
      acceptingOrders?: boolean;
      prepMinutes?: number;
      phone?: {
        ciphertext: string;
        iv: string;
        keyVersion: number;
        last4: string;
      };
    },
  ): Promise<MerchantRecord> {
    const merchant = this.merchants.get(merchantId);

    if (merchant === undefined) {
      throw new Error("merchant missing");
    }

    const updated: MerchantRecord = {
      ...merchant,
      ...(input.name === undefined ? {} : { name: input.name }),
      ...(input.description === undefined
        ? {}
        : { description: input.description }),
      ...(input.acceptingOrders === undefined
        ? {}
        : { acceptingOrders: input.acceptingOrders }),
      ...(input.prepMinutes === undefined
        ? {}
        : { prepMinutes: input.prepMinutes }),
      ...(input.phone === undefined
        ? {}
        : {
            contactPhoneCiphertext: input.phone.ciphertext,
            contactPhoneIv: input.phone.iv,
            piiKeyVersion: input.phone.keyVersion,
            contactPhoneLast4: input.phone.last4,
          }),
      updatedAt: new Date(),
    };
    this.merchants.set(merchantId, updated);
    return updated;
  }

  async countProducts(): Promise<number> {
    return 0;
  }
}

function createFixture() {
  const repository = new MemoryMerchantRepository();
  repository.addUser("user-1");
  const deps = {
    repository,
    piiKeyring: createSecretBoxKeyring({ 1: KEY }, 1),
  };

  return { repository, deps };
}

describe("merchant service", () => {
  it("applies as a pending merchant with encrypted phone", async () => {
    const { repository, deps } = createFixture();
    const merchant = await applyMerchant(
      "user-1",
      {
        name: "示例测试小摊",
        description: "测试店铺",
        contactPhone: "13800138000",
      },
      deps,
    );

    expect(merchant.status).toBe("pending");
    expect(merchant.contactPhoneMasked).toBe("*******8000");
    const stored = [...repository.merchants.values()][0];
    expect(stored?.contactPhoneCiphertext).not.toContain("13800138000");
  });

  it("rejects a second application from the same user", async () => {
    const { deps } = createFixture();

    await applyMerchant(
      "user-1",
      { name: "店铺一", contactPhone: "13800138000" },
      deps,
    );

    await expect(
      applyMerchant(
        "user-1",
        { name: "店铺二", contactPhone: "13800138001" },
        deps,
      ),
    ).rejects.toMatchObject({ code: "MERCHANT_APPLICATION_EXISTS" });
  });

  it("blocks a pending merchant and allows access after approval", async () => {
    const { deps } = createFixture();
    const applied = await applyMerchant(
      "user-1",
      { name: "示例测试小摊", contactPhone: "13800138000" },
      deps,
    );

    await expect(requireMerchantContext("user-1", deps)).rejects.toMatchObject({
      code: "MERCHANT_PENDING",
    });

    await approveMerchant(applied.id, deps);
    const context = await requireMerchantContext("user-1", deps);

    expect(context.merchant.status).toBe("active");
    expect(context.staff.role).toBe("owner");
  });

  it("lets the owner update the profile and rejects non-owners", async () => {
    const { repository, deps } = createFixture();
    const applied = await applyMerchant(
      "user-1",
      { name: "示例测试小摊", contactPhone: "13800138000" },
      deps,
    );

    await approveMerchant(applied.id, deps);
    const context = await requireMerchantContext("user-1", deps);
    const updated = await updateMerchantProfile(
      context,
      { name: "新店名", acceptingOrders: true, prepMinutes: 20 },
      deps,
    );

    expect(updated.name).toBe("新店名");
    expect(updated.acceptingOrders).toBe(true);
    expect(updated.prepMinutes).toBe(20);

    repository.staff.set("operator-1", {
      id: "staff-operator",
      merchantId: applied.id,
      userId: "user-2",
      role: "operator",
      status: "active",
    });
    const operatorContext = await requireMerchantContext("user-2", deps);

    await expect(
      updateMerchantProfile(operatorContext, { name: "越权修改" }, deps),
    ).rejects.toBeInstanceOf(DomainError);
  });
});
