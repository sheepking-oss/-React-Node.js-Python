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

router.use(authMiddleware);

router.get('/', [
  query('status').optional().isString(),
  query('priority').optional().isString(),
  query('agentId').optional().isMongoId(),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 })
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { status, priority, agentId, page = 1, limit = 20 } = req.query;
    const query = {};

    if (status) query.status = status;
    if (priority) query.priority = priority;
    if (agentId) query.agentId = agentId;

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

router.post('/', [
  body('subject').optional().isString(),
  body('priority').optional().isIn(['low', 'medium', 'high', 'urgent'])
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { subject, priority, channel = 'web' } = req.body;

    const conversation = new Conversation({
      customerId: req.user.userId,
      subject: subject || 'New Conversation',
      priority: priority || 'medium',
      channel,
      status: 'pending'
    });

    await conversation.save();

    const systemMessage = new Message({
      conversationId: conversation._id,
      senderType: 'system',
      content: 'Conversation created. Waiting for an agent to join...',
      messageType: 'system'
    });
    await systemMessage.save();

    res.status(201).json({
      message: 'Conversation created successfully',
      conversation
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

    res.json({
      conversation,
      messages
    });
  } catch (error) {
    console.error('Get conversation error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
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
  body('content').isString().notEmpty()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { content, messageType = 'text' } = req.body;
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

    const message = new Message({
      conversationId: conversation._id,
      senderId: req.user.userId,
      senderType: req.user.role === 'agent' ? 'agent' : 'customer',
      content,
      messageType
    });

    await message.save();

    conversation.lastMessage = content;
    conversation.lastMessageAt = new Date();
    conversation.unreadCount = (conversation.unreadCount || 0) + 1;

    if (!conversation.sla.firstResponseAt && req.user.role === 'agent') {
      conversation.sla.firstResponseAt = new Date();
    }

    await conversation.save();

    let aiRecommendations = null;
    if (req.user.role === 'agent' && content.length > 10) {
      try {
        aiRecommendations = await aiService.getRecommendations({
          conversationId: conversation._id,
          message: content,
          conversationHistory: []
        });
      } catch (aiError) {
        console.error('AI recommendation error:', aiError);
      }
    }

    res.status(201).json({
      message: 'Message sent successfully',
      data: message,
      aiRecommendations
    });
  } catch (error) {
    console.error('Send message error:', error);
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

    conversation.ticketId = ticket._id;
    conversation.status = 'transferred';
    await conversation.save();

    res.status(201).json({
      message: 'Ticket created from conversation',
      ticket,
      conversation
    });
  } catch (error) {
    console.error('Convert to ticket error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.post('/:id/close', [
  param('id').isMongoId()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const conversation = await Conversation.findById(req.params.id);

    if (!conversation) {
      return res.status(404).json({ message: 'Conversation not found' });
    }

    conversation.status = 'closed';
    conversation.sla.resolvedAt = new Date();
    await conversation.save();

    const systemMessage = new Message({
      conversationId: conversation._id,
      senderType: 'system',
      content: 'This conversation has been closed.',
      messageType: 'system'
    });
    await systemMessage.save();

    res.json({
      message: 'Conversation closed successfully',
      conversation
    });
  } catch (error) {
    console.error('Close conversation error:', error);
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

module.exports = router;