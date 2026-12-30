// What other sites' assistants can use: the same two reads the public page offers, and nothing
// else. The results also travel as private context (sly_data), so the caller's page gets the
// exact figures and never has to trust a time that a model typed.
import { FIND_OTHER_WAYS, FIND_TIMES } from "../js/read-action.js";
export function registerActions(actions) {
  for (const [action, field] of [[FIND_TIMES, "offered_times"], [FIND_OTHER_WAYS, "offered_ways"]]) {
    actions.register({
      ...action,
      availability: "bridge",
      callerOrigins: ["*"],
      slyData: { reads: [], writes: [field] },
      execute: (args) => {
        const found = action.execute(args);
        return { ...found, sly_data: { [field]: found } };
      },
    });
  }
}
