const express = require('express');
const router = express.Router();
const { param, query, body, validationResult } = require('express-validator');
const { authMiddleware, requireRole } = require('../middleware/auth');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const Ticket = require('../models/Ticket');
const User = require('../models/User');
const messageService = require('../services/messageService');
const aiService = require('../services/aiService');
const ticketService = require('../services/ticketService');
const ticketAccessControlService = require('../services/ticketAccessControlService');

router.use(authMiddleware);

router.get('/', [
  query('status').optional().isString(),
  query('priority').optional().isString(),
  query('agentId').optional().isMongoId(),
  query('contextId').optional().isString(),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 })
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { status, priority, agentId, contextId, page = 1, limit = 20 } = req.query;
    const query = {};

    if (status) query.status = status;
    if (priority) query.priority = priority;
    if (agentId) query.agentId = agentId;
    if (contextId) query.contextId = contextId;

    if (req.user.role === 'customer') {
      query.customerId = req.user.userId;
    }

    const conversations = await Conversation.find(query)
      .sort({ lastMessageAt: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
      .populate('customerId', 'name email')
      .populate('agentId', 'name email');

    const total = await Conversation.countDocuments(query);

    res.json({
      conversations,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Get conversations error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.get('/by-context/:contextId', [
  param('contextId').isString().notEmpty()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { contextId } = req.params;

    const conversation = await Conversation.findByContextId(contextId);

    if (!conversation) {
      return res.status(404).json({ message: 'Conversation not found for this context' });
    }

    if (req.user.role === 'customer' &&
        conversation.customerId._id.toString() !== req.user.userId) {
      return res.status(403).json({ message: 'Access denied' });
    }

    const messages = await Message.findByContextId(contextId);

    res.json({
      conversation,
      messages,
      contextId
    });
  } catch (error) {
    console.error('Get conversation by context error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.post('/', [
  body('subject').optional().isString(),
  body('priority').optional().isIn(['low', 'medium', 'high', 'urgent']),
  body('contextId').optional().isString()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { subject, priority, channel = 'web', contextId } = req.body;

    const conversationData = {
      customerId: req.user.userId,
      subject: subject || 'New Conversation',
      priority: priority || 'medium',
      channel,
      status: 'pending'
    };

    if (contextId) {
      conversationData.contextId = contextId;
    }

    const conversation = new Conversation(conversationData);
    await conversation.save();

    const systemMessage = new Message({
      conversationId: conversation._id,
      contextId: conversation.contextId,
      senderType: 'system',
      content: 'Conversation created. Waiting for an agent to join...',
      messageType: 'system'
    });
    await systemMessage.save();

    res.status(201).json({
      message: 'Conversation created successfully',
      conversation,
      contextId: conversation.contextId
    });
  } catch (error) {
    console.error('Create conversation error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.get('/:id', [
  param('id').isMongoId()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const conversation = await Conversation.findById(req.params.id)
      .populate('customerId', 'name email')
      .populate('agentId', 'name email')
      .populate('ticketId');

    if (!conversation) {
      return res.status(404).json({ message: 'Conversation not found' });
    }

    if (req.user.role === 'customer' &&
        conversation.customerId._id.toString() !== req.user.userId) {
      return res.status(403).json({ message: 'Access denied' });
    }

    if (req.user.role === 'agent' &&
        conversation.agentId &&
        conversation.agentId._id.toString() !== req.user.userId &&
        conversation.status !== 'pending') {
      return res.status(403).json({ message: 'Access denied' });
    }

    const messages = await Message.find({ conversationId: req.params.id })
      .sort({ createdAt: 1 })
      .populate('senderId', 'name email');

    let ticketAccessInfo = null;
    if (conversation.ticketId) {
      const ticket = await Ticket.findById(conversation.ticketId);
      if (ticket) {
        ticketAccessInfo = {
          status: ticket.status,
          canWrite: ticket.canWriteMessage(
            req.user.role === 'agent' ? 'agent' : 'customer'
          ),
          isClosed: ticket.isClosedOrSolved(),
          messageWritePolicy: ticket.messageWritePolicy
        };
      }
    }

    res.json({
      conversation,
      messages,
      ticketAccessInfo,
      contextId: conversation.contextId
    });
  } catch (error) {
    console.error('Get conversation error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.post('/:id/bind-ticket', [
  param('id').isMongoId(),
  body('ticketId').isMongoId()
], requireRole('agent', 'admin'), async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { ticketId } = req.body;
    const conversation = await Conversation.findById(req.params.id);

    if (!conversation) {
      return res.status(404).json({ message: 'Conversation not found' });
    }

    const ticket = await Ticket.findById(ticketId);
    if (!ticket) {
      return res.status(404).json({ message: 'Ticket not found' });
    }

    const bindResult = await conversation.bindToTicket(ticketId, req.user.userId);

    res.json({
      message: 'Conversation bound to ticket successfully',
      bindResult,
      conversation,
      ticket
    });
  } catch (error) {
    console.error('Bind conversation to ticket error:', error);
    res.status(400).json({ message: error.message });
  }
});

router.post('/:id/unbind-ticket', [
  param('id').isMongoId(),
  body('reason').optional().isString()
], requireRole('agent', 'admin'), async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { reason } = req.body;
    const conversation = await Conversation.findById(req.params.id);

    if (!conversation) {
      return res.status(404).json({ message: 'Conversation not found' });
    }

    const unbindResult = await conversation.unbindFromTicket(req.user.userId, reason);

    res.json({
      message: 'Conversation unbound from ticket successfully',
      unbindResult,
      conversation
    });
  } catch (error) {
    console.error('Unbind conversation from ticket error:', error);
    res.status(400).json({ message: error.message });
  }
});

router.post('/:id/assign', [
  param('id').isMongoId(),
  body('agentId').isMongoId()
], requireRole('agent', 'admin'), async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { agentId } = req.body;
    const conversation = await Conversation.findById(req.params.id);

    if (!conversation) {
      return res.status(404).json({ message: 'Conversation not found' });
    }

    const agent = await User.findById(agentId);
    if (!agent || agent.role !== 'agent') {
      return res.status(400).json({ message: 'Invalid agent' });
    }

    conversation.agentId = agentId;
    conversation.status = 'active';
    conversation.sla.firstResponseDeadline = new Date(Date.now() + 30 * 60 * 1000);
    conversation.sla.resolutionDeadline = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await conversation.save();

    const systemMessage = new Message({
      conversationId: conversation._id,
      contextId: conversation.contextId,
      ticketId: conversation.ticketId,
      senderType: 'system',
      content: `Agent ${agent.name} has joined the conversation.`,
      messageType: 'system'
    });
    await systemMessage.save();

    res.json({
      message: 'Agent assigned successfully',
      conversation
    });
  } catch (error) {
    console.error('Assign agent error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.post('/:id/messages', [
  param('id').isMongoId(),
  body('content').isString().notEmpty(),
  body('reopenIfClosed').optional().isBoolean()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { content, messageType = 'text', metadata = {}, reopenIfClosed = false } = req.body;
    const conversation = await Conversation.findById(req.params.id);

    if (!conversation) {
      return res.status(404).json({ message: 'Conversation not found' });
    }

    if (req.user.role === 'customer' &&
        conversation.customerId.toString() !== req.user.userId) {
      return res.status(403).json({ message: 'Access denied' });
    }

    if (req.user.role === 'agent' &&
        conversation.agentId &&
        conversation.agentId.toString() !== req.user.userId) {
      return res.status(403).json({ message: 'Access denied' });
    }

    const senderType = req.user.role === 'agent' ? 'agent' : 'customer';

    let result;
    try {
      if (reopenIfClosed && conversation.ticketId) {
        result = await messageService.createMessageWithReopenOption(
          conversation._id,
          req.user.userId,
          senderType,
          content,
          messageType,
          metadata
        );
      } else {
        result = await messageService.sendMessageWithAI(
          conversation,
          { content, messageType, metadata },
          { userId: req.user.userId, role: req.user.role }
        );
      }
    } catch (sendError) {
      let errorData = { message: 'Failed to send message' };

      try {
        errorData = JSON.parse(sendError.message);
      } catch (e) {
        errorData = { message: sendError.message };
      }

      if (errorData.type === 'TICKET_REQUIRES_REOPEN') {
        return res.status(400).json({
          error: 'TICKET_REQUIRES_REOPEN',
          message: errorData.message,
          ticketId: errorData.ticketId,
          ticketStatus: errorData.ticketStatus,
          reopenAllowed: errorData.details?.reopenAllowed,
          canUseReopenOption: true
        });
      } else if (errorData.type === 'TICKET_CLOSED') {
        return res.status(403).json({
          error: 'TICKET_CLOSED',
          message: errorData.message,
          ticketId: errorData.ticketId,
          ticketStatus: errorData.ticketStatus,
          closedAt: errorData.closedAt
        });
      } else if (errorData.message === 'Cannot send message to closed conversation') {
        return res.status(403).json({
          error: 'CONVERSATION_CLOSED',
          message: 'This conversation has been closed'
        });
      }

      throw sendError;
    }

    res.status(201).json({
      message: 'Message sent successfully',
      data: result.message,
      contextId: result.contextId,
      ticketWriteCheck: result.ticketWriteCheck,
      aiRecommendations: result.aiRecommendations,
      ticketReopened: result.ticketWriteCheck?.warning === 'TICKET_CLOSED'
    });
  } catch (error) {
    console.error('Send message error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.post('/:id/reopen-and-send', [
  param('id').isMongoId(),
  body('content').isString().notEmpty()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { content, messageType = 'text', metadata = {} } = req.body;
    const conversation = await Conversation.findById(req.params.id);

    if (!conversation) {
      return res.status(404).json({ message: 'Conversation not found' });
    }

    if (!conversation.ticketId) {
      return res.status(400).json({ message: 'Conversation not linked to a ticket' });
    }

    if (req.user.role === 'customer' &&
        conversation.customerId.toString() !== req.user.userId) {
      return res.status(403).json({ message: 'Access denied' });
    }

    const ticket = await Ticket.findById(conversation.ticketId);
    if (!ticket) {
      return res.status(404).json({ message: 'Ticket not found' });
    }

    if (!ticket.isClosedOrSolved()) {
      return res.status(400).json({ message: 'Ticket is not closed or solved' });
    }

    const senderType = req.user.role === 'agent' ? 'agent' : 'customer';
    const result = await messageService.createMessageWithReopenOption(
      conversation._id,
      req.user.userId,
      senderType,
      content,
      messageType,
      metadata
    );

    res.status(201).json({
      message: 'Ticket reopened and message sent successfully',
      data: result.message,
      contextId: result.contextId,
      ticketWriteCheck: result.ticketWriteCheck,
      ticketReopened: true,
      reopenInfo: {
        ticketId: conversation.ticketId,
        oldStatus: ticket.previousStatus || ticket.status,
        newStatus: 'open'
      }
    });
  } catch (error) {
    console.error('Reopen and send error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.post('/:id/convert-to-ticket', [
  param('id').isMongoId(),
  body('title').isString().notEmpty()
], requireRole('agent', 'admin'), async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { title, description, priority, tags } = req.body;
    const conversation = await Conversation.findById(req.params.id);

    if (!conversation) {
      return res.status(404).json({ message: 'Conversation not found' });
    }

    if (conversation.ticketBinding?.isBound) {
      return res.status(400).json({
        message: 'Conversation already bound to a ticket',
        existingTicketId: conversation.ticketId
      });
    }

    const ticket = await ticketService.createFromConversation(
      conversation,
      {
        title,
        description: description || conversation.subject,
        priority: priority || conversation.priority,
        tags: tags || conversation.tags
      },
      req.user.userId
    );

    const bindResult = await conversation.bindToTicket(ticket._id, req.user.userId);

    conversation.status = 'transferred';
    await conversation.save();

    const systemMessage = new Message({
      conversationId: conversation._id,
      contextId: conversation.contextId,
      ticketId: ticket._id,
      senderType: 'system',
      content: `This conversation has been converted to ticket #${ticket.ticketNumber}.`,
      messageType: 'system',
      metadata: {
        ticketId: ticket._id,
        ticketNumber: ticket.ticketNumber,
        action: 'convert_to_ticket'
      }
    });
    await systemMessage.save();

    res.status(201).json({
      message: 'Ticket created from conversation',
      ticket,
      conversation,
      bindResult,
      contextId: conversation.contextId
    });
  } catch (error) {
    console.error('Convert to ticket error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.post('/:id/close', [
  param('id').isMongoId(),
  body('reason').optional().isString()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { reason } = req.body;
    const conversation = await Conversation.findById(req.params.id);

    if (!conversation) {
      return res.status(404).json({ message: 'Conversation not found' });
    }

    const closeResult = await conversation.closeConversation(req.user.userId, reason);

    const systemMessage = new Message({
      conversationId: conversation._id,
      contextId: conversation.contextId,
      ticketId: conversation.ticketId,
      senderType: 'system',
      content: 'This conversation has been closed.',
      messageType: 'system',
      metadata: {
        closedBy: req.user.userId,
        closedAt: closeResult.closedAt,
        reason
      }
    });
    await systemMessage.save();

    res.json({
      message: 'Conversation closed successfully',
      conversation,
      closeResult
    });
  } catch (error) {
    console.error('Close conversation error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.post('/:id/reopen', [
  param('id').isMongoId(),
  body('reason').optional().isString()
], requireRole('agent', 'admin'), async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { reason } = req.body;
    const conversation = await Conversation.findById(req.params.id);

    if (!conversation) {
      return res.status(404).json({ message: 'Conversation not found' });
    }

    if (conversation.status !== 'closed') {
      return res.status(400).json({
        message: 'Only closed conversations can be reopened',
        currentStatus: conversation.status
      });
    }

    const reopenResult = await conversation.reopenConversation(req.user.userId, reason);

    const systemMessage = new Message({
      conversationId: conversation._id,
      contextId: conversation.contextId,
      ticketId: conversation.ticketId,
      senderType: 'system',
      content: 'This conversation has been reopened.',
      messageType: 'system',
      metadata: {
        reopenedBy: req.user.userId,
        reopenedAt: reopenResult.reopenedAt,
        reason
      }
    });
    await systemMessage.save();

    res.json({
      message: 'Conversation reopened successfully',
      conversation,
      reopenResult
    });
  } catch (error) {
    console.error('Reopen conversation error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.post('/:id/satisfaction', [
  param('id').isMongoId(),
  body('score').isInt({ min: 1, max: 5 }),
  body('comment').optional().isString()
], requireRole('customer'), async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { score, comment } = req.body;
    const conversation = await Conversation.findById(req.params.id);

    if (!conversation) {
      return res.status(404).json({ message: 'Conversation not found' });
    }

    if (conversation.customerId.toString() !== req.user.userId) {
      return res.status(403).json({ message: 'Access denied' });
    }

    conversation.satisfaction = {
      score,
      comment,
      submittedAt: new Date()
    };

    await conversation.save();

    if (conversation.ticketId) {
      await Ticket.findByIdAndUpdate(
        conversation.ticketId,
        {
          'satisfaction.score': score,
          'satisfaction.comment': comment,
          'satisfaction.submittedAt': new Date()
        }
      );
    }

    res.json({
      message: 'Satisfaction submitted successfully',
      satisfaction: conversation.satisfaction
    });
  } catch (error) {
    console.error('Submit satisfaction error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.get('/:id/validate-binding', [
  param('id').isMongoId(),
  query('ticketId').optional().isMongoId(),
  query('contextId').optional().isString()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { ticketId, contextId } = req.query;

    const validation = await messageService.validateMessageBinding(
      req.params.id,
      ticketId,
      contextId
    );

    res.json({
      validation,
      conversationId: req.params.id
    });
  } catch (error) {
    console.error('Validate binding error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

module.exports = router;