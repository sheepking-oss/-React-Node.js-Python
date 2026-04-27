const express = require('express');
const router = express.Router();
const { query, validationResult } = require('express-validator');
const { authMiddleware, requireRole } = require('../middleware/auth');
const Ticket = require('../models/Ticket');
const Conversation = require('../models/Conversation');
const User = require('../models/User');
const KnowledgeBase = require('../models/KnowledgeBase');

router.use(authMiddleware);
router.use(requireRole('agent', 'admin'));

router.get('/overview', async (req, res) => {
  try {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const weekStart = new Date(todayStart.getTime() - 7 * 24 * 60 * 60 * 1000);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const [
      totalTickets,
      openTickets,
      pendingTickets,
      solvedTickets,
      closedTickets,
      breachedTickets,
      todayTickets,
      weekTickets,
      monthTickets,
      totalConversations,
      activeConversations,
      closedConversations,
      totalAgents,
      onlineAgents,
      knowledgeArticles,
      avgSatisfaction
    ] = await Promise.all([
      Ticket.countDocuments(),
      Ticket.countDocuments({ status: { $in: ['new', 'open'] } }),
      Ticket.countDocuments({ status: 'pending' }),
      Ticket.countDocuments({ status: 'solved' }),
      Ticket.countDocuments({ status: 'closed' }),
      Ticket.countDocuments({ 'sla.isBreached': true, status: { $ne: 'closed' } }),
      Ticket.countDocuments({ createdAt: { $gte: todayStart } }),
      Ticket.countDocuments({ createdAt: { $gte: weekStart } }),
      Ticket.countDocuments({ createdAt: { $gte: monthStart } }),
      Conversation.countDocuments(),
      Conversation.countDocuments({ status: { $in: ['pending', 'active'] } }),
      Conversation.countDocuments({ status: 'closed' }),
      User.countDocuments({ role: 'agent' }),
      User.countDocuments({ role: 'agent', status: 'online' }),
      KnowledgeBase.countDocuments({ status: 'published' }),
      Ticket.aggregate([
        { $match: { 'satisfaction.score': { $exists: true } } },
        { $group: { _id: null, avg: { $avg: '$satisfaction.score' } } }
      ])
    ]);

    const satisfactionScore = avgSatisfaction.length > 0 ? avgSatisfaction[0].avg : 0;

    const statusDistribution = await Ticket.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } },
      { $project: { status: '$_id', count: 1, _id: 0 } }
    ]);

    const priorityDistribution = await Ticket.aggregate([
      { $match: { status: { $ne: 'closed' } } },
      { $group: { _id: '$priority', count: { $sum: 1 } } },
      { $project: { priority: '$_id', count: 1, _id: 0 } }
    ]);

    res.json({
      overview: {
        totalTickets,
        openTickets,
        pendingTickets,
        solvedTickets,
        closedTickets,
        breachedTickets,
        todayTickets,
        weekTickets,
        monthTickets,
        totalConversations,
        activeConversations,
        closedConversations,
        totalAgents,
        onlineAgents,
        knowledgeArticles,
        satisfactionScore: Math.round(satisfactionScore * 10) / 10
      },
      statusDistribution,
      priorityDistribution
    });
  } catch (error) {
    console.error('Get overview stats error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.get('/tickets/trend', [
  query('period').optional().isIn(['day', 'week', 'month', 'year']),
  query('startDate').optional().isISO8601(),
  query('endDate').optional().isISO8601()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { period = 'week', startDate, endDate } = req.query;
    
    let dateFormat, groupFormat;
    switch (period) {
      case 'day':
        dateFormat = '%Y-%m-%d %H:00';
        groupFormat = {
          year: { $year: '$createdAt' },
          month: { $month: '$createdAt' },
          day: { $dayOfMonth: '$createdAt' },
          hour: { $hour: '$createdAt' }
        };
        break;
      case 'week':
      case 'month':
        dateFormat = '%Y-%m-%d';
        groupFormat = {
          year: { $year: '$createdAt' },
          month: { $month: '$createdAt' },
          day: { $dayOfMonth: '$createdAt' }
        };
        break;
      case 'year':
        dateFormat = '%Y-%m';
        groupFormat = {
          year: { $year: '$createdAt' },
          month: { $month: '$createdAt' }
        };
        break;
    }

    const match = {};
    if (startDate) match.createdAt = { $gte: new Date(startDate) };
    if (endDate) {
      match.createdAt = match.createdAt || {};
      match.createdAt.$lte = new Date(endDate);
    }

    const trends = await Ticket.aggregate([
      { $match: match },
      {
        $group: {
          _id: groupFormat,
          total: { $sum: 1 },
          solved: {
            $sum: {
              $cond: [{ $in: ['$status', ['solved', 'closed']] }, 1, 0]
            }
          },
          breached: {
            $sum: {
              $cond: ['$sla.isBreached', 1, 0]
            }
          }
        }
      },
      { $sort: { '_id.year': 1, '_id.month': 1, '_id.day': 1, '_id.hour': 1 } }
    ]);

    const formattedTrends = trends.map(item => {
      let dateStr;
      if (period === 'day') {
        dateStr = `${item._id.year}-${String(item._id.month).padStart(2, '0')}-${String(item._id.day).padStart(2, '0')} ${String(item._id.hour).padStart(2, '0')}:00`;
      } else if (period === 'year') {
        dateStr = `${item._id.year}-${String(item._id.month).padStart(2, '0')}`;
      } else {
        dateStr = `${item._id.year}-${String(item._id.month).padStart(2, '0')}-${String(item._id.day).padStart(2, '0')}`;
      }

      return {
        date: dateStr,
        total: item.total,
        solved: item.solved,
        breached: item.breached,
        resolutionRate: item.total > 0 ? Math.round((item.solved / item.total) * 100) : 0
      };
    });

    res.json({
      period,
      trends: formattedTrends
    });
  } catch (error) {
    console.error('Get ticket trends error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.get('/agents/performance', [
  query('startDate').optional().isISO8601(),
  query('endDate').optional().isISO8601()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { startDate, endDate } = req.query;

    const ticketMatch = { assigneeId: { $exists: true } };
    const conversationMatch = { agentId: { $exists: true } };

    if (startDate) {
      ticketMatch.createdAt = { $gte: new Date(startDate) };
      conversationMatch.createdAt = { $gte: new Date(startDate) };
    }
    if (endDate) {
      ticketMatch.createdAt = ticketMatch.createdAt || {};
      ticketMatch.createdAt.$lte = new Date(endDate);
      conversationMatch.createdAt = conversationMatch.createdAt || {};
      conversationMatch.createdAt.$lte = new Date(endDate);
    }

    const ticketStats = await Ticket.aggregate([
      { $match: ticketMatch },
      {
        $group: {
          _id: '$assigneeId',
          totalTickets: { $sum: 1 },
          solvedTickets: {
            $sum: {
              $cond: [{ $in: ['$status', ['solved', 'closed']] }, 1, 0]
            }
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
          avgFirstResponseTime: {
            $avg: {
              $cond: [
                { $and: ['$sla.firstResponseAt', '$createdAt'] },
                { $subtract: ['$sla.firstResponseAt', '$createdAt'] },
                null
              ]
            }
          },
          breachedTickets: {
            $sum: { $cond: ['$sla.isBreached', 1, 0] }
          },
          avgSatisfaction: {
            $avg: '$satisfaction.score'
          }
        }
      }
    ]);

    const conversationStats = await Conversation.aggregate([
      { $match: conversationMatch },
      {
        $group: {
          _id: '$agentId',
          totalConversations: { $sum: 1 },
          avgConversationDuration: {
            $avg: {
              $cond: [
                { $and: ['$sla.resolvedAt', '$createdAt'] },
                { $subtract: ['$sla.resolvedAt', '$createdAt'] },
                null
              ]
            }
          }
        }
      }
    ]);

    const agents = await User.find({ role: 'agent' }).select('name email status skills currentLoad');

    const agentPerformance = agents.map(agent => {
      const ticket = ticketStats.find(t => t._id.toString() === agent._id.toString()) || {};
      const conversation = conversationStats.find(c => c._id.toString() === agent._id.toString()) || {};

      return {
        id: agent._id,
        name: agent.name,
        email: agent.email,
        status: agent.status,
        skills: agent.skills,
        currentLoad: agent.currentLoad || 0,
        totalTickets: ticket.totalTickets || 0,
        solvedTickets: ticket.solvedTickets || 0,
        resolutionRate: ticket.totalTickets > 0 
          ? Math.round((ticket.solvedTickets / ticket.totalTickets) * 100) 
          : 0,
        avgFirstResponseTime: ticket.avgFirstResponseTime 
          ? Math.round(ticket.avgFirstResponseTime / 60000) 
          : null,
        avgResolutionTime: ticket.avgResolutionTime 
          ? Math.round(ticket.avgResolutionTime / 60000) 
          : null,
        breachedTickets: ticket.breachedTickets || 0,
        breachRate: ticket.totalTickets > 0 
          ? Math.round((ticket.breachedTickets / ticket.totalTickets) * 100) 
          : 0,
        avgSatisfaction: ticket.avgSatisfaction ? Math.round(ticket.avgSatisfaction * 10) / 10 : null,
        totalConversations: conversation.totalConversations || 0,
        avgConversationDuration: conversation.avgConversationDuration 
          ? Math.round(conversation.avgConversationDuration / 60000) 
          : null
      };
    }).sort((a, b) => b.totalTickets - a.totalTickets);

    res.json({
      agentPerformance,
      period: { startDate, endDate }
    });
  } catch (error) {
    console.error('Get agent performance error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.get('/satisfaction/trend', [
  query('period').optional().isIn(['day', 'week', 'month', 'year']),
  query('startDate').optional().isISO8601(),
  query('endDate').optional().isISO8601()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { period = 'week', startDate, endDate } = req.query;

    const match = {
      'satisfaction.score': { $exists: true },
      'satisfaction.submittedAt': { $exists: true }
    };

    if (startDate) {
      match['satisfaction.submittedAt'] = { $gte: new Date(startDate) };
    }
    if (endDate) {
      match['satisfaction.submittedAt'] = match['satisfaction.submittedAt'] || {};
      match['satisfaction.submittedAt'].$lte = new Date(endDate);
    }

    let groupFormat;
    switch (period) {
      case 'day':
        groupFormat = {
          year: { $year: '$satisfaction.submittedAt' },
          month: { $month: '$satisfaction.submittedAt' },
          day: { $dayOfMonth: '$satisfaction.submittedAt' },
          hour: { $hour: '$satisfaction.submittedAt' }
        };
        break;
      case 'week':
      case 'month':
        groupFormat = {
          year: { $year: '$satisfaction.submittedAt' },
          month: { $month: '$satisfaction.submittedAt' },
          day: { $dayOfMonth: '$satisfaction.submittedAt' }
        };
        break;
      case 'year':
        groupFormat = {
          year: { $year: '$satisfaction.submittedAt' },
          month: { $month: '$satisfaction.submittedAt' }
        };
        break;
    }

    const trends = await Ticket.aggregate([
      { $match: match },
      {
        $group: {
          _id: groupFormat,
          avgScore: { $avg: '$satisfaction.score' },
          totalResponses: { $sum: 1 },
          score1: { $sum: { $cond: [{ $eq: ['$satisfaction.score', 1] }, 1, 0] } },
          score2: { $sum: { $cond: [{ $eq: ['$satisfaction.score', 2] }, 1, 0] } },
          score3: { $sum: { $cond: [{ $eq: ['$satisfaction.score', 3] }, 1, 0] } },
          score4: { $sum: { $cond: [{ $eq: ['$satisfaction.score', 4] }, 1, 0] } },
          score5: { $sum: { $cond: [{ $eq: ['$satisfaction.score', 5] }, 1, 0] } }
        }
      },
      { $sort: { '_id.year': 1, '_id.month': 1, '_id.day': 1, '_id.hour': 1 } }
    ]);

    const formattedTrends = trends.map(item => {
      let dateStr;
      if (period === 'day') {
        dateStr = `${item._id.year}-${String(item._id.month).padStart(2, '0')}-${String(item._id.day).padStart(2, '0')} ${String(item._id.hour).padStart(2, '0')}:00`;
      } else if (period === 'year') {
        dateStr = `${item._id.year}-${String(item._id.month).padStart(2, '0')}`;
      } else {
        dateStr = `${item._id.year}-${String(item._id.month).padStart(2, '0')}-${String(item._id.day).padStart(2, '0')}`;
      }

      return {
        date: dateStr,
        avgScore: Math.round(item.avgScore * 10) / 10,
        totalResponses: item.totalResponses,
        distribution: {
          1: item.score1,
          2: item.score2,
          3: item.score3,
          4: item.score4,
          5: item.score5
        }
      };
    });

    const overallStats = await Ticket.aggregate([
      { $match: { 'satisfaction.score': { $exists: true } } },
      {
        $group: {
          _id: null,
          overallAvg: { $avg: '$satisfaction.score' },
          totalResponses: { $sum: 1 },
          positiveResponses: {
            $sum: {
              $cond: [{ $gte: ['$satisfaction.score', 4] }, 1, 0]
            }
          }
        }
      }
    ]);

    res.json({
      period,
      trends: formattedTrends,
      overall: {
        avgScore: overallStats[0] ? Math.round(overallStats[0].overallAvg * 10) / 10 : 0,
        totalResponses: overallStats[0]?.totalResponses || 0,
        positiveRate: overallStats[0] && overallStats[0].totalResponses > 0
          ? Math.round((overallStats[0].positiveResponses / overallStats[0].totalResponses) * 100)
          : 0
      }
    });
  } catch (error) {
    console.error('Get satisfaction trend error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.get('/knowledge/stats', async (req, res) => {
  try {
    const [
      totalArticles,
      publishedArticles,
      draftArticles,
      archivedArticles,
      categoryStats,
      topViewed,
      topHelpful
    ] = await Promise.all([
      KnowledgeBase.countDocuments(),
      KnowledgeBase.countDocuments({ status: 'published' }),
      KnowledgeBase.countDocuments({ status: 'draft' }),
      KnowledgeBase.countDocuments({ status: 'archived' }),
      KnowledgeBase.aggregate([
        { $match: { status: 'published' } },
        { $group: { _id: '$category', count: { $sum: 1 } } },
        { $project: { category: '$_id', count: 1, _id: 0 } },
        { $sort: { count: -1 } }
      ]),
      KnowledgeBase.find({ status: 'published' })
        .sort({ views: -1 })
        .limit(10)
        .select('title views category'),
      KnowledgeBase.find({ status: 'published' })
        .sort({ helpfulCount: -1 })
        .limit(10)
        .select('title helpfulCount views category')
    ]);

    const totalViews = await KnowledgeBase.aggregate([
      { $match: { status: 'published' } },
      { $group: { _id: null, total: { $sum: '$views' } } }
    ]);

    const totalHelpful = await KnowledgeBase.aggregate([
      { $match: { status: 'published' } },
      { $group: { _id: null, total: { $sum: '$helpfulCount' } } }
    ]);

    res.json({
      articles: {
        total: totalArticles,
        published: publishedArticles,
        draft: draftArticles,
        archived: archivedArticles
      },
      engagement: {
        totalViews: totalViews[0]?.total || 0,
        totalHelpful: totalHelpful[0]?.total || 0,
        avgViewsPerArticle: publishedArticles > 0 
          ? Math.round((totalViews[0]?.total || 0) / publishedArticles) 
          : 0
      },
      categoryStats,
      topViewed,
      topHelpful
    });
  } catch (error) {
    console.error('Get knowledge stats error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

module.exports = router;