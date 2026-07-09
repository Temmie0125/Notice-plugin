import data from '../storage/redisStore.js'
import { getAllBots, getAllPushableGroups, getAccountConfig, getPushStats } from './accountService.js'
import { info, warn, error } from '../utils/logger.js'
import { getConfig } from '../../config/config.js'
import { checkGroupPermission, sendGroupAnnouncement, validateContentLength } from './announcementService.js'

// 生成随机延迟（10-20秒）
function randomDelay() {
  const min = 10 // 最小延迟 10 秒
  const max = 20 // 最大延迟 20 秒
  const delaySeconds = Math.random() * (max - min) + min
  return Math.floor(delaySeconds * 1000) // 转换为毫秒
}

// 核心发送普通消息函数，处理返回值和异常
async function rawSendMsg(bot, groupId, uin, msg) {
  if (!bot) return { success: false, error: '未找到账号的 Bot 实例' }
  const group = bot.pickGroup(groupId)
  if (!group) return { success: false, error: '账号无法找到群，可能已退群' }

  try {
    const result = await group.sendMsg(msg)
    if (!result) return { success: false, error: '发送消息返回值为空' }
    if (result.error || (Array.isArray(result.error) && result.error.length > 0)) {
      const errorMsg = Array.isArray(result.error) ? result.error[0] : result.error
      return { success: false, error: errorMsg?.message || errorMsg?.code || errorMsg || '未知错误', code: errorMsg?.code }
    }
    if (result.code && result.code !== 0) {
      return { success: false, error: result.message || `错误代码: ${result.code}`, code: result.code }
    }
    return { success: true }
  } catch (err) {
    return { success: false, error: err.message || err.toString(), code: err.code || err.retcode }
  }
}

// 创建安全的发送函数，使用预加载的 bots 映射（普通消息模式）
function createSafeSend(botsMap) {
  return async function safeSend(groupId, uin, msg) {
    const bot = botsMap.get(String(uin))
    const result = await rawSendMsg(bot, groupId, uin, msg)
    if (!result.success) {
      await error('账号向群发送消息失败', { uin, groupId, error: result.error, errorCode: result.code })
      return false
    }
    return true
  }
}

// 创建智能发送函数，支持群公告优先 + 降级（群公告模式）
function createSmartSend(botsMap, groupAnnConfig) {
  const fallbackToNormal = groupAnnConfig.fallbackToNormal !== false
  const contentLimit = groupAnnConfig.contentLimit || 600

  return async function smartSend(groupId, uin, msg, content, image) {
    const bot = botsMap.get(String(uin))
    if (!bot) {
      await warn('未找到账号的 Bot 实例', { uin })
      return false
    }

    const hasPermission = checkGroupPermission(bot, groupId)

    if (hasPermission) {
      // Validate content length for group announcement API
      const validation = validateContentLength(content, contentLimit)
      if (!validation.valid) {
        await error('公告内容超过群公告API长度限制，跳过', {
          groupId, uin,
          length: validation.length,
          limit: validation.limit
        })
        if (!fallbackToNormal) return false
        // Fall through to normal message
      } else {
        // Try group announcement API
        const annSuccess = await sendGroupAnnouncement(
          bot, groupId, content, image, groupAnnConfig
        )
        if (annSuccess) return true

        // Group announcement failed, fallback or skip
        await warn('群公告发送失败', { groupId, uin })
        if (!fallbackToNormal) return false
        // Fall through to normal message
      }
    } else {
      // No permission
      if (!fallbackToNormal) {
        await warn('Bot在群中没有管理员权限且降级已关闭，跳过该群', { groupId, uin })
        return false
      }
      await info('Bot在群中没有管理员权限，降级为普通消息', { groupId, uin })
    }

    // Fallback: send as normal text message
    const result = await rawSendMsg(bot, groupId, uin, msg)
    if (!result.success) {
      await error('账号向群发送消息失败（降级模式）', { uin, groupId, error: result.error, errorCode: result.code })
      return false
    }
    return true
  }
}

