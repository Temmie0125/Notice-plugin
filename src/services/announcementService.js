import { info, warn, error } from '../utils/logger.js'

/**
 * Check if the bot has admin or owner permission in a group.
 * Uses the cached group member list (bot.gml) maintained by the Yunzai framework.
 * Each memberInfo has a `role` field: 'owner' | 'admin' | 'member'.
 * Falls back to trying group.is_admin / group.is_owner if gml is unavailable.
 *
 * @param {object} bot - Bot instance from global.Bot
 * @param {string|number} groupId - Target group ID
 * @returns {boolean} true if bot has admin/owner role in the group
 */
function checkGroupPermission(bot, groupId) {
  try {
    if (!bot) return false

    const selfId = String(bot.uin)
    const groupIdStr = String(groupId)

    // Primary approach: check gml (group member list cache)
    if (bot.gml && bot.gml instanceof Map) {
      const groupMembers = bot.gml.get(groupIdStr)
      if (groupMembers && groupMembers instanceof Map) {
        const selfInfo = groupMembers.get(selfId)
        if (selfInfo && selfInfo.role) {
          const role = String(selfInfo.role).toLowerCase()
          return role === 'owner' || role === 'admin'
        }
      }
    }

    // Fallback: try group object's built-in permission flags
    const group = bot.pickGroup(groupId)
    if (group) {
      if (group.is_owner === true || group.is_admin === true) {
        return true
      }
    }

    return false
  } catch (err) {
    return false
  }
}

/**
 * Send a group announcement using the OneBot v11 _send_group_notice API.
 * The adapter's sendNotice handles image via makeFile internally,
 * supporting http://, file://, and base64:// URLs.
 *
 * @param {object} bot - Bot instance
 * @param {string|number} groupId - Target group ID
 * @param {string} content - Announcement text content
 * @param {string|null} image - Optional image URL (http://, file://, base64://)
 * @param {object} annConfig - groupAnnouncement config section
 * @returns {Promise<boolean>} true on success, false on failure
 */
async function sendGroupAnnouncement(bot, groupId, content, image, annConfig) {
  try {
    const group = bot.pickGroup(groupId)
    if (!group) {
      await warn('群公告发送失败：无法获取群对象', { groupId })
      return false
    }

    // Check if the group object has sendNotice method
    if (typeof group.sendNotice !== 'function') {
      await warn('当前适配器不支持群公告API (sendNotice)，降级处理', { groupId })
      return false
    }

    const contentStr = content || ''
    const imageStr = image || ''

    // Build options object per OneBot v11 adapter convention:
    // sendNotice(content, { image, pinned, confirmRequired, isShowEditCard, tipWindow, sendNewMember })
    const options = {}
    if (imageStr) options.image = imageStr
    if (annConfig.pinned) options.pinned = true
    if (annConfig.confirmRequired !== false) options.confirmRequired = true
    if (annConfig.isShowEditCard) options.isShowEditCard = true
    if (annConfig.tipWindow) options.tipWindow = true
    if (annConfig.sendNewMember) options.sendNewMember = true

    await group.sendNotice(contentStr, options)

    await info('群公告发送成功', { groupId, hasImage: !!imageStr, contentLength: contentStr.length, optionKeys: Object.keys(options) })
    return true
  } catch (err) {
    const errorMsg = err.message || err.toString()
    const errorCode = err.code || err.retcode
    await error('群公告发送失败', {
      groupId,
      error: errorMsg,
      code: errorCode
    })
    return false
  }
}

/**
 * Validate announcement content length against the group announcement API limit.
 *
 * @param {string} content - Text content to validate
 * @param {number} limit - Maximum character count (default: 600 per OneBot v11 spec)
 * @returns {{ valid: boolean, length: number, limit: number }}
 */
function validateContentLength(content, limit = 600) {
  const length = (content || '').length
  return {
    valid: length <= limit,
    length,
    limit
  }
}

export {
  checkGroupPermission,
  sendGroupAnnouncement,
  validateContentLength
}
