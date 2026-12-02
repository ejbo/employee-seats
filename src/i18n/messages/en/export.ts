import type zh from "../zh/export";
import type { Translation } from "@/i18n/core";

// Headers the importer reads back are among its English aliases: "Seat code", "Employee no", "Name", …
const messages: Translation<typeof zh> = {
  sheet: "Seats",
  file: "{name}-Seats",
  column: {
    region: "Region",
    city: "City",
    office: "Office",
    floor: "Floor",
    zone: "Zone",
    code: "Seat code",
    status: "Status",
    employeeNo: "Employee no",
    name: "Name",
    department: "Department",
    team: "Team",
    title: "Title",
    email: "Email",
    phone: "Phone",
    note: "Note",
    updatedAt: "Updated",
  },
};

export default messages;
