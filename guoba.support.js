import path from 'path'
import { getConfig, setConfig } from './config/config.js'

// 支持锅巴
export function supportGuoba() {
  return {
    pluginInfo: {
      name: 'Notice-plugin',
      title: '公告插件',
      description: '提供公告发布、推送、黑白名单、定时任务等功能',
      author: '@QingYingX',
      authorLink: 'https://gitee.com/QingYingX',
      link: 'https://gitee.com/qingyingxbot/Notice-plugin',
      isV3: true,
      isV2: false,
      showInMenu: 'auto',
      icon: 'icon-park:announcement',
      iconColor: '#d19f56',
      iconPath: path.join(process.cwd(), 'plugins/Notice-plugin/resources/icon.png')
    },
    configInfo: {
      schemas: [
        {
          label: '基础配置',
          component: 'SOFT_GROUP_BEGIN'
        },
        {
          field: 'enableSchedule',
          label: '启用定时推送',
          bottomHelpMessage: '是否开启定时推送任务，每天在指定时间点自动推送未推送的公告',
          component: 'Switch'
        },
        {
          field: 'scheduleTime',
          label: '定时推送时间点',
          bottomHelpMessage: '定时推送任务的时间点，格式如：8:00（24小时制，若时间到了且存在未推送的公告则自动推送）',
          component: 'Input',
          required: true,
          componentProps: {
            placeholder: '请输入时间点，例：8:00'
          }
        },
        {
          field: 'logger',
          label: '日志级别',
          bottomHelpMessage: '日志输出级别，从详细到简洁：debug > info > warn > error',
          component: 'Select',
          required: true,
          componentProps: {
            options: [
              { label: '调试级别 (debug)', value: 'debug' },
              { label: '信息级别 (info)', value: 'info' },
              { label: '警告级别 (warn)', value: 'warn' },
              { label: '错误级别 (error)', value: 'error' }
            ],
            placeholder: '请选择日志级别'
          }
        },
        {
          label: '多账号配置',
          component: 'SOFT_GROUP_BEGIN'
        },
        {
          field: 'multiAccount.enabled',
          label: '启用多账号支持',
          bottomHelpMessage: '是否启用多账号场景支持，自动检测并支持多账号',
          component: 'Switch'
        },
        {
          field: 'multiAccount.defaultPushInterval',
          label: '默认推送间隔',
          bottomHelpMessage: '默认推送间隔时间，单位：毫秒',
          component: 'InputNumber',
          required: true,
          componentProps: {
            min: 500,
            max: 10000,
            step: 100,
            placeholder: '请输入推送间隔（毫秒）'
          }
        },
        {
          field: 'multiAccount.defaultRetryCount',
          label: '默认重试次数',
          bottomHelpMessage: '推送失败时的默认重试次数',
          component: 'InputNumber',
          required: true,
          componentProps: {
            min: 0,
            max: 10,
            step: 1,
            placeholder: '请输入重试次数'
          }
        },
        {
          field: 'multiAccount.autoEnableNewAccounts',
          label: '自动启用新账号',
          bottomHelpMessage: '是否自动启用新检测到的账号',
          component: 'Switch'
        },
        {
          label: '推送设置',
          component: 'SOFT_GROUP_BEGIN'
        },
        {
          field: 'pushSettings.maxConcurrentAccounts',
          label: '最大并发账号数',
          bottomHelpMessage: '同时推送的最大账号数量，避免系统负载过高',
          component: 'InputNumber',
          required: true,
          componentProps: {
            min: 1,
            max: 20,
            step: 1,
            placeholder: '请输入最大并发数'
          }
        },
        {
          field: 'pushSettings.progressReportInterval',
          label: '进度报告间隔',
          bottomHelpMessage: '推送进度报告的间隔，单位：推送次数',
          component: 'InputNumber',
          required: true,
          componentProps: {
            min: 1,
            max: 100,
            step: 1,
            placeholder: '请输入进度报告间隔'
          }
        },
        {
          field: 'pushSettings.enableDetailedLogs',
          label: '启用详细日志',
          bottomHelpMessage: '是否启用详细的推送日志，用于调试和问题排查',
          component: 'Switch'
        },
        {
          label: '群公告配置',
          component: 'SOFT_GROUP_BEGIN'
        },
        {
          field: 'groupAnnouncement.enabled',
          label: '启用群公告模式',
          bottomHelpMessage: '启用后，在Bot具有管理员或群主权限的群中将优先使用群公告API推送（支持图片）。无权限时可降级为普通消息。',
          component: 'Switch'
        },
        {
          field: 'groupAnnouncement.fallbackToNormal',
          label: '无权限时降级为普通消息',
          bottomHelpMessage: '当Bot在群中没有管理员/群主权限时，是否自动降级为普通文本消息推送。关闭则跳过该群。',
          component: 'Switch'
        },
        {
          field: 'groupAnnouncement.contentLimit',
          label: '内容长度限制',
          bottomHelpMessage: '群公告API最大支持字符数（OneBot v11标准：600，超出将拒绝发布）',
          component: 'InputNumber',
          required: true,
          componentProps: {
            min: 100,
            max: 5000,
            step: 50,
            placeholder: '600'
          }
        },
        {
          field: 'groupAnnouncement.confirmRequired',
          label: '群公告需确认',
          bottomHelpMessage: '群成员阅读公告时需要点击确认收到（仅影响群公告模式）',
          component: 'Switch'
        },
        {
          field: 'groupAnnouncement.pinned',
          label: '置顶群公告',
          bottomHelpMessage: '发布后自动置顶该公告（仅影响群公告模式）',
          component: 'Switch'
        },
        {
          field: 'groupAnnouncement.isShowEditCard',
          label: '引导修改群昵称',
          bottomHelpMessage: '发送公告时引导成员修改群昵称（仅影响群公告模式）',
          component: 'Switch'
        },
        {
          field: 'groupAnnouncement.sendNewMember',
          label: '对新成员发送',
          bottomHelpMessage: '新成员入群时自动发送该公告（仅影响群公告模式）',
          component: 'Switch'
        },
        {
          field: 'groupAnnouncement.tipWindow',
          label: '弹窗提示',
          bottomHelpMessage: '以弹窗形式提示群成员查看公告（仅影响群公告模式）',
          component: 'Switch'
        }
      ],
      async getConfigData() {
        try {
          return await getConfig()
        } catch (error) {
          console.error('Notice-plugin 读取配置失败:', error)
          return {
            enableSchedule: true,
            scheduleTime: "8:00",
            logger: "info",
            multiAccount: {
              enabled: true,
              defaultPushInterval: 2000,
              defaultRetryCount: 3,
              autoEnableNewAccounts: true
            },
            pushSettings: {
              maxConcurrentAccounts: 5,
              progressReportInterval: 10,
              enableDetailedLogs: true
            },
            groupAnnouncement: {
              enabled: false,
              fallbackToNormal: true,
              contentLimit: 600,
              confirmRequired: true,
              isShowEditCard: false,
              pinned: false,
              sendNewMember: false,
              tipWindow: false
            }
          }
        }
      },
      async setConfigData(data, { Result }) {
        try {
          await setConfig(data)
          return Result.ok({}, '保存成功~')
        } catch (error) {
          console.error('Notice-plugin 保存配置失败:', error)
          return Result.error('保存失败: ' + error.message)
        }
      }
    }
  }
} 