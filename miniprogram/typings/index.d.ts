/// <reference types="miniprogram-api-typings" />

interface IAppOption {
  globalData: {
    session: import("../utils/session").StoredUserSession | null;
  };
}
