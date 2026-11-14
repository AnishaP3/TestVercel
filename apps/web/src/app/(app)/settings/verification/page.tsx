import { redirect } from "next/navigation";

/** Notifications link here; the verification tools live on the Settings page. */
export default function SettingsVerificationRedirect() {
  redirect("/settings?tab=verification");
}