export async function pushAnnouncement (e, isCronJob = false) {
  const notice = await data.getCurrentNotice()
  if (!notice) {
    if (!isCronJob) {
      e.reply('当前没有设置任何公告，无法推送。', true)
    } else {
      await info('定时任务：无当前公告，跳过推送')
    }
    return
  }

  // Load config for group announcement settings
  let groupAnnConfig = { enabled: false }
  try {
    const config = await getConfig()
    groupAnnConfig = config.groupAnnouncement || { enabled: false }
  } catch (err) {
    await warn('读取群公告配置失败，使用普通消息模式', { error: err.message })
  }

  // 预加载所有 bots，创建映射以提高查找效率
  const bots = await getAllBots()
  const botsMap = new Map(bots.map(bot => [String(bot.uin), bot]))

  // Choose send strategy based on config
  const useGroupNotice = groupAnnConfig.enabled === true
  const safeSend = useGroupNotice
    ? createSmartSend(botsMap, groupAnnConfig)
    : createSafeSend(botsMap)

  const pushableGroups = await getAllPushableGroups()

  if (!pushableGroups || Object.keys(pushableGroups).length === 0) {
    if (!isCronJob) e.reply('没有符合条件的群可以推送。', true)
    return
  }

  const totalGroups = Object.values(pushableGroups).reduce((sum, groups) => sum + groups.length, 0)

  if (totalGroups === 0) {
    if (!isCronJob) e.reply('没有符合条件的群可以推送。', true)
    return
  }

  const pushId = await data.initPushProgress(totalGroups)
  const accountCount = Object.keys(pushableGroups).length

  if (!isCronJob) {
    const mode = useGroupNotice ? '（群公告模式）' : ''
    e.reply(`公告推送任务开始${mode}，共 ${accountCount} 个账号，${totalGroups} 个群。`, true)
  }
  await info('推送任务开始', { pushId, accountCount, totalGroups, groupNoticeMode: useGroupNotice })

  let successCount = 0
  const failedGroups = []
  const accountStats = {}
  let sentCount = 0

  const messageToSend = `【公告通知】\n--------\n${notice.content}\n--------\n${notice.timestamp}`
  const content = notice.content
  const image = notice.image || null

  // 计算进度报告间隔
  const progressInterval = Math.max(10, Math.ceil(totalGroups / 5))

  for (const [uin, groups] of Object.entries(pushableGroups)) {
    const accountConfig = await getAccountConfig(uin)
    const bot = botsMap.get(uin)
    const nickname = bot?.nickname || bot?.info?.nickname || '未知'

    accountStats[uin] = { success: 0, failed: 0, total: groups.length, nickname }

    await info('开始推送账号', { uin, nickname, groupCount: groups.length })

    for (const groupId of groups) {
      let result
      if (useGroupNotice) {
        // Smart send: attempts group announcement API when possible
        result = await safeSend(groupId, uin, messageToSend, content, image)
      } else {
        // Original behavior: plain text message only
        result = await safeSend(groupId, uin, messageToSend)
      }

      if (result) {
        successCount++
        accountStats[uin].success++
      } else {
        accountStats[uin].failed++
        failedGroups.push(`${uin}:${groupId}`)
      }

      sentCount = await data.updatePushProgress(pushId)

      // 进度报告
      if (!isCronJob && sentCount % progressInterval === 0 && sentCount < totalGroups) {
        e.reply(`推送进度: ${sentCount}/${totalGroups} (成功: ${successCount})`, true)
      }

      // 推送间隔延迟（10-20秒随机）
      if (sentCount < totalGroups) { // 最后一个不需要延迟
        const delayMs = randomDelay() // 生成 10-20 秒随机延迟
        await new Promise(resolve => setTimeout(resolve, delayMs))
      }
    }
  }

  await data.finishPushProgress(pushId)

  // 构建结果消息
  let resultMsg = `公告推送任务完成。\n总计: ${totalGroups} 个群\n成功: ${successCount}\n失败: ${totalGroups - successCount}`

  resultMsg += '\n\n按账号统计:'
  for (const [uin, stats] of Object.entries(accountStats)) {
    resultMsg += `\n${stats.nickname}(${uin}): ${stats.success}/${stats.total}`
  }

  if (failedGroups.length > 0) {
    const showLimit = 10
    const showList = failedGroups.slice(0, showLimit).join(', ')
    resultMsg += `\n\n失败群号: ${showList}`
    if (failedGroups.length > showLimit) {
      resultMsg += `\n其余 ${failedGroups.length - showLimit} 个群略。`
    }
  }

  if (!isCronJob) e.reply(resultMsg, true)
  await info('推送任务完成', {
    pushId,
    totalGroups,
    successCount,
    failedCount: totalGroups - successCount,
    failedGroups: failedGroups.length > 0 ? failedGroups : undefined
  })

  const pushStats = await getPushStats()
  pushStats.successCount = successCount
  pushStats.failedCount = totalGroups - successCount
  await data.recordPushStats(pushStats)

  if (notice?.id) {
    await data.setNoticePushed(notice.id)
  }
}
