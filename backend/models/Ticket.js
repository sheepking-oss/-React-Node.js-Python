const mongoose = require('mongoose');

const ticketSchema = new mongoose.Schema({
  ticketNumber: {
    type: String,
    unique: true,
    required: true
  },
  title: {
    type: String,
    required: true
  },
  description: {
    type: String,
    required: true
  },
  contextId: {
    type: String,
    unique: true,
    sparse: true,
    index: true
  },
  conversationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Conversation',
    index: true
  },
  conversationBinding: {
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
      conversationId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Conversation'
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
  messageWritePolicy: {
    allowWriteAfterClose: {
      type: Boolean,
      default: false
    },
    maxMessagesAfterClose: {
      type: Number,
      default: 0
    },
    reopenOnCustomerReply: {
      type: Boolean,
      default: true
    },
    autoCloseAfterResolve: {
      type: Boolean,
      default: true
    },
    autoCloseDelayHours: {
      type: Number,
      default: 72
    }
  },
  customerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  assigneeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  groupId: {
    type: String
  },
  status: {
    type: String,
    enum: ['new', 'open', 'pending', 'solved', 'closed', 'on-hold', 'escalated'],
    default: 'new'
  },
  previousStatus: {
    type: String,
    enum: ['new', 'open', 'pending', 'solved', 'closed', 'on-hold', 'escalated']
  },
  priority: {
    type: String,
    enum: ['low', 'medium', 'high', 'urgent'],
    default: 'medium'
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
  category: {
    type: String,
    default: ''
  },
  subCategory: {
    type: String,
    default: ''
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
    actualResolutionTime: Number,
    actualFirstResponseTime: Number,
    slaLevel: {
      type: String,
      enum: ['standard', 'premium', 'urgent', 'custom'],
      default: 'standard'
    },
    firstResponseMinutes: {
      type: Number,
      description: '首响SLA时长（分钟）'
    },
    resolutionMinutes: {
      type: Number,
      description: '解决SLA时长（分钟）'
    },
    pausedTotalMinutes: {
      type: Number,
      default: 0,
      description: '累计暂停时长（分钟）'
    },
    lastPausedAt: {
      type: Date,
      description: '上次暂停时间'
    },
    reopenInfo: {
      reopenedFrom: String,
      reopenedAt: Date,
      reopenedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
      }
    }
  },
  satisfaction: {
    score: Number,
    comment: String,
    submittedAt: Date,
    ipAddress: String,
    userAgent: String,
    followUpRequired: {
      type: Boolean,
      default: false
    }
  },
  statusHistory: [{
    status: String,
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    changedAt: {
      type: Date,
      default: Date.now
    },
    reason: String,
    metadata: Object,
    notes: String
  }],
  assignmentHistory: [{
    assigneeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    assignedAt: {
      type: Date,
      default: Date.now
    },
    reason: String,
    notes: String
  }],
  attachments: [{
    filename: String,
    url: String,
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    uploadedAt: {
      type: Date,
      default: Date.now
    },
    size: Number,
    contentType: String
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
    recommendedAt: {
      type: Date,
      default: Date.now
    },
    helpful: Boolean,
    usedInResponse: {
      type: Boolean,
      default: false
    },
    linkedMessageId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Message'
    }
  }],
  linkedTickets: [{
    ticketId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ticket'
    },
    relationType: {
      type: String,
      enum: ['parent', 'child', 'related', 'duplicate', 'blocked_by', 'blocks']
    },
    linkedAt: {
      type: Date,
      default: Date.now
    },
    linkedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    notes: String
  }],
  customFields: {
    type: Object,
    default: {}
  },
  dueDate: {
    type: Date
  },
  estimatedResolutionTime: {
    type: Number
  },
  resolutionNotes: {
    type: String
  },
  rootCause: {
    type: String
  },
  internalNotes: [{
    content: String,
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    createdAt: {
      type: Date,
      default: Date.now
    },
    visibility: {
      type: String,
      enum: ['internal', 'team', 'private'],
      default: 'internal'
    }
  }],
  activityLog: [{
    action: String,
    description: String,
    actor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    actorType: {
      type: String,
      enum: ['user', 'system', 'ai']
    },
    performedAt: {
      type: Date,
      default: Date.now
    },
    metadata: Object
  }],
  messageStats: {
    totalMessages: {
      type: Number,
      default: 0
    },
    customerMessages: {
      type: Number,
      default: 0
    },
    agentMessages: {
      type: Number,
      default: 0
    },
    systemMessages: {
      type: Number,
      default: 0
    },
    lastMessageAt: Date,
    lastMessageBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    firstResponseTime: Number,
    averageResponseTime: Number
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
  closedReason: String,
  reopenedAt: Date,
  reopenedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  reopenCount: {
    type: Number,
    default: 0
  }
});

