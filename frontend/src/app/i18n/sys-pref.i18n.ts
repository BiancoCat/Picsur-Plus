import { SysPreference } from 'picsur-shared/dist/dto/sys-preferences.enum';
export const SysPreferenceUI: Record<
  SysPreference,
  { name: string; helpText: string; category: string }
> = {
  [SysPreference.HostOverride]: {
    name: '外链域名',
    helpText: '需要通过 CDN 或其他域名分享时填写，留空则跟随当前站点。',
    category: '访问地址',
  },
  [SysPreference.RemoveDerivativesAfter]: {
    name: '转换缓存保留时间',
    helpText: '仅清理转换后的缓存，缩短时间可节省空间。设为 0 可关闭清理。',
    category: '图片处理',
  },
  [SysPreference.AllowEditing]: {
    name: '允许图片编辑',
    helpText: '允许缩放、翻转等转换操作。',
    category: '图片处理',
  },
  [SysPreference.ConversionTimeLimit]: {
    name: '转换超时时间',
    helpText: '超时后中止本次处理。',
    category: '图片处理',
  },
  [SysPreference.ConversionMemoryLimit]: {
    name: '转换内存上限（MB）',
    helpText: '限制每个转换进程使用的内存。',
    category: '图片处理',
  },
  [SysPreference.JwtSecret]: {
    name: 'JWT 签名密钥',
    helpText: '更改后，已有会话可能需要重新登录。',
    category: '身份验证',
  },
  [SysPreference.JwtExpiresIn]: {
    name: '登录有效期',
    helpText: '设置登录令牌的有效时长。',
    category: '身份验证',
  },
  [SysPreference.BCryptStrength]: {
    name: 'BCrypt 强度',
    helpText: '数值越高，密码验证需要的计算量越大。',
    category: '身份验证',
  },
  [SysPreference.EnableTracking]: {
    name: 'Ackee 访问统计',
    helpText: '启用前请先配置统计地址和网站 ID。',
    category: '使用统计',
  },
  [SysPreference.TrackingUrl]: {
    name: 'Ackee 服务地址',
    helpText: '填写统计服务器的完整地址。',
    category: '使用统计',
  },
  [SysPreference.TrackingId]: {
    name: 'Ackee 网站 ID',
    helpText: '填写要统计的网站标识。',
    category: '使用统计',
  },
  [SysPreference.EnableTelemetry]: {
    name: '运行统计上报',
    helpText: '向原 Picsur 项目发送主机信息和使用统计。仅在同时设置 PICSUR_TELEMETRY=true 时生效。',
    category: '使用统计',
  },
};
