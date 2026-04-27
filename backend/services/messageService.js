const Message = require('../models/Message');
const Conversation = require('../models/Conversation');
const KnowledgeBase = require('../models/KnowledgeBase');
const aiService = require('./aiService');

class MessageService {
  async createMessage(conversationId, senderId, senderType, content, messageType = 'text', metadata = {}) {
    const message = new Message({
      conversationId,
      senderId,
      senderType,
      content,
      messageType,
      metadata
    });

    await message.save();

    const conversation = await Conversation.findById(conversationId);
    if (conversation) {
      conversation.lastMessage = content;
      conversation.lastMessageAt = new Date();
      conversation.unreadCount = (conversation.unreadCount || 0) + 1;

      if (!conversation.sla.firstResponseAt && senderType === 'agent') {
        conversation.sla.firstResponseAt = new Date();
      }

      await conversation.save();
    }

    return message;
  }

  async sendMessageWithAI(conversation, messageData, user) {
    const message = await this.createMessage(
      conversation._id,
      user.userId,
      user.role === 'agent' ? 'agent' : 'customer',
      messageData.content,
      messageData.messageType || 'text',
      messageData.metadata
    );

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
      message,
      aiRecommendations
    };
  }

  async getConversationMessages(conversationId, options = {}) {
    const { limit = 50, before, after } = options;

    const query = { conversationId };
    
    if (before) {
      query.createdAt = { $lt: new Date(before) };
    }
    if (after) {
      query.createdAt = { $gt: new Date(after) };
    }

    const messages = await Message.find(query)
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate('senderId', 'name email role');

    return messages.reverse();
  }

  async markAsRead(conversationId, userId, userRole) {
    const conversation = await Conversation.findById(conversationId);
    
    if (!conversation) {
      throw new Error('Conversation not found');
    }

    const unreadMessages = await Message.find({
      conversationId,
      readAt: { $exists: false },
      senderType: userRole === 'agent' ? 'customer' : 'agent'
    });

    const now = new Date();
    for (const message of unreadMessages) {
      message.readAt = now;
      await message.save();
    }

    conversation.unreadCount = 0;
    await conversation.save();

    return {
      markedCount: unreadMessages.length,
      conversation
    };
  }

  async createKnowledgeCardMessage(conversationId, knowledgeId, senderId, senderType) {
    const knowledge = await KnowledgeBase.findById(knowledgeId);
    
    if (!knowledge) {
      throw new Error('Knowledge article not found');
    }

    const message = new Message({
      conversationId,
      senderId,
      senderType,
      content: knowledge.title,
      messageType: 'knowledge_card',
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

    const conversation = await Conversation.findById(conversationId);
    if (conversation) {
      conversation.lastMessage = `Knowledge: ${knowledge.title}`;
      conversation.lastMessageAt = new Date();
      await conversation.save();
    }

    knowledge.usedInConversations = (knowledge.usedInConversations || 0) + 1;
    await knowledge.save();

    return message;
  }

  async createSystemMessage(conversationId, content, metadata = {}) {
    const message = new Message({
      conversationId,
      senderType: 'system',
      content,
      messageType: 'system',
      metadata
    });

    await message.save();
    return message;
  }

  async searchMessages(conversationId, searchQuery, options = {}) {
    const { limit = 20, page = 1 } = options;

    const regex = new RegExp(searchQuery, 'i');
    
    const query = {
      conversationId,
      $or: [
        { content: regex },
        { 'metadata.title': regex },
        { 'metadata.summary': regex }
      ]
    };

    const messages = await Message.find(query)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('senderId', 'name email');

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
    if (conversation && conversation.lastMessage === message.content) {
      const lastMessages = await Message.find({
        conversationId: message.conversationId,
        _id: { $ne: messageId }
      }).sort({ createdAt: -1 }).limit(1);

      if (lastMessages.length > 0) {
        conversation.lastMessage = lastMessages[0].content;
        conversation.lastMessageAt = lastMessages[0].createdAt;
      } else {
        conversation.lastMessage = '';
      }
      await conversation.save();
    }

    await Message.findByIdAndDelete(messageId);

    return {
      success: true,
      message: 'Message deleted'
    };
  }

  async getMessageStats(conversationId) {
    const [
      totalMessages,
      customerMessages,
      agentMessages,
      systemMessages,
      knowledgeCardMessages
    ] = await Promise.all([
      Message.countDocuments({ conversationId }),
      Message.countDocuments({ conversationId, senderType: 'customer' }),
      Message.countDocuments({ conversationId, senderType: 'agent' }),
      Message.countDocuments({ conversationId, senderType: 'system' }),
      Message.countDocuments({ conversationId, messageType: 'knowledge_card' })
    ]);

    const firstMessage = await Message.findOne({ conversationId })
      .sort({ createdAt: 1 })
      .limit(1);

    const lastMessage = await Message.findOne({ conversationId })
      .sort({ createdAt: -1 })
      .limit(1);

    let avgResponseTime = null;
    const agentMessages = await Message.find({
      conversationId,
      senderType: 'agent'
    }).sort({ createdAt: 1 });

    if (agentMessages.length > 0 && firstMessage) {
      const firstResponseTime = agentMessages[0].createdAt - firstMessage.createdAt;
      avgResponseTime = Math.round(firstResponseTime / 1000 / 60);
    }

    return {
      total: totalMessages,
      byType: {
        customer: customerMessages,
        agent: agentMessages.length,
        system: systemMessages,
        knowledgeCard: knowledgeCardMessages
      },
      firstMessageAt: firstMessage?.createdAt,
      lastMessageAt: lastMessage?.createdAt,
      avgResponseTimeMinutes: avgResponseTime,
      knowledgeCardsUsed: knowledgeCardMessages
    };
  }
}

module.exports = new MessageService();