ticketSchema.index({ ticketNumber: 1 }, { unique: true });
ticketSchema.index({ customerId: 1, createdAt: -1 });
ticketSchema.index({ assigneeId: 1, status: 1 });
ticketSchema.index({ status: 1, priority: 1 });
ticketSchema.index({ createdAt: -1 });
ticketSchema.index({ 'sla.isBreached': 1, status: 1 });
ticketSchema.index({ contextId: 1 });
ticketSchema.index({ conversationId: 1 });
ticketSchema.index({ 'conversationBinding.isBound': 1, 'conversationBinding.boundAt': -1 });
ticketSchema.index({ closedAt: -1, status: 1 });

ticketSchema.pre('save', function(next) {
  this.updatedAt = Date.now();

  if (this.isNew && !this.contextId) {
    const timestamp = Date.now().toString(36).toUpperCase();
    const random = Math.random().toString(36).substring(2, 6).toUpperCase();
    this.contextId = `TKT-${timestamp}-${random}`;
  }

  if (this.conversationId && !this.conversationBinding?.isBound) {
    this.conversationBinding = {
      isBound: true,
      boundAt: new Date()
    };
  }

  if (this.isModified('status') && !this.isNew) {
    this.previousStatus = this.status;
  }

  next();
});

ticketSchema.methods.bindToConversation = async function(conversationId, binderId) {
  if (this.conversationBinding?.isBound && this.conversationId?.toString() === conversationId.toString()) {
    return {
      alreadyBound: true,
      ticketId: this._id,
      conversationId: this.conversationId
    };
  }

  if (this.conversationBinding?.isBound) {
    throw new Error(`Ticket already bound to conversation: ${this.conversationId}`);
  }

  const Conversation = mongoose.model('Conversation');
  const conversation = await Conversation.findById(conversationId);

  if (!conversation) {
    throw new Error('Conversation not found');
  }

  if (conversation.ticketBinding?.isBound && conversation.ticketId?.toString() !== this._id.toString()) {
    throw new Error(`Conversation already bound to different ticket: ${conversation.ticketId}`);
  }

  const sharedContextId = conversation.contextId || this.contextId;

  this.conversationId = conversationId;
  this.contextId = sharedContextId;
  this.conversationBinding = {
    isBound: true,
    boundAt: new Date(),
    boundBy: binderId,
    bindingHistory: [
      {
        action: 'bind',
        conversationId,
        performedBy: binderId,
        performedAt: new Date(),
        reason: 'Manual binding from ticket'
      }
    ]
  };

  await this.save();

  if (!conversation.ticketBinding?.isBound) {
    conversation.ticketId = this._id;
    conversation.contextId = sharedContextId;
    conversation.ticketBinding = {
      isBound: true,
      boundAt: new Date(),
      boundBy: binderId
    };
    await conversation.save();
  }

  const Message = mongoose.model('Message');
  await Message.updateMany(
    { conversationId },
    { $set: { ticketId: this._id, contextId: sharedContextId } }
  );

  this.addActivityLog('bind_conversation', `Bound to conversation ${conversationId}`, binderId, 'user');

  return {
    alreadyBound: false,
    ticketId: this._id,
    conversationId,
    contextId: sharedContextId,
    boundAt: this.conversationBinding.boundAt
  };
};

