import { getValidSession } from "./utils/session";

App<IAppOption>({
  globalData: {
    session: null,
  },

  onLaunch() {
    this.globalData.session = getValidSession();
  },
});
