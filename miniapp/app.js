const config = require('./config.js');

App({
  globalData: {
    siteUrl: config.siteUrl,
    aboutSection: 'square',
    pendingCreatorTopic: '',
  },

  onLaunch() {
    if (wx.cloud) {
      const initOpts = { traceUser: true };
      if (config.cloudEnvId) initOpts.env = config.cloudEnvId;
      try {
        wx.cloud.init(initOpts);
      } catch (err) {
        console.warn('[NearbyForest] wx.cloud.init skipped', err);
      }
    }
  },
});