ticketSchema.methods.unbindFromConversation = async function(unbinderId, reason) {
  if (!this.conversationBinding?.isBound) {
    return {
      alreadyUnbound: true,
      ticketId: this._id
    };
  }

  const previousConversationId = this.conversationId;

  this.conversationBinding.isBound = false;
  this.conversationBinding.unboundAt = new Date();
  this.conversationBinding.unboundBy = unbinderId;

  if (!this.conversationBinding.bindingHistory) {
    this.conversationBinding.bindingHistory = [];
  }

  this.conversationBinding.bindingHistory.push({
    action: 'unbind',
    conversationId: this.conversationId,
    performedBy: unbinderId,
    performedAt: new Date(),
    reason: reason || 'Manual unbinding'
  });

  this.conversationId = undefined;

  await this.save();

  if (previousConversationId) {
    const Conversation = mongoose.model('Conversation');
    const conversation = await Conversation.findById(previousConversationId);

    if (conversation && conversation.ticketBinding?.isBound) {
      conversation.ticketBinding.isBound = false;
      conversation.ticketBinding.unboundAt = new Date();
      conversation.ticketBinding.unboundBy = unbinderId;
      conversation.ticketId = undefined;
      await conversation.save();
    }
  }

  this.addActivityLog('unbind_conversation', `Unbound from conversation ${previousConversationId}`, unbinderId, 'user');

  return {
    alreadyUnbound: false,
    ticketId: this._id,
    previousConversationId,
    unboundAt: this.conversationBinding.unboundAt
  };
};

ticketSchema.methods.canWriteMessage = function(senderType) {
  if (this.isClosedOrSolved()) {
    if (this.messageWritePolicy?.allowWriteAfterClose) {
      return {
        allowed: true,
        warning: 'TICKET_CLOSED',
        message: 'Writing to closed ticket is allowed per policy'
      };
    }

    if (senderType === 'customer' && this.messageWritePolicy?.reopenOnCustomerReply) {
      return {
        allowed: false,
        requiresReopen: true,
        message: 'Customer reply requires ticket to be reopened'
      };
    }

    return {
      allowed: false,
      reason: 'TICKET_CLOSED',
      message: `Cannot write to ${this.status} ticket`
    };
  }

  return {
    allowed: true,
    ticketStatus: this.status
  };
};

ticketSchema.methods.isClosedOrSolved = function() {
  return ['closed', 'solved'].includes(this.status);
};

ticketSchema.methods.reopenTicket = async function(reopenerId, reason) {
  if (!this.isClosedOrSolved()) {
    throw new Error(`Cannot reopen ticket with status: ${this.status}`);
  }

  const oldStatus = this.status;

  this.status = 'open';
  this.previousStatus = oldStatus;
  this.closedAt = undefined;
  this.closedBy = undefined;
  this.closedReason = undefined;
  this.reopenedAt = new Date();
  this.reopenedBy = reopenerId;
  this.reopenCount = (this.reopenCount || 0) + 1;

  this.statusHistory.push({
    status: 'open',
    changedBy: reopenerId,
    changedAt: new Date(),
    reason: reason || 'Reopened due to customer reply',
    metadata: {
      reopenedFrom: oldStatus,
      reopenReason: reason
    }
  });

  await this.save();

  if (this.conversationId) {
    const Conversation = mongoose.model('Conversation');
    await Conversation.findByIdAndUpdate(
      this.conversationId,
      {
        $set: {
          status: 'active',
          'contextState.isActive': true,
          'sla.resolvedAt': undefined
        }
      }
    );
  }

  this.addActivityLog('reopen_ticket', `Reopened ticket from ${oldStatus} to open`, reopenerId, 'user');

  return {
    ticketId: this._id,
    oldStatus,
    newStatus: 'open',
    reopenedBy: reopenerId,
    reopenedAt: this.reopenedAt,
    reason
  };
};

