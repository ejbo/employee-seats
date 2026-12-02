import type zh from "../zh/employees";
import type { Translation } from "@/i18n/core";

const employees: Translation<typeof zh> = {
  title: "People",
  description: "The roster and who sits where. Search by name or employee ID.",
};

export default employees;
