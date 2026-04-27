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
  conversationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Conversation'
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
    actualResolutionTime: Number
  },
  satisfaction: {
    score: Number,
    comment: String,
    submittedAt: Date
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
    metadata: Object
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
    reason: String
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
    }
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
    }
  }],
  customFields: {
    type: Object,
    default: {}
  },
  dueDate: {
    type: Date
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
  }
});

ticketSchema.index({ ticketNumber: 1 }, { unique: true });
ticketSchema.index({ customerId: 1, createdAt: -1 });
ticketSchema.index({ assigneeId: 1, status: 1 });
ticketSchema.index({ status: 1, priority: 1 });
ticketSchema.index({ createdAt: -1 });
ticketSchema.index({ 'sla.isBreached': 1, status: 1 });

ticketSchema.pre('save', function(next) {
  this.updatedAt = Date.now();
  next();
});

module.exports = mongoose.model('Ticket', ticketSchema);