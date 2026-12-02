import type zh from "../zh/common";
import type { Translation } from "@/i18n/core";

const common: Translation<typeof zh> = {
  appName: "Seat Map",
  appDescription: "Office seat map: see and manage where everyone sits",
  cancel: "Cancel",
  save: "Save",
  create: "Create",
  edit: "Edit",
  delete: "Delete",
  confirm: "OK",
  close: "Close",
  retry: "Retry",
  back: "Back",
  saved: "Saved",
  saveFailed: "Couldn't save",
  createFailed: "Couldn't create",
  deleteFailed: "Couldn't delete",
  optional: "Optional",
  openInNewWindow: "Open in new window",
  officeCount: { one: "{count} office", other: "{count} offices" },
  floorCount: { one: "{count} floor", other: "{count} floors" },
};

export default common;
