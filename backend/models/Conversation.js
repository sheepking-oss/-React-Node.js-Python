const mongoose = require('mongoose');

const conversationSchema = new mongoose.Schema({
  conversationNumber: {
    type: String,
    unique: true,
    sparse: true
  },
  contextId: {
    type: String,
    unique: true,
    sparse: true,
    index: true
  },
  customerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  agentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  status: {
    type: String,
    enum: ['pending', 'active', 'closed', 'transferred', 'escalated'],
    default: 'pending'
  },
  priority: {
    type: String,
    enum: ['low', 'medium', 'high', 'urgent'],
    default: 'medium'
  },
  subject: {
    type: String,
    default: ''
  },
  tags: [{
    type: String
  }],
  recommendedTags: [{
    tag: String,
    confidence: Number,
    source: {
      type: String,
      enum: ['ai', 'manual', 'both']
    }
  }],
  channel: {
    type: String,
    enum: ['web', 'app', 'wechat', 'phone'],
    default: 'web'
  },
  ticketId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Ticket',
    index: true
  },
  ticketBinding: {
    isBound: {
      type: Boolean,
      default: false
    },
    boundAt: Date,
    boundBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    unboundAt: Date,
    unboundBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    bindingHistory: [{
      action: {
        type: String,
        enum: ['bind', 'unbind']
      },
      ticketId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Ticket'
      },
      performedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
      },
      performedAt: {
        type: Date,
        default: Date.now
      },
      reason: String
    }]
  },
  contextState: {
    isActive: {
      type: Boolean,
      default: true
    },
    lastActivityAt: Date,
    inactivityTimeout: {
      type: Number,
      default: 3600
    },
    autoClosedAt: Date
  },
  messageCount: {
    type: Number,
    default: 0
  },
  lastMessageAt: {
    type: Date,
    default: Date.now
  },
  lastMessage: {
    type: String,
    default: ''
  },
  lastMessageBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  lastMessageType: {
    type: String,
    enum: ['customer', 'agent', 'system']
  },
  unreadCount: {
    type: Number,
    default: 0
  },
  agentUnreadCount: {
    type: Number,
    default: 0
  },
  customerUnreadCount: {
    type: Number,
    default: 0
  },
  satisfaction: {
    score: Number,
    comment: String,
    submittedAt: Date,
    ipAddress: String,
    userAgent: String
  },
  sla: {
    firstResponseDeadline: Date,
    resolutionDeadline: Date,
    firstResponseAt: Date,
    resolvedAt: Date,
    isBreached: {
      type: Boolean,
      default: false
    },
    breachReason: String,
    actualFirstResponseTime: Number,
    actualResolutionTime: Number
  },
  transferHistory: [{
    fromAgent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    toAgent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    transferredAt: {
      type: Date,
      default: Date.now
    },
    reason: String,
    notes: String
  }],
  rating: {
    type: Number,
    min: 1,
    max: 5
  },
  metadata: {
    type: Object,
    default: {}
  },
  sessionInfo: {
    ipAddress: String,
    userAgent: String,
    device: String,
    browser: String,
    os: String,
    location: {
      country: String,
      city: String
    }
  },
  linkedContexts: [{
    contextId: {
      type: String,
      index: true
    },
    conversationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Conversation'
    },
    linkedAt: {
      type: Date,
      default: Date.now
    },
    linkReason: String,
    linkedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    }
  }],
  aiProcessing: {
    lastAnalyzedAt: Date,
    lastAnalysis: {
      intent: String,
      confidence: Number,
      sentiment: String,
      keywords: [String],
      categories: [String]
    }
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  },
  closedAt: {
    type: Date
  },
  closedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  closedReason: String
});

