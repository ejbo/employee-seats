import type zh from "../zh/objects";
import type { Translation } from "@/i18n/core";

const objects: Translation<typeof zh> = {
  admin: {
    title: "Custom objects",
    description: "Disabled objects leave the library; placed copies stay.",
  },
};

export default objects;
