/** English. Typed against the Chinese dictionary: a missing or extra key fails typecheck. Server-only. */
import type { Messages } from "../zh";
import type { Translation } from "@/i18n/core";
import admin from "./admin";
import ai from "./ai";
import assistant from "./assistant";
import auth from "./auth";
import common from "./common";
import editor from "./editor";
import employees from "./employees";
import errors from "./errors";
import exportNs from "./export";
import floor from "./floor";
import guide from "./guide";
import importNs from "./import";
import labels from "./labels";
import map from "./map";
import map3d from "./map3d";
import objects from "./objects";
import offices from "./offices";
import overview from "./overview";
import shell from "./shell";

export const en: Translation<Messages> = {
  admin,
  ai,
  assistant,
  auth,
  common,
  editor,
  employees,
  errors,
  export: exportNs,
  floor,
  guide,
  import: importNs,
  labels,
  map,
  map3d,
  objects,
  offices,
  overview,
  shell,
};
