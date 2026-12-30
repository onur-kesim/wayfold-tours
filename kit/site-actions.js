// What this company's own assistant can do on this page: look up times and other ways.
import { FIND_OTHER_WAYS, FIND_TIMES } from "./js/read-action.js";
export function registerActions(actions) {
  actions.register(FIND_TIMES);
  actions.register(FIND_OTHER_WAYS);
}
