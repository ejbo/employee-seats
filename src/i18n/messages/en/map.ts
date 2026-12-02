import type zh from "../zh/map";
import type { Translation } from "@/i18n/core";

const map: Translation<typeof zh> = {
  placement: {
    doorOffWall: "Put the door on a room edge or a wall",
    doorTaken: "There's a door here already. Move it to a free stretch of wall.",
    outOfBounds: "Outside the floor",
    roomOverlap: "Rooms overlap. Shrink or move the boundary.",
    roomWallCrossesItem: "A wall would cut through an object. Adjust the boundary.",
    itemOverlap: "Overlaps another object",
    itemCrossesWall: "Objects can't straddle a wall",
  },
  copyName: "{name} copy",
  zoneName: "Zone",
};

export default map;
