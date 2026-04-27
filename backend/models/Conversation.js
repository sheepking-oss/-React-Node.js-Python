const mongoose = require('mongoose');

const conversationSchema = new mongoose.Schema({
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
    ref: 'Ticket'
  },
  lastMessageAt: {
    type: Date,
    default: Date.now
  },
  lastMessage: {
    type: String,
    default: ''
  },
  unreadCount: {
    type: Number,
    default: 0
  },
  satisfaction: {
    score: Number,
    comment: String,
    submittedAt: Date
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
    breachReason: String
  },
  metadata: {
    type: Object,
    default: {}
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

conversationSchema.index({ customerId: 1, createdAt: -1 });
conversationSchema.index({ agentId: 1, status: 1 });
conversationSchema.index({ status: 1, createdAt: -1 });
conversationSchema.index({ priority: 1, status: 1 });

module.exports = mongoose.model('Conversation', conversationSchema);