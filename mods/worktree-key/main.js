import { View, div } from "gpui-kit";
import { checking, closeOverlay, focused, openOverlay, props } from "herdr";

export default class WorktreeKey extends View {
  init(_props, cx) {
    if (checking()) return;
    cx.spawn(async () => {
      const space = focused()?.space;
      if (space) openOverlay({ mod: "worktree", kind: "dialog", width: 440, height: 260, props: { space, action: "new" } });
      closeOverlay(props().overlay);
    });
  }

  render() {
    return div();
  }
}
