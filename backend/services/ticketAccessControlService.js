const Ticket = require('../models/Ticket');
const Conversation = require('../models/Conversation');

class TicketAccessControlService {
  constructor() {
    this.CLOSED_STATUSES = ['closed', 'solved'];
    this.WRITE_PERMISSION_STATUSES = ['new', 'open', 'pending', 'on-hold', 'escalated'];
  }

  canWriteMessage(ticketStatus) {
    return this.WRITE_PERMISSION_STATUSES.includes(ticketStatus);
  }

  isTicketClosed(ticketStatus) {
    return this.CLOSED_STATUSES.includes(ticketStatus);
  }

  async validateWriteAccess(ticketId, options = {}) {
    const { allowReopen = false, checkSla = false } = options;

    const ticket = await Ticket.findById(ticketId);
    if (!ticket) {
      return {
        allowed: false,
        reason: 'TICKET_NOT_FOUND',
        message: 'Ticket not found'
      };
    }

    if (this.isTicketClosed(ticket.status)) {
      if (allowReopen && ticket.status === 'solved') {
        return {
          allowed: true,
          warning: 'TICKET_SOLVED',
          message: 'Ticket is solved, but reopening is allowed',
          ticketStatus: ticket.status
        };
      }

      return {
        allowed: false,
        reason: 'TICKET_CLOSED',
        message: `Cannot write to ${ticket.status} ticket`,
        ticketStatus: ticket.status,
        closedAt: ticket.closedAt || ticket.sla?.resolvedAt
      };
    }

    if (checkSla && ticket.sla?.isBreached) {
      return {
        allowed: true,
        warning: 'SLA_BREACHED',
        message: 'Ticket SLA has been breached',
        ticketStatus: ticket.status
      };
    }

    return {
      allowed: true,
      ticketStatus: ticket.status
    };
  }

  async validateWriteAccessByContextId(contextId, options = {}) {
    const tickets = await Ticket.find({ contextId });

    if (tickets.length === 0) {
      return {
        allowed: true,
        message: 'No tickets bound to this context'
      };
    }

    const results = [];
    let hasBlocked = false;

    for (const ticket of tickets) {
      const result = await this.validateWriteAccess(ticket._id, options);
      results.push({
        ticketId: ticket._id,
        ticketNumber: ticket.ticketNumber,
        ...result
      });

      if (!result.allowed) {
        hasBlocked = true;
      }
    }

    return {
      allowed: !hasBlocked,
      results,
      hasBlocked,
      blockedTickets: results.filter(r => !r.allowed)
    };
  }

  async validateWriteAccessByConversationId(conversationId, options = {}) {
    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      return {
        allowed: false,
        reason: 'CONVERSATION_NOT_FOUND',
        message: 'Conversation not found'
      };
    }

    if (conversation.status === 'closed') {
      return {
        allowed: false,
        reason: 'CONVERSATION_CLOSED',
        message: 'Conversation is closed',
        conversationStatus: conversation.status
      };
    }

    if (conversation.ticketId) {
      const ticketResult = await this.validateWriteAccess(conversation.ticketId, options);
      if (!ticketResult.allowed) {
        return {
          ...ticketResult,
          conversationStatus: conversation.status
        };
      }
    }

    return {
      allowed: true,
      conversationStatus: conversation.status
    };
  }

  async checkAndBlockMessage(ticketId, messageData) {
    const validation = await this.validateWriteAccess(ticketId);

    if (!validation.allowed) {
      return {
        blocked: true,
        reason: validation.reason,
        message: validation.message,
        details: {
          ticketStatus: validation.ticketStatus,
          closedAt: validation.closedAt,
          messageData: {
            senderId: messageData?.senderId,
            messageType: messageData?.messageType,
            timestamp: new Date()
          }
        }
      };
    }

    return {
      blocked: false,
      ticketStatus: validation.ticketStatus
    };
  }

  generateBlockedResponse(blockedInfo) {
    const reasonMessages = {
      TICKET_CLOSED: {
        title: '工单已关闭',
        message: '该工单已关闭，无法继续发送消息。',
        action: '如果需要继续交流，请创建新工单或联系客服重新打开此工单。'
      },
      TICKET_SOLVED: {
        title: '工单已解决',
        message: '该工单已标记为解决，您可以对服务进行评价。',
        action: '如果问题仍未解决，可以请求客服重新打开工单。'
      },
      TICKET_NOT_FOUND: {
        title: '工单不存在',
        message: '无法找到对应的工单记录。',
        action: '请检查工单是否已被删除或您是否有权限访问。'
      }
    };

    const reason = reasonMessages[blockedInfo.reason] || {
      title: '操作被阻止',
      message: '当前操作无法执行。',
      action: '请联系客服获取帮助。'
    };

    return {
      ...reason,
      blocked: true,
      reason: blockedInfo.reason,
      details: blockedInfo.details
    };
  }

  canReopenTicket(ticket) {
    if (!ticket) return false;

    const reopenableStatuses = ['solved', 'closed'];
    return reopenableStatuses.includes(ticket.status);
  }

  async reopenTicket(ticketId, reopenReason, reopenedBy) {
    const ticket = await Ticket.findById(ticketId);
    if (!ticket) {
      throw new Error('Ticket not found');
    }

    if (!this.canReopenTicket(ticket)) {
      throw new Error(`Cannot reopen ticket with status: ${ticket.status}`);
    }

    const oldStatus = ticket.status;
    ticket.status = 'open';
    ticket.closedAt = undefined;

    ticket.statusHistory.push({
      status: 'open',
      changedBy: reopenedBy,
      changedAt: new Date(),
      reason: reopenReason || 'Reopened by user',
      metadata: {
        reopenedFrom: oldStatus,
        action: 'reopen'
      }
    });

    await ticket.save();

    if (ticket.conversationId) {
      await Conversation.findByIdAndUpdate(
        ticket.conversationId,
        {
          $set: {
            status: 'active',
            'sla.resolvedAt': undefined
          }
        }
      );
    }

    return {
      ticket,
      oldStatus,
      newStatus: 'open',
      reopenedBy,
      reopenedAt: new Date(),
      reason: reopenReason
    };
  }

  getClosedTicketMessageTemplate(ticket) {
    if (!ticket) return null;

    const templates = {
      solved: {
        systemMessage: `系统提示：此工单已于 ${dayjs(ticket.sla?.resolvedAt || ticket.updatedAt).format('YYYY-MM-DD HH:mm')} 标记为解决。`,
        options: [
          {
            type: 'reopen',
            label: '重新打开工单',
            description: '问题仍未解决，需要继续处理'
          },
          {
            type: 'satisfaction',
            label: '评价服务',
            description: '对本次服务进行满意度评价'
          },
          {
            type: 'new_ticket',
            label: '创建新工单',
            description: '遇到新问题，创建新的工单'
          }
        ]
      },
      closed: {
        systemMessage: `系统提示：此工单已于 ${dayjs(ticket.closedAt || ticket.updatedAt).format('YYYY-MM-DD HH:mm')} 关闭。`,
        options: [
          {
            type: 'new_ticket',
            label: '创建新工单',
            description: '遇到新问题，创建新的工单'
          },
          {
            type: 'contact_support',
            label: '联系客服',
            description: '需要人工协助，请联系客服'
          }
        ]
      }
    };

    return templates[ticket.status] || null;
  }
}

module.exports = new TicketAccessControlService();