/**
 * Chinese — the source of truth. Every namespace here must exist in ../en with exactly the same keys
 * (typecheck fails otherwise). Server-only: client code gets the active locale through <I18nProvider>.
 */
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

export const zh = {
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
} as const;

export type Messages = typeof zh;
