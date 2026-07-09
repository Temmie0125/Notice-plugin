import plugin from '../../../../lib/plugins/plugin.js'
import data from '../storage/redisStore.js'
import { info, error } from '../utils/logger.js'
import common from '../../../../lib/common/common.js'
import { getConfig } from '../../config/config.js'

export class NoticeManagement extends plugin {
  constructor () {
    super({
      name: '公告管理',
      dsc: '公告的发布、编辑、撤回、查看等',
      event: 'message',
      priority: 100,
      rule: [
        {
          reg: '^#发布公告[\s\S]*',
          fnc: 'publishNotice',
          permission: 'master'
        },
        {
          reg: '^#编辑公告[\s\S]*',
          fnc: 'editNotice',
          permission: 'master'
        },
        {
          reg: '^#撤回公告$',
          fnc: 'recallNotice',
          permission: 'master'
        },
        {
          reg: '^#公告$',
          fnc: 'getNotice'
        },
        {
          reg: '^#历史公告$',
          fnc: 'getLastHistory'
        },
        {
          reg: '^#全部历史公告$',
          fnc: 'getAllHistory'
        },
        {
          reg: '^#公告帮助$',
          fnc: 'noticeHelp'
        }
      ]
    })
  }

  /**
   * 从消息段中提取图片URL（至多 limit 张）
   * @param {object} e - 消息事件对象
   * @param {number} limit - 最多提取数量
   * @returns {string[]} 图片URL数组
   */
  _getImagesFromMsg(e, limit = 1) {
    if (!e.message || !Array.isArray(e.message)) return []
    return e.message
      .filter(m => m.type === 'image')
      .map(m => m.url)
      .slice(0, limit)
  }

  /**
   * 从消息段中提取纯文本内容
   * @param {object} e - 消息事件对象
   * @returns {string} 拼接后的文本
   */
  _getTextFromMsg(e) {
    if (!e.message || !Array.isArray(e.message)) return e.raw_message || e.msg || ''
    return e.message
      .filter(m => m.type === 'text')
      .map(m => m.text)
      .join('')
  }

