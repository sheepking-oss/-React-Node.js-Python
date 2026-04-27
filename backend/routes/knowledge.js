const express = require('express');
const router = express.Router();
const { param, query, body, validationResult } = require('express-validator');
const { authMiddleware, requireRole } = require('../middleware/auth');
const KnowledgeBase = require('../models/KnowledgeBase');
const aiService = require('../services/aiService');

router.use(authMiddleware);

router.get('/', [
  query('search').optional().isString(),
  query('category').optional().isString(),
  query('tags').optional().isString(),
  query('status').optional().isIn(['draft', 'published', 'archived']),
  query('difficulty').optional().isIn(['beginner', 'intermediate', 'advanced']),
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
      search, category, tags, status, difficulty,
      page = 1, limit = 20, sortBy = 'updatedAt', sortOrder = 'desc'
    } = req.query;

    const query = {};

    if (category) query.category = category;
    if (status) query.status = status;
    if (difficulty) query.difficulty = difficulty;
    if (tags) query.tags = { $in: tags.split(',') };

    if (search) {
      query.$text = { $search: search };
    }

    const sort = {};
    sort[sortBy] = sortOrder === 'desc' ? -1 : 1;
    if (search) {
      sort.score = { $meta: 'textScore' };
    }

    const projection = search ? { score: { $meta: 'textScore' } } : {};

    const articles = await KnowledgeBase.find(query, projection)
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
      .populate('authorId', 'name email')
      .populate('lastEditorId', 'name email');

    const total = await KnowledgeBase.countDocuments(query);

    res.json({
      articles,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Get knowledge articles error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.get('/search', [
  query('query').isString().notEmpty(),
  query('limit').optional().isInt({ min: 1, max: 50 })
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { query: searchQuery, limit = 10 } = req.query;

    let aiResults = null;
    try {
      aiResults = await aiService.searchKnowledge({
        query: searchQuery,
        userRole: req.user.role,
        limit: parseInt(limit)
      });
    } catch (aiError) {
      console.error('AI search error:', aiError);
    }

    const regex = new RegExp(searchQuery, 'i');
    const articles = await KnowledgeBase.find({
      status: 'published',
      $or: [
        { title: regex },
        { content: regex },
        { tags: regex },
        { keywords: regex }
      ]
    })
      .limit(parseInt(limit))
      .sort({ views: -1, helpfulCount: -1 });

    const results = articles.map(article => ({
      _id: article._id,
      title: article.title,
      summary: article.summary || article.content.substring(0, 200),
      category: article.category,
      tags: article.tags,
      views: article.views,
      helpfulCount: article.helpfulCount,
      difficulty: article.difficulty,
      estimatedReadTime: article.estimatedReadTime,
      score: aiResults?.find(r => r._id === article._id.toString())?.score || null,
      aiRecommended: !!aiResults?.find(r => r._id === article._id.toString())
    }));

    if (aiResults && aiResults.length > 0) {
      aiResults.forEach(aiResult => {
        const exists = results.find(r => r._id.toString() === aiResult._id);
        if (!exists) {
          results.push({
            ...aiResult,
            aiRecommended: true
          });
        }
      });
    }

    res.json({
      query: searchQuery,
      results,
      total: results.length
    });
  } catch (error) {
    console.error('Knowledge search error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.post('/recommend', [
  body('conversationId').optional().isMongoId(),
  body('message').optional().isString(),
  body('ticketId').optional().isMongoId(),
  body('limit').optional().isInt({ min: 1, max: 20 })
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { conversationId, message, ticketId, limit = 5 } = req.body;

    let recommendations = null;
    try {
      recommendations = await aiService.getKnowledgeRecommendations({
        conversationId,
        message,
        ticketId,
        limit: parseInt(limit)
      });
    } catch (aiError) {
      console.error('AI recommendation error:', aiError);
    }

    if (!recommendations || recommendations.length === 0) {
      const articles = await KnowledgeBase.find({ status: 'published' })
        .sort({ helpfulCount: -1, views: -1 })
        .limit(parseInt(limit));

      recommendations = articles.map(article => ({
        knowledgeId: article._id,
        title: article.title,
        summary: article.summary || article.content.substring(0, 150),
        category: article.category,
        tags: article.tags,
        confidence: 0.5,
        source: 'fallback',
        helpfulCount: article.helpfulCount,
        views: article.views
      }));
    }

    res.json({
      recommendations,
      source: recommendations[0]?.source === 'fallback' ? 'fallback' : 'ai'
    });
  } catch (error) {
    console.error('Get recommendations error:', error);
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

    const article = await KnowledgeBase.findById(req.params.id)
      .populate('authorId', 'name email')
      .populate('lastEditorId', 'name email')
      .populate('relatedArticles', 'title category tags');

    if (!article) {
      return res.status(404).json({ message: 'Knowledge article not found' });
    }

    if (article.status === 'draft' && req.user.role === 'customer') {
      return res.status(403).json({ message: 'Access denied' });
    }

    article.views = (article.views || 0) + 1;
    await article.save();

    res.json({ article });
  } catch (error) {
    console.error('Get knowledge article error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.post('/', [
  body('title').isString().notEmpty(),
  body('content').isString().notEmpty(),
  body('category').isString().notEmpty(),
  body('tags').optional().isArray(),
  body('status').optional().isIn(['draft', 'published'])
], requireRole('agent', 'admin'), async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const {
      title, content, summary, category, subCategory,
      tags, keywords, difficulty, estimatedReadTime,
      status = 'draft'
    } = req.body;

    const article = new KnowledgeBase({
      title,
      content,
      summary: summary || content.substring(0, 300),
      category,
      subCategory: subCategory || '',
      tags: tags || [],
      keywords: keywords || [],
      difficulty: difficulty || 'beginner',
      estimatedReadTime: estimatedReadTime || 5,
      status,
      authorId: req.user.userId,
      lastEditorId: req.user.userId,
      publishedAt: status === 'published' ? new Date() : null
    });

    await article.save();

    res.status(201).json({
      message: 'Knowledge article created successfully',
      article
    });
  } catch (error) {
    console.error('Create knowledge article error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.put('/:id', [
  param('id').isMongoId(),
  body('title').optional().isString().notEmpty(),
  body('content').optional().isString().notEmpty(),
  body('status').optional().isIn(['draft', 'published', 'archived'])
], requireRole('agent', 'admin'), async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const article = await KnowledgeBase.findById(req.params.id);

    if (!article) {
      return res.status(404).json({ message: 'Knowledge article not found' });
    }

    const updates = req.body;
    delete updates.authorId;
    delete updates.createdAt;

    updates.lastEditorId = req.user.userId;
    updates.version = (article.version || 1) + 1;

    if (updates.status === 'published' && article.status !== 'published') {
      updates.publishedAt = new Date();
    }

    const updatedArticle = await KnowledgeBase.findByIdAndUpdate(
      req.params.id,
      updates,
      { new: true }
    );

    res.json({
      message: 'Knowledge article updated successfully',
      article: updatedArticle
    });
  } catch (error) {
    console.error('Update knowledge article error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.post('/:id/feedback', [
  param('id').isMongoId(),
  body('helpful').isBoolean()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { helpful } = req.body;
    const article = await KnowledgeBase.findById(req.params.id);

    if (!article) {
      return res.status(404).json({ message: 'Knowledge article not found' });
    }

    if (helpful) {
      article.helpfulCount = (article.helpfulCount || 0) + 1;
    } else {
      article.notHelpfulCount = (article.notHelpfulCount || 0) + 1;
    }

    await article.save();

    res.json({
      message: 'Feedback recorded successfully',
      helpfulCount: article.helpfulCount,
      notHelpfulCount: article.notHelpfulCount
    });
  } catch (error) {
    console.error('Submit feedback error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.get('/categories/list', async (req, res) => {
  try {
    const categories = await KnowledgeBase.aggregate([
      { $match: { status: 'published' } },
      { $group: { _id: '$category', count: { $sum: 1 } } },
      { $project: { category: '$_id', count: 1, _id: 0 } },
      { $sort: { count: -1 } }
    ]);

    res.json({ categories });
  } catch (error) {
    console.error('Get categories error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

router.get('/tags/popular', [
  query('limit').optional().isInt({ min: 1, max: 100 })
], async (req, res) => {
  try {
    const { limit = 20 } = req.query;

    const tags = await KnowledgeBase.aggregate([
      { $match: { status: 'published' } },
      { $unwind: '$tags' },
      { $group: { _id: '$tags', count: { $sum: 1 } } },
      { $project: { tag: '$_id', count: 1, _id: 0 } },
      { $sort: { count: -1 } },
      { $limit: parseInt(limit) }
    ]);

    res.json({ tags });
  } catch (error) {
    console.error('Get popular tags error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

module.exports = router;