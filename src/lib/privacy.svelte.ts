import { Capacitor, registerPlugin } from "@capacitor/core";

type Status = { enabled: boolean };
const PrivacyLock = registerPlugin<{
  ready(): Promise<Status>;
  configure(options: Status): Promise<Status>;
}>("PrivacyLock");

export const privacy = $state({ enabled: false, pending: false, error: "" });

export async function waitForUnlock() {
  if (Capacitor.getPlatform() === "android") {
    privacy.enabled = (await PrivacyLock.ready()).enabled;
  }
}

export async function togglePrivacy() {
  if (privacy.pending || Capacitor.getPlatform() !== "android") return false;
  privacy.pending = true;
  privacy.error = "";
  try {
    privacy.enabled = (await PrivacyLock.configure({enabled: !privacy.enabled})).enabled;
    return true;
  } catch (e) {
    privacy.error = e instanceof Error ? e.message : "验证未完成，设置保持不变";
    return false;
  } finally {
    privacy.pending = false;
  }
}
