const { v4: uuidv4 } = require('uuid');
const Conversation = require('../models/Conversation');
const Ticket = require('../models/Ticket');
const Message = require('../models/Message');

class ContextIdService {
  constructor() {
    this.CONTEXT_ID_PREFIX = 'CTX';
    this.CONTEXT_ID_FORMAT = /^CTX-[A-Z0-9]{8}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{12}$/;
  }

  generateContextId() {
    const uuid = uuidv4().replace(/-/g, '').toUpperCase();
    return `${this.CONTEXT_ID_PREFIX}-${uuid.slice(0, 8)}-${uuid.slice(8, 12)}-${uuid.slice(12, 16)}-${uuid.slice(16, 28)}`;
  }

  isValidContextId(contextId) {
    if (!contextId || typeof contextId !== 'string') {
      return false;
    }
    return this.CONTEXT_ID_FORMAT.test(contextId);
  }

  parseContextId(contextId) {
    if (!this.isValidContextId(contextId)) {
      return null;
    }
    return {
      prefix: this.CONTEXT_ID_PREFIX,
      timestamp: new Date(),
      raw: contextId
    };
  }

  async getOrCreateContextForConversation(conversationId) {
    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      throw new Error('Conversation not found');
    }

    if (conversation.contextId) {
      return {
        contextId: conversation.contextId,
        isNew: false
      };
    }

    const contextId = this.generateContextId();
    conversation.contextId = contextId;
    await conversation.save();

    await Message.updateMany(
      { conversationId: conversation._id },
      { $set: { contextId } }
    );

    if (conversation.ticketId) {
      await Ticket.findByIdAndUpdate(
        conversation.ticketId,
        { $set: { contextId } }
      );
    }

    return {
      contextId,
      isNew: true
    };
  }

  async bindContextToTicket(contextId, ticketId) {
    const ticket = await Ticket.findById(ticketId);
    if (!ticket) {
      throw new Error('Ticket not found');
    }

    if (ticket.contextId && ticket.contextId !== contextId) {
      throw new Error(`Ticket already bound to different context: ${ticket.contextId}`);
    }

    if (ticket.conversationId) {
      const conversation = await Conversation.findById(ticket.conversationId);
      if (conversation && conversation.contextId && conversation.contextId !== contextId) {
        throw new Error(`Conversation already bound to different context: ${conversation.contextId}`);
      }
    }

    ticket.contextId = contextId;
    await ticket.save();

    if (ticket.conversationId) {
      await Conversation.findByIdAndUpdate(
        ticket.conversationId,
        { $set: { contextId } }
      );
    }

    const conversations = await Conversation.find({ ticketId: ticket._id });
    for (const conv of conversations) {
      conv.contextId = contextId;
      await conv.save();

      await Message.updateMany(
        { conversationId: conv._id },
        { $set: { contextId, ticketId: ticket._id } }
      );
    }

    return {
      contextId,
      ticketId,
      boundAt: new Date()
    };
  }

  async unbindContextFromTicket(ticketId) {
    const ticket = await Ticket.findById(ticketId);
    if (!ticket) {
      throw new Error('Ticket not found');
    }

    const contextId = ticket.contextId;

    ticket.contextId = undefined;
    await ticket.save();

    if (ticket.conversationId) {
      await Conversation.findByIdAndUpdate(
        ticket.conversationId,
        { $unset: { contextId: 1 } }
      );
    }

    return {
      contextId,
      ticketId,
      unboundAt: new Date()
    };
  }

  async getContextInfo(contextId) {
    if (!this.isValidContextId(contextId)) {
      throw new Error('Invalid contextId format');
    }

    const conversations = await Conversation.find({ contextId })
      .populate('customerId', 'name email')
      .populate('agentId', 'name email');

    const tickets = await Ticket.find({ contextId })
      .populate('assigneeId', 'name email')
      .populate('customerId', 'name email');

    const messages = await Message.find({ contextId })
      .sort({ createdAt: 1 })
      .populate('senderId', 'name email role');

    return {
      contextId,
      conversations,
      tickets,
      messages,
      stats: {
        conversationCount: conversations.length,
        ticketCount: tickets.length,
        messageCount: messages.length
      }
    };
  }

  async validateContextBinding(contextId, conversationId, ticketId) {
    const errors = [];

    if (conversationId) {
      const conversation = await Conversation.findById(conversationId);
      if (conversation && conversation.contextId !== contextId) {
        errors.push(`Conversation ${conversationId} bound to different context: ${conversation.contextId}`);
      }
    }

    if (ticketId) {
      const ticket = await Ticket.findById(ticketId);
      if (ticket && ticket.contextId !== contextId) {
        errors.push(`Ticket ${ticketId} bound to different context: ${ticket.contextId}`);
      }
    }

    if (conversationId && ticketId) {
      const conversation = await Conversation.findById(conversationId);
      const ticket = await Ticket.findById(ticketId);

      if (conversation && ticket && conversation.ticketId?.toString() !== ticketId.toString()) {
        errors.push('Conversation not linked to provided ticket');
      }
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  }

  async findContextByTicket(ticketId) {
    const ticket = await Ticket.findById(ticketId);
    if (!ticket) {
      throw new Error('Ticket not found');
    }

    if (ticket.contextId) {
      return {
        contextId: ticket.contextId,
        source: 'ticket.contextId'
      };
    }

    if (ticket.conversationId) {
      const conversation = await Conversation.findById(ticket.conversationId);
      if (conversation && conversation.contextId) {
        return {
          contextId: conversation.contextId,
          source: 'conversation.contextId'
        };
      }
    }

    const conversations = await Conversation.find({ ticketId: ticket._id });
    for (const conv of conversations) {
      if (conv.contextId) {
        return {
          contextId: conv.contextId,
          source: 'linked_conversation.contextId'
        };
      }
    }

    return null;
  }

  async findContextByConversation(conversationId) {
    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      throw new Error('Conversation not found');
    }

    if (conversation.contextId) {
      return {
        contextId: conversation.contextId,
        source: 'conversation.contextId'
      };
    }

    if (conversation.ticketId) {
      const ticket = await Ticket.findById(conversation.ticketId);
      if (ticket && ticket.contextId) {
        return {
          contextId: ticket.contextId,
          source: 'ticket.contextId'
        };
      }
    }

    return null;
  }

  async createContextAndBind(conversationId, ticketId) {
    const contextId = this.generateContextId();

    if (conversationId) {
      await Conversation.findByIdAndUpdate(
        conversationId,
        { $set: { contextId, ticketId } }
      );

      await Message.updateMany(
        { conversationId },
        { $set: { contextId, ticketId } }
      );
    }

    if (ticketId) {
      await Ticket.findByIdAndUpdate(
        ticketId,
        { $set: { contextId, conversationId } }
      );
    }

    return {
      contextId,
      conversationId,
      ticketId,
      createdAt: new Date()
    };
  }
}

module.exports = new ContextIdService();