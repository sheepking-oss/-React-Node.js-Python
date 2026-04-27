const express = require('express');
const router = express.Router();
const { param, query, body, validationResult } = require('express-validator');
const { authMiddleware, requireRole } = require('../middleware/auth');
const User = require('../models/User');
const Ticket = require('../models/Ticket');
const Conversation = require('../models/Conversation');

router.use(authMiddleware);
router.use(requireRole('agent', 'admin'));

router.get('/', [
  query('status').optional().isIn(['online', 'offline', 'busy']),
  query('skills').optional().isString(),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 })
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { status, skills, page = 1, limit = 20 } = req.query;

    const query = { role: 'agent' };
    if (status) query.status = status;
    if (skills) query.skills = { $in: skills.split(',') };

    const agents = await User.find(query)
      .select('-password')
      .sort({ currentLoad: 1, status: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit));

    const total = await User.countDocuments(query);

    const agentIds = agents.map(a => a._id);

    const [activeTickets, activeConversations] = await Promise.all([
      Ticket.countDocuments({
        assigneeId: { $in: agentIds },
        status: { $in: ['new', 'open', 'pending'] }
      }),
      Conversation.countDocuments({
        agentId: { $in: agentIds },
        status: { $in: ['pending', 'active'] }
      })
    ]);

    res.json({
      agents,
      summary: {
        total,
        activeTickets,
        activeConversations
      },
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Get agents error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.get('/available', [
  query('skill').optional().isString()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { skill } = req.query;

    const query = {
      role: 'agent',
      status: 'online'
    };

    if (skill) {
      query.skills = skill;
    }

    const agents = await User.find(query)
      .select('-password')
      .sort({ currentLoad: 1 });

    const availableAgents = agents.map(agent => ({
      ...agent.toObject(),
      availabilityScore: Math.max(0, 10 - agent.currentLoad)
    }));

    res.json({
      agents: availableAgents,
      count: availableAgents.length
    });
  } catch (error) {
    console.error('Get available agents error:', error);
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

    const agent = await User.findById(req.params.id).select('-password');

    if (!agent || agent.role !== 'agent') {
      return res.status(404).json({ message: 'Agent not found' });
    }

    const [tickets, conversations] = await Promise.all([
      Ticket.find({ assigneeId: agent._id })
        .sort({ createdAt: -1 })
        .limit(20),
      Conversation.find({ agentId: agent._id })
        .sort({ lastMessageAt: -1 })
        .limit(20)
    ]);

    const stats = await Ticket.aggregate([
      { $match: { assigneeId: agent._id } },
      {
        $group: {
          _id: null,
          totalTickets: { $sum: 1 },
          solvedTickets: {
            $sum: {
              $cond: [{ $in: ['$status', ['solved', 'closed']] }, 1, 0]
            }
          },
          breachedTickets: {
            $sum: { $cond: ['$sla.isBreached', 1, 0] }
          },
          avgResolutionTime: {
            $avg: {
              $cond: [
                { $and: ['$sla.resolvedAt', '$sla.firstResponseAt'] },
                { $subtract: ['$sla.resolvedAt', '$sla.firstResponseAt'] },
                null
              ]
            }
          },
          avgSatisfaction: {
            $avg: '$satisfaction.score'
          }
        }
      }
    ]);

    res.json({
      agent,
      recentTickets: tickets,
      recentConversations: conversations,
      stats: stats[0] ? {
        totalTickets: stats[0].totalTickets,
        solvedTickets: stats[0].solvedTickets,
        resolutionRate: stats[0].totalTickets > 0 
          ? Math.round((stats[0].solvedTickets / stats[0].totalTickets) * 100) 
          : 0,
        breachedTickets: stats[0].breachedTickets,
        breachRate: stats[0].totalTickets > 0 
          ? Math.round((stats[0].breachedTickets / stats[0].totalTickets) * 100) 
          : 0,
        avgResolutionTime: stats[0].avgResolutionTime 
          ? Math.round(stats[0].avgResolutionTime / 60000) 
          : null,
        avgSatisfaction: stats[0].avgSatisfaction ? Math.round(stats[0].avgSatisfaction * 10) / 10 : null
      } : null
    });
  } catch (error) {
    console.error('Get agent details error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.put('/:id/status', [
  param('id').isMongoId(),
  body('status').isIn(['online', 'offline', 'busy']),
  body('reason').optional().isString()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    if (req.user.userId !== req.params.id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Access denied' });
    }

    const { status } = req.body;
    const agent = await User.findById(req.params.id);

    if (!agent || agent.role !== 'agent') {
      return res.status(404).json({ message: 'Agent not found' });
    }

    agent.status = status;
    await agent.save();

    res.json({
      message: 'Agent status updated successfully',
      agent: {
        id: agent._id,
        name: agent.name,
        status: agent.status
      }
    });
  } catch (error) {
    console.error('Update agent status error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.put('/:id/skills', [
  param('id').isMongoId(),
  body('skills').isArray()
], requireRole('admin'), async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { skills } = req.body;
    const agent = await User.findById(req.params.id);

    if (!agent || agent.role !== 'agent') {
      return res.status(404).json({ message: 'Agent not found' });
    }

    agent.skills = skills;
    await agent.save();

    res.json({
      message: 'Agent skills updated successfully',
      agent: {
        id: agent._id,
        name: agent.name,
        skills: agent.skills
      }
    });
  } catch (error) {
    console.error('Update agent skills error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.get('/:id/tickets', [
  param('id').isMongoId(),
  query('status').optional().isString(),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 })
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { status, page = 1, limit = 20 } = req.query;

    const query = { assigneeId: req.params.id };
    if (status) query.status = status;

    const tickets = await Ticket.find(query)
      .sort({ priority: -1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
      .populate('customerId', 'name email');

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
    console.error('Get agent tickets error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

module.exports = router;