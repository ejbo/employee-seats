import type zh from "../zh/employees";
import type { Translation } from "@/i18n/core";

const employees: Translation<typeof zh> = {
  title: "People",
  description: "The roster and who sits where. Search by name or employee ID.",
  field: {
    employeeNo: "Employee ID",
    name: "Name",
    department: "Department",
    team: "Team",
    title: "Title",
    email: "Email",
    phone: "Phone",
    note: "Note",
  },
  form: {
    create: "New employee",
    edit: "Edit employee",
    description: "The employee ID is unique per person; new departments are created as needed.",
    employeeNoPlaceholder: "e.g. 00123456",
    departmentPlaceholder: "Pick one or type a new one",
    created: "Employee created",
  },
  table: {
    search: "Search name, ID or email",
    allDepartments: "All departments",
    active: "Active",
    left: "Left",
    all: "All",
    unseatedOnly: "Unseated only",
    teamTitle: "Team / title",
    seat: "Seat",
    status: "Status",
    actions: "Actions",
    unseated: "Unseated",
    empty: "No matching employees",
    total: { one: "{count} person", other: "{count} people" },
    prevPage: "Previous page",
    nextPage: "Next page",
  },
  deactivate: "Mark as left",
  deactivateTitle: "Mark as left and free their seat",
  reactivate: "Reinstate",
  deactivated: "{name} marked as left; seat freed",
  reactivated: "{name} reinstated",
  confirmTitle: "Mark {name} as left?",
  confirmWithSeat: "This also frees seat {seat}. You can reinstate them anytime.",
  confirmNoSeat: "You can reinstate them anytime.",
  confirmLabel: "Mark as left",
};

export default employees;
