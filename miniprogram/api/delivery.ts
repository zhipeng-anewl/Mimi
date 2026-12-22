import { request } from "../utils/request";

export interface CourierProfile {
  id: string;
  userId: string;
  zoneId: string;
  status: string;
  availabilityStatus: string;
  activeTaskLimit: number | null;
  realName: string | null;
  phone: string | null;
  studentNo: string | null;
  school: string | null;
  college: string | null;
  major: string | null;
}

export interface CourierApplicationInput {
  realName: string;
  phone: string;
  studentNo: string;
  school: string;
  college: string;
  major: string;
}

export interface TaskPoolItem {
  id: string;
  orderNo: string;
  buildingName: string;
  floor: number;
  deliveryMethod: string;
  deliveryFeeCents: number;
  courierFeeCents: number | null;
  availableExpiresAt: string | null;
  merchantName: string;
}

export interface TaskDetail extends TaskPoolItem {
  status: string;
  attemptNo: number;
  provider: string;
  assigneeType: string;
  room: string | null;
  contactName: string | null;
  contactPhoneMasked: string | null;
  remark: string | null;
  acceptedAt: string | null;
  pickedUpAt: string | null;
  deliveredAt: string | null;
}

export async function courierApply(
  token: string,
  input: CourierApplicationInput,
): Promise<CourierProfile> {
  const result = await request<{ courier: CourierProfile }>({
    path: "/api/v1/courier/apply",
    method: "POST",
    token,
    data: input,
  });
  return result.courier;
}

export async function fetchCourierProfile(
  token: string,
): Promise<CourierProfile> {
  const result = await request<{ courier: CourierProfile }>({
    path: "/api/v1/courier/profile",
    token,
  });
  return result.courier;
}

export async function setCourierAvailability(
  token: string,
  online: boolean,
): Promise<CourierProfile> {
  const result = await request<{ courier: CourierProfile }>({
    path: "/api/v1/courier/profile",
    method: "PUT",
    data: { online },
    token,
  });
  return result.courier;
}

export async function fetchTaskPool(token: string): Promise<TaskPoolItem[]> {
  const result = await request<{ tasks: TaskPoolItem[] }>({
    path: "/api/v1/delivery/tasks/available",
    token,
  });
  return result.tasks;
}

export async function fetchCurrentTask(
  token: string,
): Promise<TaskDetail | null> {
  const result = await request<{ task: TaskDetail | null }>({
    path: "/api/v1/delivery/tasks/current",
    token,
  });
  return result.task;
}

export async function fetchTask(
  token: string,
  taskId: string,
): Promise<TaskDetail> {
  const result = await request<{ task: TaskDetail }>({
    path: `/api/v1/delivery/tasks/${taskId}`,
    token,
  });
  return result.task;
}

export async function acceptTask(
  token: string,
  taskId: string,
): Promise<TaskDetail> {
  const result = await request<{ task: TaskDetail }>({
    path: `/api/v1/delivery/tasks/${taskId}/accept`,
    method: "POST",
    token,
  });
  return result.task;
}

export async function pickupTask(
  token: string,
  taskId: string,
): Promise<TaskDetail> {
  const result = await request<{ task: TaskDetail }>({
    path: `/api/v1/delivery/tasks/${taskId}/pickup`,
    method: "POST",
    token,
  });
  return result.task;
}

export async function startTask(
  token: string,
  taskId: string,
): Promise<TaskDetail> {
  const result = await request<{ task: TaskDetail }>({
    path: `/api/v1/delivery/tasks/${taskId}/start`,
    method: "POST",
    token,
  });
  return result.task;
}

export async function completeTask(
  token: string,
  taskId: string,
): Promise<TaskDetail> {
  const result = await request<{ task: TaskDetail }>({
    path: `/api/v1/delivery/tasks/${taskId}/complete`,
    method: "POST",
    token,
  });
  return result.task;
}

export async function reportTaskIssue(
  token: string,
  taskId: string,
  type: string,
  description: string,
): Promise<TaskDetail> {
  const result = await request<{ task: TaskDetail }>({
    path: `/api/v1/delivery/tasks/${taskId}/issue`,
    method: "POST",
    data: { type, description },
    token,
  });
  return result.task;
}

export async function fetchDeliveryHistory(
  token: string,
): Promise<TaskDetail[]> {
  const result = await request<{ tasks: TaskDetail[] }>({
    path: "/api/v1/delivery/history",
    token,
  });
  return result.tasks;
}
