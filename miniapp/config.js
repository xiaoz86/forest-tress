/**
 * 附近森林小程序运行配置。
 *
 * 阶段 1（当前阶段 · 主站域名尚未完成 ICP 备案）：
 *   保持 mode = 'cloud'，所有接口通过微信云开发云函数 forestProxy 代理至 Vercel 线上，
 *   无需购买国内服务器，也无需域名 ICP 备案即可正式发布并被微信搜一搜收录。
 *
 * 阶段 2（未来完成域名 ICP 备案与主体升级后）：
 *   1) 在 mp.weixin.qq.com 配置 request 合法域名 https://nearby-forest.club；
 *   2) 将 mode 改为 'direct'；
 *   3) 如已升级为个体工商户/企业主体并配好业务域名，可将 enableWebView 改为 true。
 */
module.exports = {
  // 'cloud'：通过微信云函数转发（免域名备案，线上正式版默认推荐）
  // 'direct'：小程序前端 wx.request 直连（仅用于本地调试，或域名完成 ICP 备案后）
  mode: 'cloud',

  // 在微信开发者工具点击「云开发」开通环境后，把环境 ID 填到这里（留空则使用默认首个环境）
  cloudEnvId: 'neutral-stingray-d2elbq67797561d',
  cloudFunctionName: 'forestProxy',

  // 微信云开发上海存储桶公开只读 CDN 基址（免备案、原生通过微信合法域名校验）
  cloudAudioBaseUrl: 'https://neutral-stingray-d2elbq67797561d.storage.tcloudbase.com/meditations',
  cloudAudioTrackIds: [
    'track-mqiz53v75l3d',
    'sleep-d01',
    'sleep-d02',
    'sleep-d03',
  ],

  // 主站线上域名（用于复制引导链接与直连模式）
  apiBaseUrl: 'https://nearby-forest.club',
  localApiBaseUrl: 'http://127.0.0.1:3000',
  siteUrl: 'https://nearby-forest.club',

  // 个人主体小程序平台限制不可开放 web-view；升级主体并配好业务域名后改为 true 即可启用
  enableWebView: false,
};
