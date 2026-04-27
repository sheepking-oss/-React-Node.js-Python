const Message = require('../models/Message');
const Conversation = require('../models/Conversation');
const Ticket = require('../models/Ticket');
const KnowledgeBase = require('../models/KnowledgeBase');
const aiService = require('./aiService');
const ticketAccessControlService = require('./ticketAccessControlService');

class MessageService {
  async createMessage(conversationId, senderId, senderType, content, messageType = 'text', metadata = {}, options = {}) {
    const { validateTicketStatus = true, skipContextCheck = false } = options;

    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      throw new Error('Conversation not found');
    }

    if (conversation.status === 'closed') {
      throw new Error('Cannot send message to closed conversation');
    }

    let ticket = null;
    let ticketWriteCheck = null;

    if (conversation.ticketId) {
      ticket = await Ticket.findById(conversation.ticketId);

      if (ticket && validateTicketStatus) {
        ticketWriteCheck = ticket.canWriteMessage(senderType);

        if (!ticketWriteCheck.allowed) {
          if (ticketWriteCheck.requiresReopen) {
            throw new Error(JSON.stringify({
              type: 'TICKET_REQUIRES_REOPEN',
              message: ticketWriteCheck.message,
              ticketId: ticket._id,
              ticketStatus: ticket.status,
              details: {
                reopenAllowed: ticket.messageWritePolicy?.reopenOnCustomerReply,
                allowWriteAfterClose: ticket.messageWritePolicy?.allowWriteAfterClose
              }
            }));
          }

          throw new Error(JSON.stringify({
            type: 'TICKET_CLOSED',
            message: ticketWriteCheck.message,
            ticketId: ticket._id,
            ticketStatus: ticket.status,
            closedAt: ticket.closedAt
          }));
        }
      }
    }

    const contextId = conversation.contextId || ticket?.contextId;

    const message = new Message({
      conversationId,
      ticketId: conversation.ticketId,
      contextId,
      senderId,
      senderType,
      content,
      messageType,
      metadata
    });

    await message.save();

    await this.updateConversationStats(conversationId, message, senderType);

    if (conversation.ticketId) {
      await this.updateTicketMessageStats(conversation.ticketId);
    }

    const populatedMessage = await Message.findById(message._id)
      .populate('senderId', 'name email role avatar');