  async publishNotice (e) {
    const rawText = this._getTextFromMsg(e)
    await info('收到原始公告内容', { rawText, hasSegments: Array.isArray(e.message) })
    const content = rawText.replace(/^[#\/]发布公告\s*/, '').trim()

    // Extract image from message segments (at most 1)
    const imgs = this._getImagesFromMsg(e, 1)
    const image = imgs.length > 0 ? imgs[0] : null

    if (!content) {
      await e.reply('❌ 公告内容不能为空。', true)
      return
    }

    // Validate content length for group announcement mode
    try {
      const config = await getConfig()
      if (config.groupAnnouncement?.enabled) {
        const limit = config.groupAnnouncement.contentLimit || 600
        if (content.length > limit) {
          await e.reply(`❌ 公告内容过长（${content.length}字符）。群公告模式下内容不能超过${limit}字符，请精简后重新发布。`, true)
          return
        }
      }
    } catch (err) {
      await error('读取配置失败，跳过内容长度校验', { error: err.message })
    }

    try {
      const notice = await data.createNotice({ content, creator: e.user_id, image })
      const imageInfo = image ? '（含图片）' : ''
      await e.reply(`✅ 公告发布成功！${imageInfo}\n📋 ID: ${notice.id}`, true)
      await this.getNotice(e)
    } catch (err) {
      await error('发布公告失败', { error: err.message, stack: err.stack })
      await e.reply('❌ 公告发布失败，请查看日志。', true)
    }
  }

  async editNotice (e) {
    const currentNotice = await data.getCurrentNotice()
    if (!currentNotice) {
      await e.reply('❌ 当前没有可编辑的公告。', true)
      return
    }

    const rawText = this._getTextFromMsg(e)
    const content = rawText.replace(/^[#\/]编辑公告\s*/, '').trim()

    // Extract image from message segments (at most 1)
    // If user attaches an image → update; if not → undefined (keep existing)
    const imgs = this._getImagesFromMsg(e, 1)
    const image = imgs.length > 0 ? imgs[0] : undefined

    if (!content) {
      await e.reply('❌ 公告内容不能为空。', true)
      return
    }

    // Validate content length for group announcement mode
    try {
      const config = await getConfig()
      if (config.groupAnnouncement?.enabled) {
        const limit = config.groupAnnouncement.contentLimit || 600
        if (content.length > limit) {
          await e.reply(`❌ 公告内容过长（${content.length}字符）。群公告模式下内容不能超过${limit}字符，请精简后重新编辑。`, true)
          return
        }
      }
    } catch (err) {
      await error('读取配置失败，跳过内容长度校验', { error: err.message })
    }

    try {
      // image: undefined = keep existing, string = set new
      if (await data.editNotice({ content, image })) {
        const imageInfo = image !== undefined ? (image ? '（已更新图片）' : '（已清除图片）') : ''
        await e.reply(`✅ 公告编辑成功！${imageInfo}`, true)
        await this.getNotice(e)
      } else {
        await e.reply('❌ 公告编辑失败，请查看日志。', true)
      }
    } catch (err) {
      await error('编辑公告失败', { error: err.message, stack: err.stack })
      await e.reply('❌ 公告编辑失败，请查看日志。', true)
    }
  }

  async recallNotice (e) {
    try {
      const result = await data.recallNotice()
      if (result) {
        await e.reply('✅ 当前公告已撤回。', true)
      } else {
        await e.reply('❌ 没有需要撤回的公告。', true)
      }
    } catch (err) {
      await error('撤回公告失败', { error: err.message, stack: err.stack })
      await e.reply('❌ 撤回公告失败，请查看日志。', true)
    }
  }

  _formatNoticeMsg(item, type = '当前') {
    let title = '📢 【当前公告】'
    if (type === '上一条历史') title = '📜 【上一条历史公告】'
    if (type === '历史') title = `📋 ID: ${item.id}`

    const statusEmoji = item.status === '当前' ? '✅' : item.status === '已撤回' ? '❌' : '📦'
    const pushEmoji = item.push === '已推送' ? '✅' : '⏳'
    const imageInfo = item.image ? '\n🖼️ 包含图片附件' : ''

    const msg = [
      `${title}\n📋 ID: ${item.id}\n${item.status ? `${statusEmoji} 状态: ${item.status}` : ''}\n${item.push ? `${pushEmoji} 推送: ${item.push}` : ''}\n👤 发布者: ${item.creator || '未知'}\n🕐 时间: ${item.timestamp}${imageInfo}\n━━━━━━━\n`,
      item.content
    ]

    // Include image preview when present (segment is a Yunzai global)
    if (item.image) {
      msg.push(segment.image(item.image))
    }

    return msg
  }

  async getNotice (e) {
    try {
      const notice = await data.getCurrentNotice()
      if (!notice) {
        await e.reply('❌ 当前没有公告。', true)
        return
      }
      await e.reply(this._formatNoticeMsg(notice, '当前'))
    } catch (err) {
      await error('获取公告失败', { error: err.message, stack: err.stack })
      await e.reply('❌ 获取公告失败，请查看日志。', true)
    }
  }

  async getLastHistory (e) {
    try {
      const history = await data.getHistory(1, 1)
      if (history.length === 0) {
        await e.reply('❌ 没有更多历史公告了。', true)
        return
      }
      const item = history[0]
      await e.reply(this._formatNoticeMsg(item, '上一条历史'))
    } catch (err) {
      await error('获取历史公告失败', { error: err.message, stack: err.stack })
      await e.reply('❌ 获取历史公告失败，请查看日志。', true)
    }
  }

  async getAllHistory (e) {
    let page = 1
    let hasMore = true
    let totalCount = 0
    while (hasMore) {
      const history = await data.getHistory(page, 10)
      if (history.length === 0) {
        hasMore = false
        if (totalCount === 0) {
          await e.reply('没有历史公告。', true)
        }
        continue
      }
      totalCount += history.length
      const forwardMsg = []
      for (const item of history) {
        forwardMsg.push({
          user_id: e.bot.uin,
          nickname: '历史公告',
          message: this._formatNoticeMsg(item, '历史')
        })
      }
      await e.reply(await Bot.makeForwardMsg(forwardMsg))
      page++
    }
  }

  async noticeHelp (e) {
    const isMaster = e.isMaster || false
    
    if (isMaster) {
      let replymsg = []
      replymsg.push(`🔧 基础命令
      • #公告 - 查看当前公告
      • #历史公告 - 查看上一条历史公告  
      • #全部历史公告 - 查看全部历史公告`)
      replymsg.push(`📝 公告管理
      • #发布公告 <内容> [图片] - 发布新公告（可直接附带图片，图文混发）
      • #编辑公告 <新内容> [图片] - 编辑当前公告（可直接附带图片）
      • #撤回公告 - 撤回当前公告
      • #推送公告 - 手动推送当前公告`)
      replymsg.push(`📋 名单管理
      • #公告全局白名单添加/删除/查看 [群号|ALL] - 管理全局白名单
      • #公告全局黑名单添加/删除/查看 [群号|ALL] - 管理全局黑名单`)
      replymsg.push(`👥 账号管理
      • #公告账号列表 - 查看所有登录账号
      • #公告账号状态 - 查看账号推送状态
      • #公告账号启用/禁用 - 启用/禁用所有账号推送
      • #公告账号配置 - 查看所有账号配置详情
      • #公告账号统计 - 查看推送统计信息`)
      replymsg.push(`⚙️ 账号配置
      • #公告账号配置 <账号> 启用/禁用 <值> - 设置账号推送状态
      • #公告账号配置 <账号> 间隔 <毫秒> - 设置推送间隔(10000-20000ms，实际延迟为10-20秒随机)
      • #公告账号配置 <账号> 重试 <次数> - 设置重试次数(0-10)
      • #公告账号白名单 [账号] 添加/删除/查看 [群号] - 管理账号白名单（不填账号为当前账号）
      • #公告账号黑名单 [账号] 添加/删除/查看 [群号] - 管理账号黑名单（不填账号为当前账号）`)
      replymsg.push(`💡 使用提示
      • 全局名单影响所有账号的推送
      • 账号名单仅影响指定账号的推送
      • 白名单优先级高于黑名单
      • 不填群号时默认为当前群
      • 不填账号时默认为当前接收到命令的账号
      • 启用群公告模式后，Bot有管理员/群主权限时将优先使用群公告API（支持图片）
      • 群公告模式内容限制600字符（可在锅巴面板配置），超出将拒绝发布`)
      replymsg.push(`🔗 更多信息请查看 README.md`)
      return e.reply(await common.makeForwardMsg(e, replymsg, `📢 Notice-plugin 公告插件帮助`))
    } else {
      const userHelpText = `📢 Notice-plugin 公告插件帮助

🔧 命令
• #公告 - 查看当前公告
• #历史公告 - 查看上一条历史公告  
• #全部历史公告 - 查看全部历史公告`
      
      await e.reply(userHelpText, true)
      return true
    }
  }
} 