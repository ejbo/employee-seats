import type zh from "../zh/shell";
import type { Translation } from "@/i18n/core";

const shell: Translation<typeof zh> = {
  nav: {
    overview: "Overview",
    employees: "People",
    admin: "Admin",
    offices: "Offices",
    noOffices: "No offices yet.",
    expandFloors: "Show floors",
    collapseFloors: "Hide floors",
    menu: "Menu",
    navigation: "Navigation",
  },
  search: {
    placeholder: "Search people, IDs, seats…",
    searching: "Searching…",
    noResults: "No matches",
    seat: "Seat {code}",
    unseated: "No seat",
    free: "Free",
  },
  theme: {
    toggle: "Toggle theme",
  },
  language: {
    toggle: "Change language",
  },
  demo: {
    badge: "Demo",
    hint: "Changes reset daily",
  },
  user: {
    guest: "Guest",
    guide: "Tour",
    changePassword: "Change password",
    signOut: "Sign out",
  },
  password: {
    title: "Change password",
    current: "Current password",
    next: "New password",
    hint: "At least 8 characters",
    changed: "Password changed",
    failed: "Couldn't change password",
  },
  activity: "Viewing {place}",
};

export default shell;