conversationSchema.index({ customerId: 1, createdAt: -1 });
conversationSchema.index({ agentId: 1, status: 1 });
conversationSchema.index({ status: 1, createdAt: -1 });
conversationSchema.index({ priority: 1, status: 1 });
conversationSchema.index({ ticketId: 1, status: 1 });
conversationSchema.index({ contextId: 1 });
conversationSchema.index({ 'ticketBinding.isBound': 1, 'ticketBinding.boundAt': -1 });
conversationSchema.index({ 'contextState.isActive': 1, 'contextState.lastActivityAt': -1 });

conversationSchema.pre('save', function(next) {
  this.updatedAt = Date.now();

  if (this.isNew && !this.contextId) {
    const timestamp = Date.now().toString(36).toUpperCase();
    const random = Math.random().toString(36).substring(2, 6).toUpperCase();
    this.contextId = `CTX-${timestamp}-${random}`;
  }

  if (this.ticketId && !this.ticketBinding?.isBound) {
    this.ticketBinding = {
      isBound: true,
      boundAt: new Date()
    };
  }

  next();
});

conversationSchema.methods.bindToTicket = async function(ticketId, binderId) {
  if (this.ticketBinding?.isBound && this.ticketId?.toString() === ticketId.toString()) {
    return {
      alreadyBound: true,
      conversationId: this._id,
      ticketId: this.ticketId
    };
  }

  if (this.ticketBinding?.isBound) {
    throw new Error(`Conversation already bound to ticket: ${this.ticketId}`);
  }

  this.ticketId = ticketId;
  this.ticketBinding = {
    isBound: true,
    boundAt: new Date(),
    boundBy: binderId,
    bindingHistory: [
      {
        action: 'bind',
        ticketId,
        performedBy: binderId,
        performedAt: new Date(),
        reason: 'Manual binding'
      }
    ]
  };

  await this.save();

  const Message = mongoose.model('Message');
  await Message.updateMany(
    { conversationId: this._id },
    { $set: { ticketId } }
  );

  return {
    alreadyBound: false,
    conversationId: this._id,
    ticketId,
    boundAt: this.ticketBinding.boundAt
  };
};

conversationSchema.methods.unbindFromTicket = async function(unbinderId, reason) {
  if (!this.ticketBinding?.isBound) {
    return {
      alreadyUnbound: true,
      conversationId: this._id
    };
  }

  const previousTicketId = this.ticketId;

  this.ticketBinding.isBound = false;
  this.ticketBinding.unboundAt = new Date();
  this.ticketBinding.unboundBy = unbinderId;

  if (!this.ticketBinding.bindingHistory) {
    this.ticketBinding.bindingHistory = [];
  }

  this.ticketBinding.bindingHistory.push({
    action: 'unbind',
    ticketId: this.ticketId,
    performedBy: unbinderId,
    performedAt: new Date(),
    reason: reason || 'Manual unbinding'
  });

  this.ticketId = undefined;

  await this.save();

  return {
    alreadyUnbound: false,
    conversationId: this._id,
    previousTicketId,
    unboundAt: this.ticketBinding.unboundAt
  };
};

conversationSchema.methods.linkContext = async function(targetContextId, linkReason, linkerId) {
  if (!this.linkedContexts) {
    this.linkedContexts = [];
  }

  const existingLink = this.linkedContexts.find(
    link => link.contextId === targetContextId
  );

  if (existingLink) {
    return {
      alreadyLinked: true,
      conversationId: this._id,
      linkedContextId: targetContextId
    };
  }

  const Conversation = mongoose.model('Conversation');
  const targetConversation = await Conversation.findOne({ contextId: targetContextId });

  if (!targetConversation) {
    throw new Error('Target context not found');
  }

  this.linkedContexts.push({
    contextId: targetContextId,
    conversationId: targetConversation._id,
    linkedAt: new Date(),
    linkReason,
    linkedBy: linkerId
  });

  await this.save();

  if (!targetConversation.linkedContexts) {
    targetConversation.linkedContexts = [];
  }

  targetConversation.linkedContexts.push({
    contextId: this.contextId,
    conversationId: this._id,
    linkedAt: new Date(),
    linkReason: linkReason ? `Reverse: ${linkReason}` : 'Reverse link',
    linkedBy: linkerId
  });

  await targetConversation.save();

  return {
    alreadyLinked: false,
    conversationId: this._id,
    contextId: this.contextId,
    linkedConversationId: targetConversation._id,
    linkedContextId: targetContextId,
    linkedAt: new Date()
  };
};

