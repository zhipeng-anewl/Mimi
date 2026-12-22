import { ensureSessionRole } from "../../api/auth";
import { courierApply, type CourierApplicationInput } from "../../api/delivery";
import { ApiError } from "../../utils/request";
import { clearSession } from "../../utils/session";

type FieldName = keyof CourierApplicationInput;

interface ApplyData {
  realName: string;
  phone: string;
  studentNo: string;
  school: string;
  college: string;
  major: string;
  submitting: boolean;
  error: string;
}

interface FieldInputEvent {
  currentTarget: {
    dataset: {
      field?: string;
    };
  };
  detail: {
    value: string;
  };
}

interface ApplyCustom {
  onFieldInput(event: FieldInputEvent): void;
  submit(): Promise<void>;
  goBack(): void;
  goLogin(): void;
}

const FIELD_LABELS: Record<FieldName, string> = {
  realName: "姓名",
  phone: "联系电话",
  studentNo: "学号",
  school: "学校",
  college: "学院",
  major: "专业",
};

const FIELD_NAMES: FieldName[] = [
  "realName",
  "phone",
  "studentNo",
  "school",
  "college",
  "major",
];

function readForm(data: ApplyData): CourierApplicationInput {
  return {
    realName: data.realName.trim(),
    phone: data.phone.trim(),
    studentNo: data.studentNo.trim(),
    school: data.school.trim(),
    college: data.college.trim(),
    major: data.major.trim(),
  };
}

function validate(form: CourierApplicationInput): string {
  for (const name of FIELD_NAMES) {
    if (form[name].length === 0) {
      return `请填写${FIELD_LABELS[name]}`;
    }
  }

  if (!/^[0-9+\-\s]{6,20}$/.test(form.phone)) {
    return "联系电话格式不正确";
  }

  return "";
}

Page<ApplyData, ApplyCustom>({
  data: {
    realName: "",
    phone: "",
    studentNo: "",
    school: "",
    college: "",
    major: "",
    submitting: false,
    error: "",
  },

  onLoad() {
    void ensureSessionRole("customer");
  },

  onFieldInput(event) {
    const field = event.currentTarget.dataset.field;

    if (field === undefined) {
      return;
    }

    if (!FIELD_NAMES.includes(field as FieldName)) {
      return;
    }

    this.setData({ [field]: event.detail.value } as unknown as ApplyData);
  },

  async submit() {
    if (this.data.submitting) {
      return;
    }

    const form = readForm(this.data);
    const message = validate(form);

    if (message.length > 0) {
      this.setData({ error: message });
      return;
    }

    const session = await ensureSessionRole("customer");

    if (session === null) {
      this.goLogin();
      return;
    }

    this.setData({ submitting: true, error: "" });

    try {
      await courierApply(session.token, form);
      wx.showToast({ title: "申请已提交", icon: "success" });
      setTimeout(() => {
        wx.navigateBack();
      }, 600);
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        clearSession();
        this.goLogin();
        return;
      }

      this.setData({
        error: error instanceof Error ? error.message : "提交失败",
      });
    } finally {
      this.setData({ submitting: false });
    }
  },

  goBack() {
    wx.navigateBack();
  },

  goLogin() {
    wx.navigateTo({
      url: `/pages/login/login?mode=silent&redirect=${encodeURIComponent(
        "/courier/apply/index",
      )}`,
    });
  },
});