    return {
      message: populatedMessage,
      ticketWriteCheck,
      contextId
    };
  }

  async createMessageWithReopenOption(conversationId, senderId, senderType, content, messageType = 'text', metadata = {}) {
    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      throw new Error('Conversation not found');
    }

    let ticket = null;
    if (conversation.ticketId) {
      ticket = await Ticket.findById(conversation.ticketId);
    }

    if (ticket && ticket.isClosedOrSolved()) {
      const writeCheck = ticket.canWriteMessage(senderType);

      if (!writeCheck.allowed && writeCheck.requiresReopen && senderType === 'customer') {
        const reopenResult = await ticket.reopenTicket(
          senderId,
          `Reopened by customer reply: ${content.substring(0, 50)}...`
        );

        const systemMessage = await this.createSystemMessage(
          conversationId,
          `工单已自动重新打开。原因：客户回复。`,
          {
            type: 'ticket_reopened',
            ticketId: ticket._id,
            oldStatus: reopenResult.oldStatus,
            newStatus: 'open',
            reopenedBy: senderId,
            reopenedAt: reopenResult.reopenedAt
          }
        );

        conversation.status = 'active';
        conversation.contextState.isActive = true;
        await conversation.save();
      } else if (!writeCheck.allowed) {
        throw new Error(JSON.stringify({
          type: 'TICKET_CLOSED',
          message: writeCheck.message,
          ticketId: ticket._id,
          ticketStatus: ticket.status,
          closedAt: ticket.closedAt,
          reopenAllowed: false
        }));
      }
    }

    return this.createMessage(
      conversationId,
      senderId,
      senderType,
      content,
      messageType,
      metadata,
      { validateTicketStatus: true }
    );
  }

  async updateConversationStats(conversationId, message, senderType) {
    const conversation = await Conversation.findById(conversationId);
    if (!conversation) return;

    conversation.messageCount = (conversation.messageCount || 0) + 1;
    conversation.lastMessage = message.content?.substring(0, 200) || '';
    conversation.lastMessageAt = new Date();
    conversation.lastMessageBy = message.senderId;
    conversation.lastMessageType = senderType;
    conversation.contextState.lastActivityAt = new Date();

    if (senderType === 'customer') {
      conversation.agentUnreadCount = (conversation.agentUnreadCount || 0) + 1;
      conversation.unreadCount = (conversation.unreadCount || 0) + 1;
    } else if (senderType === 'agent') {
      conversation.customerUnreadCount = (conversation.customerUnreadCount || 0) + 1;
    }

    if (!conversation.sla.firstResponseAt && senderType === 'agent') {
      conversation.sla.firstResponseAt = new Date();
    }

    await conversation.save();
  }

  async updateTicketMessageStats(ticketId) {
    const ticket = await Ticket.findById(ticketId);
    if (!ticket) return;

    await ticket.updateMessageStats();
  }

  async sendMessageWithAI(conversation, messageData, user) {
    const result = await this.createMessageWithReopenOption(
      conversation._id,
      user.userId,
      user.role === 'agent' ? 'agent' : 'customer',
      messageData.content,
      messageData.messageType || 'text',
      messageData.metadata
    );

    const { message } = result;
    let aiRecommendations = null;

    if (user.role === 'agent' && messageData.content.length > 10) {
      try {
        aiRecommendations = await aiService.getRecommendations({
          conversationId: conversation._id,
          message: messageData.content,
          conversationHistory: []
        });

        if (aiRecommendations && aiRecommendations.tags && aiRecommendations.tags.length > 0) {
          const existingTags = new Set(conversation.tags || []);
          const newTags = [];

          for (const recommendedTag of aiRecommendations.tags) {
            if (!existingTags.has(recommendedTag.tag)) {
              existingTags.add(recommendedTag.tag);
              newTags.push(recommendedTag.tag);
            }
          }

          if (newTags.length > 0) {
            conversation.tags = Array.from(existingTags);
            await conversation.save();
          }
        }
      } catch (aiError) {
        console.error('AI recommendation error:', aiError);
      }
    }

    return {
      ...result,
      aiRecommendations
    };
  }

  async getConversationMessages(conversationId, options = {}) {
    const { limit = 50, before, after, includeDeleted = false } = options;

    const query = { conversationId };

    if (!includeDeleted) {
      query.isDeleted = { $ne: true };
    }

    if (before) {
      query.createdAt = { $lt: new Date(before) };
    }
    if (after) {
      query.createdAt = { $gt: new Date(after) };
    }

    const messages = await Message.find(query)
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate('senderId', 'name email role avatar')
      .populate('replyToMessageId', 'content senderId createdAt');

    return messages.reverse();
  }

  async getMessagesByTicketId(ticketId, options = {}) {
    const { limit = 50, offset = 0, sortOrder = 'asc', includeDeleted = false } = options;

    const query = { ticketId };

    if (!includeDeleted) {
      query.isDeleted = { $ne: true };
    }

    return Message.findByTicketId(ticketId, { limit, offset, sortOrder });
  }

  async getMessagesByContextId(contextId, options = {}) {
    const { limit = 100, offset = 0, sortOrder = 'asc', includeDeleted = false } = options;

    const query = { contextId };

    if (!includeDeleted) {
      query.isDeleted = { $ne: true };
    }

    return Message.findByContextId(contextId, { limit, offset, sortOrder });
  }

  async markAsRead(conversationId, userId, userRole) {
    const conversation = await Conversation.findById(conversationId);

    if (!conversation) {
      throw new Error('Conversation not found');
    }

    const unreadMessages = await Message.find({
      conversationId,
      readAt: { $exists: false },
      senderType: userRole === 'agent' ? 'customer' : 'agent',
      isDeleted: { $ne: true }
    });

    const now = new Date();
    for (const message of unreadMessages) {
      message.readAt = now;
      await message.save();
    }

    if (userRole === 'agent') {
      conversation.agentUnreadCount = 0;
      conversation.unreadCount = 0;
    } else if (userRole === 'customer') {
      conversation.customerUnreadCount = 0;
    }

    await conversation.save();

    return {
      markedCount: unreadMessages.length,
      conversation
    };
  }

  async createKnowledgeCardMessage(conversationId, knowledgeId, senderId, senderType) {
    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      throw new Error('Conversation not found');
    }

    if (conversation.ticketId) {
      const ticket = await Ticket.findById(conversation.ticketId);
      if (ticket && !ticket.canWriteMessage(senderType).allowed) {
        throw new Error('Cannot send message to closed ticket');
      }
    }

    const knowledge = await KnowledgeBase.findById(knowledgeId);

    if (!knowledge) {
      throw new Error('Knowledge article not found');
    }

    const contextId = conversation.contextId;

    const message = new Message({
      conversationId,
      ticketId: conversation.ticketId,
      contextId,
      senderId,
      senderType,
      content: knowledge.title,
      messageType: 'knowledge_card',
      linkedKnowledge: [{
        knowledgeId: knowledge._id,
        recommendedBy: senderType === 'agent' ? 'agent' : 'ai',
        usedAt: new Date()
      }],
      metadata: {
        knowledgeId: knowledge._id,
        title: knowledge.title,
        summary: knowledge.summary || knowledge.content.substring(0, 200),
        category: knowledge.category,
        tags: knowledge.tags,
        helpfulCount: knowledge.helpfulCount,
        views: knowledge.views
      }
    });

    await message.save();

    await this.updateConversationStats(conversationId, message, senderType);

    if (conversation.ticketId) {
      await this.updateTicketMessageStats(conversation.ticketId);

      const ticket = await Ticket.findById(conversation.ticketId);
      if (ticket) {
        const existingLink = ticket.linkedKnowledge?.find(
          link => link.knowledgeId.toString() === knowledgeId.toString()
        );

        if (!existingLink) {
          ticket.linkedKnowledge = ticket.linkedKnowledge || [];
          ticket.linkedKnowledge.push({
            knowledgeId: knowledge._id,
            recommendedBy: senderType === 'agent' ? 'agent' : 'ai',
            recommendedAt: new Date(),
            linkedMessageId: message._id
          });
          await ticket.save();
        }
      }
    }

    knowledge.usedInConversations = (knowledge.usedInConversations || 0) + 1;
    await knowledge.save();

    return Message.findById(message._id)
      .populate('senderId', 'name email role avatar');
  }

  async createSystemMessage(conversationId, content, metadata = {}) {
    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      throw new Error('Conversation not found');
    }

    const message = new Message({
      conversationId,
      ticketId: conversation.ticketId,
      contextId: conversation.contextId,
      senderType: 'system',
      content,
      messageType: 'system',
      metadata
    });

    await message.save();

    conversation.lastMessage = content;
    conversation.lastMessageAt = new Date();
    conversation.lastMessageType = 'system';
    conversation.contextState.lastActivityAt = new Date();
    await conversation.save();

    return message;
  }

  async searchMessages(conversationId, searchQuery, options = {}) {
    const { limit = 20, page = 1, ticketId, contextId } = options;

    const regex = new RegExp(searchQuery, 'i');

    const query = {
      isDeleted: { $ne: true },
      $or: [
        { content: regex },
        { 'metadata.title': regex },
        { 'metadata.summary': regex }
      ]
    };

    if (conversationId) query.conversationId = conversationId;
    if (ticketId) query.ticketId = ticketId;
    if (contextId) query.contextId = contextId;

    const messages = await Message.find(query)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('senderId', 'name email role')
      .populate('ticketId', 'ticketNumber title status');

    const total = await Message.countDocuments(query);

    return {
      messages,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      }
    };
  }

  async deleteMessage(messageId, deleterId, deleterRole) {
    const message = await Message.findById(messageId);

    if (!message) {
      throw new Error('Message not found');
    }

    if (deleterRole !== 'admin' && message.senderId.toString() !== deleterId) {
      throw new Error('Permission denied');
    }

    if (message.messageType === 'system') {
      throw new Error('Cannot delete system messages');
    }

    const conversation = await Conversation.findById(message.conversationId);

    await message.softDelete(deleterId, 'User requested deletion');

    if (conversation) {
      const lastMessages = await Message.find({
        conversationId: message.conversationId,
        isDeleted: { $ne: true }
      }).sort({ createdAt: -1 }).limit(1);

      if (lastMessages.length > 0) {
        conversation.lastMessage = lastMessages[0].content;
        conversation.lastMessageAt = lastMessages[0].createdAt;
      } else {
        conversation.lastMessage = '';
      }
      conversation.messageCount = Math.max(0, (conversation.messageCount || 1) - 1);
      await conversation.save();
    }

    return {
      success: true,
      message: 'Message deleted',
      deletedMessage: {
        id: message._id,
        deletedAt: message.deletedAt,
        deletedBy: message.deletedBy
      }
    };
  }

  async editMessage(messageId, editorId, editorRole, newContent) {
    const message = await Message.findById(messageId);

    if (!message) {
      throw new Error('Message not found');
    }

    if (message.senderId.toString() !== editorId) {
      throw new Error('Permission denied');
    }

    if (message.messageType === 'system') {
      throw new Error('Cannot edit system messages');
    }

    if (message.isDeleted) {
      throw new Error('Cannot edit deleted messages');
    }

    const now = Date.now();
    const messageAge = now - message.createdAt.getTime();
    const maxEditAge = 5 * 60 * 1000;

    if (messageAge > maxEditAge && editorRole !== 'admin') {
      throw new Error('Cannot edit message after 5 minutes');
    }

    await message.edit(newContent, editorId);

    const conversation = await Conversation.findById(message.conversationId);
    if (conversation && conversation.lastMessageBy?.toString() === editorId) {
      conversation.lastMessage = newContent.substring(0, 200);
      await conversation.save();
    }

    return {
      success: true,
      message: 'Message edited',
      editedMessage: {
        id: message._id,
        isEdited: message.isEdited,
        editedAt: message.editedAt,
        newContent: message.content
      }
    };
  }

  async getMessageStats(conversationId, ticketId, contextId) {
    const query = { isDeleted: { $ne: true } };

    if (conversationId) query.conversationId = conversationId;
    if (ticketId) query.ticketId = ticketId;
    if (contextId) query.contextId = contextId;

    const [
      totalMessages,
      customerMessages,
      agentMessages,
      systemMessages,
      knowledgeCardMessages
    ] = await Promise.all([
      Message.countDocuments(query),
      Message.countDocuments({ ...query, senderType: 'customer' }),
      Message.countDocuments({ ...query, senderType: 'agent' }),
      Message.countDocuments({ ...query, senderType: 'system' }),
      Message.countDocuments({ ...query, messageType: 'knowledge_card' })
    ]);

    const firstMessage = await Message.findOne(query)
      .sort({ createdAt: 1 })
      .limit(1);

    const lastMessage = await Message.findOne(query)
      .sort({ createdAt: -1 })
      .limit(1);

    let avgResponseTime = null;
    let firstResponseTime = null;

    const agentReplies = await Message.find({
      ...query,
      senderType: 'agent'
    }).sort({ createdAt: 1 });

    if (agentReplies.length > 0 && firstMessage) {
      firstResponseTime = agentReplies[0].createdAt - firstMessage.createdAt;
      avgResponseTime = Math.round(firstResponseTime / 1000 / 60);
    }

    return {
      total: totalMessages,
      byType: {
        customer: customerMessages,
        agent: agentMessages,
        system: systemMessages,
        knowledgeCard: knowledgeCardMessages
      },
      firstMessageAt: firstMessage?.createdAt,
      lastMessageAt: lastMessage?.createdAt,
      firstResponseTimeMinutes: firstResponseTime ? Math.round(firstResponseTime / 1000 / 60) : null,
      avgResponseTimeMinutes: avgResponseTime,
      knowledgeCardsUsed: knowledgeCardMessages
    };
  }

  async validateMessageBinding(conversationId, ticketId, contextId) {
    const conversation = await Conversation.findById(conversationId);

    if (!conversation) {
      return {
        valid: false,
        reason: 'Conversation not found'
      };
    }

    const errors = [];

    if (ticketId && conversation.ticketId?.toString() !== ticketId.toString()) {
      errors.push(`Conversation not linked to ticket ${ticketId}`);
    }

    if (ticketId) {
      const ticket = await Ticket.findById(ticketId);

      if (!ticket) {
        errors.push(`Ticket ${ticketId} not found`);
      } else if (ticket.conversationId?.toString() !== conversationId.toString()) {
        errors.push(`Ticket not linked to conversation ${conversationId}`);
      }
    }

    if (contextId) {
      if (conversation.contextId && conversation.contextId !== contextId) {
        errors.push(`Conversation contextId mismatch`);
      }

      if (ticketId) {
        const ticket = await Ticket.findById(ticketId);
        if (ticket && ticket.contextId && ticket.contextId !== contextId) {
          errors.push(`Ticket contextId mismatch`);
        }
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      conversation: {
        id: conversation._id,
        contextId: conversation.contextId,
        ticketId: conversation.ticketId
      }
    };
  }
}

module.exports = new MessageService();