import type zh from "../zh/labels";
import type { Translation } from "@/i18n/core";

const labels: Translation<typeof zh> = {
  role: {
    USER: "User",
    ADMIN: "Admin",
    SUPER_ADMIN: "Super admin",
  },
  officeRole: {
    EDITOR: "Seat editor",
    MANAGER: "Office manager",
  },
  seatStatus: {
    ACTIVE: "Active",
    RESERVED: "Reserved",
    DISABLED: "Disabled",
  },
  seatState: {
    free: "Free",
    occupied: "Occupied",
    reserved: "Reserved",
    disabled: "Disabled",
  },
};

export default labels;
