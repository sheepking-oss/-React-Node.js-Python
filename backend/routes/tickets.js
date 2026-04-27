const express = require('express');
const router = express.Router();
const { param, query, body, validationResult } = require('express-validator');
const { authMiddleware, requireRole } = require('../middleware/auth');
const Ticket = require('../models/Ticket');
const Conversation = require('../models/Conversation');
const User = require('../models/User');
const KnowledgeBase = require('../models/KnowledgeBase');
const ticketService = require('../services/ticketService');
const aiService = require('../services/aiService');
const stateMachine = require('../services/stateMachine');

router.use(authMiddleware);

router.get('/', [
  query('status').optional().isString(),
  query('priority').optional().isString(),
  query('assigneeId').optional().isMongoId(),
  query('customerId').optional().isMongoId(),
  query('tags').optional().isString(),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('sortBy').optional().isString(),
  query('sortOrder').optional().isIn(['asc', 'desc'])
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { 
      status, priority, assigneeId, customerId, tags,
      page = 1, limit = 20, sortBy = 'createdAt', sortOrder = 'desc'
    } = req.query;

    const query = {};

    if (status) query.status = status;
    if (priority) query.priority = priority;
    if (assigneeId) query.assigneeId = assigneeId;
    if (customerId) query.customerId = customerId;
    if (tags) query.tags = { $in: tags.split(',') };

    if (req.user.role === 'customer') {
      query.customerId = req.user.userId;
    }

    const sort = {};
    sort[sortBy] = sortOrder === 'desc' ? -1 : 1;

    const tickets = await Ticket.find(query)
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
      .populate('customerId', 'name email')
      .populate('assigneeId', 'name email')
      .populate('statusHistory.changedBy', 'name email');

    const total = await Ticket.countDocuments(query);

    res.json({
      tickets,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Get tickets error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.post('/', [
  body('title').isString().notEmpty(),
  body('description').isString().notEmpty(),
  body('priority').optional().isIn(['low', 'medium', 'high', 'urgent']),
  body('tags').optional().isArray()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { title, description, priority, tags, category, subCategory } = req.body;

    const ticket = await ticketService.createTicket({
      title,
      description,
      priority: priority || 'medium',
      tags: tags || [],
      category: category || '',
      subCategory: subCategory || '',
      customerId: req.user.role === 'customer' ? req.user.userId : null,
      requesterId: req.user.userId
    });

    let aiRecommendations = null;
    try {
      aiRecommendations = await aiService.analyzeTicket(ticket);
      if (aiRecommendations) {
        if (aiRecommendations.tags) {
          ticket.recommendedTags = aiRecommendations.tags;
        }
        if (aiRecommendations.category) {
          ticket.category = aiRecommendations.category;
        }
        if (aiRecommendations.priority) {
          ticket.priority = aiRecommendations.priority;
        }
        await ticket.save();
      }
    } catch (aiError) {
      console.error('AI analysis error:', aiError);
    }

    res.status(201).json({
      message: 'Ticket created successfully',
      ticket,
      aiRecommendations
    });
  } catch (error) {
    console.error('Create ticket error:', error);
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

    const ticket = await Ticket.findById(req.params.id)
      .populate('customerId', 'name email')
      .populate('assigneeId', 'name email')
      .populate('conversationId')
      .populate('statusHistory.changedBy', 'name email')
      .populate('assignmentHistory.assigneeId', 'name email')
      .populate('assignmentHistory.assignedBy', 'name email')
      .populate('linkedKnowledge.knowledgeId');

    if (!ticket) {
      return res.status(404).json({ message: 'Ticket not found' });
    }

    if (req.user.role === 'customer' && 
        ticket.customerId._id.toString() !== req.user.userId) {
      return res.status(403).json({ message: 'Access denied' });
    }

    res.json({ ticket });
  } catch (error) {
    console.error('Get ticket error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.put('/:id/status', [
  param('id').isMongoId(),
  body('status').isIn(['new', 'open', 'pending', 'solved', 'closed', 'on-hold', 'escalated']),
  body('reason').optional().isString()
], requireRole('agent', 'admin'), async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { status, reason } = req.body;
    const ticket = await Ticket.findById(req.params.id);

    if (!ticket) {
      return res.status(404).json({ message: 'Ticket not found' });
    }

    const currentStatus = ticket.status;
    const isValidTransition = stateMachine.isValidTransition(currentStatus, status);

    if (!isValidTransition) {
      return res.status(400).json({
        message: `Invalid status transition: ${currentStatus} -> ${status}`,
        validTransitions: stateMachine.getValidTransitions(currentStatus)
      });
    }

    const result = await stateMachine.transitionState(
      ticket,
      status,
      req.user.userId,
      reason
    );

    if (status === 'closed' && ticket.conversationId) {
      await Conversation.findByIdAndUpdate(
        ticket.conversationId,
        { status: 'closed' }
      );
    }

    res.json({
      message: 'Status updated successfully',
      ticket: result.ticket
    });
  } catch (error) {
    console.error('Update status error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.post('/:id/assign', [
  param('id').isMongoId(),
  body('assigneeId').isMongoId(),
  body('reason').optional().isString()
], requireRole('agent', 'admin'), async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { assigneeId, reason } = req.body;
    const ticket = await Ticket.findById(req.params.id);

    if (!ticket) {
      return res.status(404).json({ message: 'Ticket not found' });
    }

    const agent = await User.findById(assigneeId);
    if (!agent || agent.role !== 'agent') {
      return res.status(400).json({ message: 'Invalid agent' });
    }

    const previousAssignee = ticket.assigneeId;

    ticket.assigneeId = assigneeId;
    ticket.assignmentHistory.push({
      assigneeId,
      assignedBy: req.user.userId,
      assignedAt: new Date(),
      reason: reason || 'Manual assignment'
    });

    if (ticket.status === 'new') {
      ticket.status = 'open';
      ticket.statusHistory.push({
        status: 'open',
        changedBy: req.user.userId,
        changedAt: new Date(),
        reason: 'Assigned to agent'
      });
    }

    await ticket.save();

    if (previousAssignee && previousAssignee.toString() !== assigneeId) {
      const previousAgent = await User.findById(previousAssignee);
      if (previousAgent) {
        previousAgent.currentLoad = Math.max(0, previousAgent.currentLoad - 1);
        await previousAgent.save();
      }
    }

    agent.currentLoad = (agent.currentLoad || 0) + 1;
    await agent.save();

    res.json({
      message: 'Ticket assigned successfully',
      ticket
    });
  } catch (error) {
    console.error('Assign ticket error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.post('/:id/reassign', [
  param('id').isMongoId(),
  body('newAssigneeId').isMongoId(),
  body('reason').isString().notEmpty()
], requireRole('agent', 'admin'), async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { newAssigneeId, reason } = req.body;
    const ticket = await Ticket.findById(req.params.id);

    if (!ticket) {
      return res.status(404).json({ message: 'Ticket not found' });
    }

    const newAgent = await User.findById(newAssigneeId);
    if (!newAgent || newAgent.role !== 'agent') {
      return res.status(400).json({ message: 'Invalid agent' });
    }

    const currentAssignee = ticket.assigneeId;
    if (currentAssignee && currentAssignee.toString() === newAssigneeId) {
      return res.status(400).json({ message: 'Ticket is already assigned to this agent' });
    }

    ticket.assignmentHistory.push({
      assigneeId: newAssigneeId,
      assignedBy: req.user.userId,
      assignedAt: new Date(),
      reason
    });

    ticket.assigneeId = newAssigneeId;

    if (ticket.status === 'solved') {
      ticket.status = 'open';
      ticket.statusHistory.push({
        status: 'open',
        changedBy: req.user.userId,
        changedAt: new Date(),
        reason: 'Reassigned to another agent'
      });
    }

    await ticket.save();

    if (currentAssignee) {
      const oldAgent = await User.findById(currentAssignee);
      if (oldAgent) {
        oldAgent.currentLoad = Math.max(0, oldAgent.currentLoad - 1);
        await oldAgent.save();
      }
    }

    newAgent.currentLoad = (newAgent.currentLoad || 0) + 1;
    await newAgent.save();

    res.json({
      message: 'Ticket reassigned successfully',
      ticket
    });
  } catch (error) {
    console.error('Reassign ticket error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.post('/:id/escalate', [
  param('id').isMongoId(),
  body('reason').isString().notEmpty(),
  body('targetGroup').optional().isString()
], requireRole('agent', 'admin'), async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { reason, targetGroup } = req.body;
    const ticket = await Ticket.findById(req.params.id);

    if (!ticket) {
      return res.status(404).json({ message: 'Ticket not found' });
    }

    ticket.status = 'escalated';
    ticket.priority = 'urgent';
    ticket.groupId = targetGroup || ticket.groupId;

    ticket.statusHistory.push({
      status: 'escalated',
      changedBy: req.user.userId,
      changedAt: new Date(),
      reason
    });

    await ticket.save();

    res.json({
      message: 'Ticket escalated successfully',
      ticket
    });
  } catch (error) {
    console.error('Escalate ticket error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.post('/:id/link-knowledge', [
  param('id').isMongoId(),
  body('knowledgeId').isMongoId(),
  body('helpful').optional().isBoolean()
], requireRole('agent', 'admin'), async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { knowledgeId, helpful } = req.body;
    const ticket = await Ticket.findById(req.params.id);

    if (!ticket) {
      return res.status(404).json({ message: 'Ticket not found' });
    }

    const knowledge = await KnowledgeBase.findById(knowledgeId);
    if (!knowledge) {
      return res.status(404).json({ message: 'Knowledge article not found' });
    }

    const existingLink = ticket.linkedKnowledge.find(
      link => link.knowledgeId.toString() === knowledgeId
    );

    if (existingLink) {
      if (helpful !== undefined) {
        existingLink.helpful = helpful;
      }
    } else {
      ticket.linkedKnowledge.push({
        knowledgeId,
        recommendedBy: 'agent',
        recommendedAt: new Date(),
        helpful: helpful !== undefined ? helpful : null
      });

      knowledge.usedInTickets = (knowledge.usedInTickets || 0) + 1;
      await knowledge.save();
    }

    await ticket.save();

    res.json({
      message: 'Knowledge linked successfully',
      ticket
    });
  } catch (error) {
    console.error('Link knowledge error:', error);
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
    const ticket = await Ticket.findById(req.params.id);

    if (!ticket) {
      return res.status(404).json({ message: 'Ticket not found' });
    }

    if (ticket.customerId.toString() !== req.user.userId) {
      return res.status(403).json({ message: 'Access denied' });
    }

    if (ticket.status !== 'solved' && ticket.status !== 'closed') {
      return res.status(400).json({
        message: 'Can only submit satisfaction for solved or closed tickets'
      });
    }

    ticket.satisfaction = {
      score,
      comment,
      submittedAt: new Date()
    };

    await ticket.save();

    res.json({
      message: 'Satisfaction submitted successfully',
      satisfaction: ticket.satisfaction
    });
  } catch (error) {
    console.error('Submit satisfaction error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.get('/:id/history', [
  param('id').isMongoId()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const ticket = await Ticket.findById(req.params.id)
      .populate('statusHistory.changedBy', 'name email')
      .populate('assignmentHistory.assigneeId', 'name email')
      .populate('assignmentHistory.assignedBy', 'name email');

    if (!ticket) {
      return res.status(404).json({ message: 'Ticket not found' });
    }

    const history = [
      ...ticket.statusHistory.map(item => ({
        type: 'status',
        status: item.status,
        changedBy: item.changedBy,
        changedAt: item.changedAt,
        reason: item.reason
      })),
      ...ticket.assignmentHistory.map(item => ({
        type: 'assignment',
        assignee: item.assigneeId,
        assignedBy: item.assignedBy,
        assignedAt: item.assignedAt,
        reason: item.reason
      }))
    ].sort((a, b) => new Date(a.changedAt || a.assignedAt) - new Date(b.changedAt || b.assignedAt));

    res.json({ history });
  } catch (error) {
    console.error('Get history error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

module.exports = router;