conversationSchema.methods.addMessage = async function(messageData) {
  this.messageCount += 1;
  this.lastMessageAt = new Date();
  this.lastMessage = messageData.content?.substring(0, 200) || '';
  this.lastMessageBy = messageData.senderId;
  this.lastMessageType = messageData.senderType;
  this.contextState.lastActivityAt = new Date();

  if (messageData.senderType === 'customer') {
    this.agentUnreadCount += 1;
    this.unreadCount += 1;
  } else if (messageData.senderType === 'agent') {
    this.customerUnreadCount += 1;
  }

  await this.save();
  return this;
};

conversationSchema.methods.markAsRead = async function(readerType) {
  if (readerType === 'agent') {
    this.agentUnreadCount = 0;
    this.unreadCount = 0;
  } else if (readerType === 'customer') {
    this.customerUnreadCount = 0;
  }
  await this.save();
  return this;
};

conversationSchema.methods.closeConversation = async function(closerId, reason) {
  this.status = 'closed';
  this.closedAt = new Date();
  this.closedBy = closerId;
  this.closedReason = reason || 'Manual closure';
  this.contextState.isActive = false;

  await this.save();

  return {
    conversationId: this._id,
    status: this.status,
    closedAt: this.closedAt
  };
};

conversationSchema.methods.reopenConversation = async function(reopenerId, reason) {
  if (this.status !== 'closed') {
    throw new Error('Only closed conversations can be reopened');
  }

  this.status = 'active';
  this.closedAt = undefined;
  this.closedBy = undefined;
  this.closedReason = undefined;
  this.contextState.isActive = true;

  await this.save();

  return {
    conversationId: this._id,
    status: this.status,
    reopenedAt: new Date()
  };
};

conversationSchema.methods.validateTicketBinding = async function(ticketId) {
  if (!this.ticketBinding?.isBound) {
    return {
      valid: false,
      reason: 'Conversation not bound to any ticket'
    };
  }

  if (this.ticketId?.toString() !== ticketId.toString()) {
    return {
      valid: false,
      reason: `Conversation bound to different ticket: ${this.ticketId}`
    };
  }

  const Ticket = mongoose.model('Ticket');
  const ticket = await Ticket.findById(ticketId);

  if (!ticket) {
    return {
      valid: false,
      reason: 'Ticket not found'
    };
  }

  if (ticket.contextId && ticket.contextId !== this.contextId) {
    return {
      valid: false,
      reason: `Ticket bound to different context: ${ticket.contextId}`
    };
  }

  return {
    valid: true,
    conversationId: this._id,
    ticketId: ticket._id,
    contextId: this.contextId
  };
};

conversationSchema.statics.findByContextId = async function(contextId) {
  return this.findOne({ contextId })
    .populate('customerId', 'name email role')
    .populate('agentId', 'name email role')
    .populate('ticketId', 'ticketNumber title status priority');
};

conversationSchema.statics.findByTicketId = async function(ticketId) {
  return this.findOne({ ticketId, 'ticketBinding.isBound': true })
    .populate('customerId', 'name email role')
    .populate('agentId', 'name email role');
};

conversationSchema.statics.getOrCreateContext = async function(customerId, options = {}) {
  const { agentId, subject, channel = 'web' } = options;

  const contextId = `CTX-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

  const conversation = new this({
    contextId,
    customerId,
    agentId,
    subject: subject || 'New conversation',
    channel,
    status: agentId ? 'active' : 'pending',
    contextState: {
      isActive: true,
      lastActivityAt: new Date()
    }
  });

  await conversation.save();

  return conversation;
};

module.exports = mongoose.model('Conversation', conversationSchema);