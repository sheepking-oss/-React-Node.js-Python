const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  conversationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Conversation',
    required: true
  },
  ticketId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Ticket',
    index: true
  },
  contextId: {
    type: String,
    index: true,
    sparse: true
  },
  messageChainId: {
    type: String,
    index: true
  },
  senderId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  senderType: {
    type: String,
    enum: ['customer', 'agent', 'system'],
    required: true
  },
  content: {
    type: String,
    required: true
  },
  messageType: {
    type: String,
    enum: ['text', 'image', 'file', 'system', 'knowledge_card', 'transfer_notice', 'status_change'],
    default: 'text'
  },
  replyToMessageId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Message'
  },
  forwardedFrom: {
    sourceConversationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Conversation'
    },
    sourceMessageId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Message'
    }
  },
  metadata: {
    type: Object,
    default: {}
  },
  readAt: {
    type: Date
  },
  deliveredAt: {
    type: Date
  },
  sentAt: {
    type: Date,
    default: Date.now
  },
  editedAt: {
    type: Date
  },
  deletedAt: {
    type: Date
  },
  deletedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  isEdited: {
    type: Boolean,
    default: false
  },
  isDeleted: {
    type: Boolean,
    default: false
  },
  attachmentIds: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Attachment'
  }],
  linkedKnowledge: [{
    knowledgeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'KnowledgeBase'
    },
    recommendedBy: {
      type: String,
      enum: ['ai', 'agent', 'customer']
    },
    usedAt: {
      type: Date,
      default: Date.now
    }
  }],
  aiContext: {
    intent: {
      type: String
    },
    confidence: {
      type: Number
    },
    entities: {
      type: Object
    },
    sentiment: {
      type: String,
      enum: ['positive', 'neutral', 'negative']
    },
    tags: [{
      tag: String,
      confidence: Number
    }]
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

messageSchema.index({ conversationId: 1, createdAt: 1 });
messageSchema.index({ ticketId: 1, createdAt: 1 });
messageSchema.index({ contextId: 1, createdAt: 1 });
messageSchema.index({ senderId: 1, createdAt: -1 });
messageSchema.index({ messageType: 1, createdAt: -1 });
messageSchema.index({ 'linkedKnowledge.knowledgeId': 1 });

messageSchema.index(
  { content: 'text' },
  {
    name: 'content_text_index',
    weights: { content: 10 }
  }
);

messageSchema.pre('save', function(next) {
  this.updatedAt = Date.now();
  next();
});

messageSchema.methods.softDelete = function(deletedBy, reason) {
  this.isDeleted = true;
  this.deletedAt = new Date();
  this.deletedBy = deletedBy;
  this.content = '[消息已删除]';
  this.metadata = {
    ...this.metadata,
    deleteReason: reason,
    originalContentLength: this.content.length
  };
  return this.save();
};

messageSchema.methods.edit = function(newContent, editorId) {
  if (!this.isEdited) {
    this.metadata = {
      ...this.metadata,
      originalContent: this.content
    };
  }
  this.content = newContent;
  this.isEdited = true;
  this.editedAt = new Date();
  return this.save();
};

messageSchema.methods.markAsRead = function() {
  if (!this.readAt) {
    this.readAt = new Date();
    return this.save();
  }
  return this;
};

messageSchema.methods.markAsDelivered = function() {
  if (!this.deliveredAt) {
    this.deliveredAt = new Date();
    return this.save();
  }
  return this;
};

messageSchema.methods.linkKnowledge = function(knowledgeId, recommendedBy = 'agent') {
  if (!this.linkedKnowledge) {
    this.linkedKnowledge = [];
  }

  const exists = this.linkedKnowledge.some(
    link => link.knowledgeId.toString() === knowledgeId.toString()
  );

  if (!exists) {
    this.linkedKnowledge.push({
      knowledgeId,
      recommendedBy,
      usedAt: new Date()
    });
    return this.save();
  }

  return this;
};

messageSchema.statics.findByTicketId = async function(ticketId, options = {}) {
  const { limit = 50, offset = 0, sortOrder = 'asc' } = options;

  return this.find({ ticketId })
    .sort({ createdAt: sortOrder === 'desc' ? -1 : 1 })
    .skip(offset)
    .limit(limit)
    .populate('senderId', 'name email role avatar')
    .populate('replyToMessageId', 'content senderId createdAt');
};

messageSchema.statics.findByContextId = async function(contextId, options = {}) {
  const { limit = 100, offset = 0, sortOrder = 'asc' } = options;

  return this.find({ contextId })
    .sort({ createdAt: sortOrder === 'desc' ? -1 : 1 })
    .skip(offset)
    .limit(limit)
    .populate('senderId', 'name email role avatar')
    .populate('ticketId', 'ticketNumber title status');
};

messageSchema.statics.searchContent = async function(query, options = {}) {
  const { conversationId, ticketId, contextId, limit = 20, offset = 0 } = options;

  const filter = {
    isDeleted: { $ne: true }
  };

  if (conversationId) filter.conversationId = conversationId;
  if (ticketId) filter.ticketId = ticketId;
  if (contextId) filter.contextId = contextId;

  filter.$text = { $search: query };

  return this.find(filter, { score: { $meta: 'textScore' } })
    .sort({ score: { $meta: 'textScore' } })
    .skip(offset)
    .limit(limit)
    .populate('senderId', 'name email role');
};

messageSchema.statics.getMessageChain = async function(messageId, options = {}) {
  const { includeReplies = true, depth = 3 } = options;

  const message = await this.findById(messageId)
    .populate('senderId', 'name email role')
    .populate('replyToMessageId');

  if (!message) return null;

  const chain = {
    message,
    replies: []
  };

  if (includeReplies && depth > 0) {
    const replies = await this.find({ replyToMessageId: messageId })
      .sort({ createdAt: 1 })
      .populate('senderId', 'name email role');

    chain.replies = replies;

    for (const reply of replies) {
      const replyChain = await this.getMessageChain(reply._id, {
        includeReplies,
        depth: depth - 1
      });
      Object.assign(reply, replyChain);
    }
  }

  return chain;
};

module.exports = mongoose.model('Message', messageSchema);