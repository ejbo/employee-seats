import type zh from "../zh/guide";
import type { Translation } from "@/i18n/core";

const guide: Translation<typeof zh> = {
  label: "Tour",
  stepOf: "Step {current} of {count}",
  skip: "Skip",
  prev: "Back",
  next: "Next",
  done: "Done",
  steps: {
    search: "Find anyone or any seat, instantly",
    "mode-edit": "Switch between assigning seats and editing",
    "mode-assign": "Switch to Assign, then drag people to seats",
    view: "Switch to 3D for a spatial view",
    import: "Import a roster or a floor plan",
    export: "Export the plan or the seat list",
    room: "Draw rooms; walls follow automatically",
    library: "Drag desks and furniture from the library",
    help: "Press ? for all shortcuts",
  },
};

export default guide;
