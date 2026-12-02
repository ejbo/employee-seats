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
  roomType: {
    office: "Office area",
    meeting: "Meeting room",
    pantry: "Pantry",
    restroom: "Restroom",
    elevator: "Elevator lobby",
    stairs: "Stairs",
    storage: "Storage",
    reception: "Reception",
    corridor: "Corridor",
    other: "Other",
  },
  floorStyle: {
    plain: "Plain",
    tile: "Tile",
    wood: "Wood",
    carpet: "Carpet",
  },
  seatStyle: {
    "desk-basic": "Straight desk",
    "desk-l": "L-desk (right)",
    "desk-l-left": "L-desk (left)",
    bench: "Bench",
  },
  renderStyle: {
    standard: "Standard",
    drawing: "Drawing",
    render: "Rendered",
  },
  renderStyleHint: {
    standard: "Clean blueprint, easiest to read",
    drawing: "Your imported floor plan underneath (enhanced), seats on top",
    render: "Floor materials, furniture, animated stairs and elevators",
  },
};

export default labels;