ticketSchema.methods.closeTicket = async function(closerId, reason, options = {}) {
  const { sendSurvey = true, notifyCustomer = true } = options;

  if (this.status === 'closed') {
    return {
      alreadyClosed: true,
      ticketId: this._id,
      status: this.status
    };
  }

  const oldStatus = this.status;

  this.status = 'closed';
  this.previousStatus = oldStatus;
  this.closedAt = new Date();
  this.closedBy = closerId;
  this.closedReason = reason || 'Manual closure';

  this.statusHistory.push({
    status: 'closed',
    changedBy: closerId,
    changedAt: new Date(),
    reason: reason || 'Manual closure',
    metadata: {
      closedFrom: oldStatus,
      sendSurvey,
      notifyCustomer
    }
  });

  if (this.conversationId) {
    const Conversation = mongoose.model('Conversation');
    const conversation = await Conversation.findById(this.conversationId);

    if (conversation) {
      conversation.status = 'closed';
      conversation.closedAt = new Date();
      conversation.closedBy = closerId;
      conversation.contextState.isActive = false;
      await conversation.save();
    }
  }

  await this.save();

  this.addActivityLog('close_ticket', `Closed ticket from ${oldStatus} to closed`, closerId, 'user');

  return {
    alreadyClosed: false,
    ticketId: this._id,
    oldStatus,
    newStatus: 'closed',
    closedBy: closerId,
    closedAt: this.closedAt,
    reason,
    sendSurvey,
    notifyCustomer
  };
};

ticketSchema.methods.addActivityLog = function(action, description, actor, actorType = 'user') {
  if (!this.activityLog) {
    this.activityLog = [];
  }

  this.activityLog.push({
    action,
    description,
    actor,
    actorType,
    performedAt: new Date()
  });

  return this.save();
};

ticketSchema.methods.updateMessageStats = async function() {
  const Message = mongoose.model('Message');

  const totalMessages = await Message.countDocuments({ ticketId: this._id });
  const customerMessages = await Message.countDocuments({ ticketId: this._id, senderType: 'customer' });
  const agentMessages = await Message.countDocuments({ ticketId: this._id, senderType: 'agent' });
  const systemMessages = await Message.countDocuments({ ticketId: this._id, senderType: 'system' });

  const lastMessage = await Message.findOne(
    { ticketId: this._id },
    { createdAt: 1, senderId: 1 },
    { sort: { createdAt: -1 } }
  );

  this.messageStats = {
    totalMessages,
    customerMessages,
    agentMessages,
    systemMessages,
    lastMessageAt: lastMessage?.createdAt,
    lastMessageBy: lastMessage?.senderId
  };

  await this.save();

  return this.messageStats;
};

ticketSchema.methods.validateContextBinding = async function(contextId) {
  if (!this.contextId) {
    return {
      valid: false,
      reason: 'Ticket has no contextId'
    };
  }

  if (this.contextId !== contextId) {
    return {
      valid: false,
      reason: `Ticket contextId mismatch: expected ${this.contextId}, got ${contextId}`
    };
  }

  if (this.conversationBinding?.isBound && this.conversationId) {
    const Conversation = mongoose.model('Conversation');
    const conversation = await Conversation.findById(this.conversationId);

    if (conversation && conversation.contextId && conversation.contextId !== contextId) {
      return {
        valid: false,
        reason: `Conversation contextId mismatch: ticket has ${this.contextId}, conversation has ${conversation.contextId}`
      };
    }
  }

  return {
    valid: true,
    ticketId: this._id,
    contextId: this.contextId
  };
};

ticketSchema.statics.findByContextId = async function(contextId) {
  return this.findOne({ contextId })
    .populate('customerId', 'name email role')
    .populate('assigneeId', 'name email role')
    .populate('conversationId', 'status contextId');
};

ticketSchema.statics.findByConversationId = async function(conversationId) {
  return this.findOne({
    conversationId,
    'conversationBinding.isBound': true
  })
    .populate('customerId', 'name email role')
    .populate('assigneeId', 'name email role');
};

ticketSchema.statics.createWithContext = async function(ticketData, conversationData) {
  const contextId = `CTX-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

  ticketData.contextId = contextId;

  if (conversationData) {
    conversationData.contextId = contextId;
  }

  const ticket = await this.create(ticketData);

  if (conversationData) {
    const Conversation = mongoose.model('Conversation');
    const conversation = await Conversation.create({
      ...conversationData,
      ticketId: ticket._id,
      ticketBinding: {
        isBound: true,
        boundAt: new Date()
      }
    });

    ticket.conversationId = conversation._id;
    ticket.conversationBinding = {
      isBound: true,
      boundAt: new Date()
    };
    await ticket.save();
  }

  return {
    ticket,
    contextId
  };
};

module.exports = mongoose.model('Ticket', ticketSchema);