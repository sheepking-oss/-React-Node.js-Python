const axios = require('axios');
const KnowledgeBase = require('../models/KnowledgeBase');

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://localhost:5001';

class AIService {
  async analyzeTicket(ticket) {
    try {
      const response = await axios.post(`${AI_SERVICE_URL}/api/analyze/ticket`, {
        title: ticket.title,
        description: ticket.description,
        tags: ticket.tags || [],
        category: ticket.category
      });

      return response.data;
    } catch (error) {
      console.error('AI analyze ticket error:', error.message);
      return this.generateFallbackAnalysis(ticket);
    }
  }

  generateFallbackAnalysis(ticket) {
    const keywords = {
      urgent: ['urgent', '紧急', '立刻', '马上', 'critical', 'emergency', 'down', '停机', '无法使用'],
      payment: ['payment', '支付', '付款', '退款', 'refund', '账单', 'invoice'],
      technical: ['error', '错误', 'bug', '崩溃', 'crash', '登录', 'login', '连接', 'connection'],
      account: ['account', '账户', '密码', 'password', '注册', 'register', '用户', 'user']
    };

    const content = `${ticket.title} ${ticket.description}`.toLowerCase();
    const recommendedTags = [];

    if (content.includes('支付') || content.includes('付款') || content.includes('payment')) {
      recommendedTags.push({ tag: '支付问题', confidence: 0.75, source: 'fallback' });
    }
    if (content.includes('登录') || content.includes('密码') || content.includes('login') || content.includes('password')) {
      recommendedTags.push({ tag: '账户问题', confidence: 0.75, source: 'fallback' });
    }
    if (content.includes('错误') || content.includes('崩溃') || content.includes('error') || content.includes('crash')) {
      recommendedTags.push({ tag: '技术问题', confidence: 0.7, source: 'fallback' });
    }

    let priority = 'medium';
    for (const keyword of keywords.urgent) {
      if (content.includes(keyword.toLowerCase())) {
        priority = 'high';
        break;
      }
    }

    let category = 'general';
    if (content.includes('支付') || content.includes('付款')) category = 'billing';
    else if (content.includes('登录') || content.includes('账户')) category = 'account';
    else if (content.includes('错误') || content.includes('技术')) category = 'technical';

    return {
      tags: recommendedTags,
      priority,
      category,
      confidence: 0.6,
      source: 'fallback'
    };
  }

  async getRecommendations({ conversationId, message, conversationHistory = [] }) {
    try {
      const response = await axios.post(`${AI_SERVICE_URL}/api/recommendations`, {
        conversationId,
        message,
        conversationHistory
      });

      return response.data;
    } catch (error) {
      console.error('AI recommendations error:', error.message);
      return this.generateFallbackRecommendations(message);
    }
  }

  async generateFallbackRecommendations(message) {
    const keywords = {
      '退款': ['退款', 'refund', '退货', '取消订单'],
      '登录': ['登录', 'login', '密码', 'password', '忘记密码'],
      '支付': ['支付', '付款', 'payment', '账单', 'invoice'],
      '技术支持': ['技术', '技术支持', 'bug', '错误', 'error', '崩溃', 'crash'],
      '账户设置': ['账户', '设置', 'profile', '个人资料', '修改信息']
    };

    const lowerMessage = message.toLowerCase();
    const matchedTags = [];

    for (const [tag, words] of Object.entries(keywords)) {
      for (const word of words) {
        if (lowerMessage.includes(word)) {
          matchedTags.push({ tag, confidence: 0.7, source: 'fallback' });
          break;
        }
      }
    }

    const articles = await KnowledgeBase.find({
      status: 'published',
      $or: matchedTags.map(t => ({ tags: t.tag }))
    }).limit(5);

    const recommendedArticles = articles.map(article => ({
      knowledgeId: article._id,
      title: article.title,
      summary: article.summary || article.content.substring(0, 150),
      category: article.category,
      tags: article.tags,
      confidence: 0.6,
      source: 'fallback'
    }));

    return {
      tags: matchedTags.length > 0 ? matchedTags : [{ tag: '一般咨询', confidence: 0.5, source: 'fallback' }],
      articles: recommendedArticles,
      suggestedResponses: this.generateSuggestedResponses(message),
      source: 'fallback'
    };
  }

  generateSuggestedResponses(message) {
    const lowerMessage = message.toLowerCase();
    
    if (lowerMessage.includes('退款') || lowerMessage.includes('refund')) {
      return [
        '您好，关于退款问题，我可以帮您处理。请问您的订单号是多少？',
        '根据我们的退款政策，通常在3-5个工作日内处理完成。',
        '您可以在订单详情页申请退款，需要我为您指导具体操作吗？'
      ];
    }
    
    if (lowerMessage.includes('登录') || lowerMessage.includes('密码') || lowerMessage.includes('login') || lowerMessage.includes('password')) {
      return [
        '您好，登录问题很常见。您是否尝试过重置密码？',
        '请检查您的邮箱或手机号是否正确输入，注意区分大小写。',
        '如果您忘记了密码，可以点击登录页面的"忘记密码"链接进行重置。'
      ];
    }
    
    if (lowerMessage.includes('支付') || lowerMessage.includes('付款') || lowerMessage.includes('payment')) {
      return [
        '您好，支付遇到问题了吗？请告诉我具体的错误提示或情况。',
        '我们支持多种支付方式，包括支付宝、微信和银行卡。',
        '如果支付失败，请检查您的支付账户余额或网络连接。'
      ];
    }

    return [
      '您好，感谢您的咨询。请问有什么我可以帮助您的？',
      '请您详细描述一下您遇到的问题，我会尽力为您解答。',
      '请问这个问题是最近出现的，还是一直存在呢？'
    ];
  }

  async searchKnowledge({ query, userRole, limit = 10 }) {
    try {
      const response = await axios.post(`${AI_SERVICE_URL}/api/knowledge/search`, {
        query,
        userRole,
        limit
      });

      return response.data.results;
    } catch (error) {
      console.error('AI knowledge search error:', error.message);
      return [];
    }
  }

  async getKnowledgeRecommendations({ conversationId, message, ticketId, limit = 5 }) {
    try {
      const response = await axios.post(`${AI_SERVICE_URL}/api/knowledge/recommendations`, {
        conversationId,
        message,
        ticketId,
        limit
      });

      return response.data.recommendations;
    } catch (error) {
      console.error('AI knowledge recommendations error:', error.message);
      return [];
    }
  }

  async classifyProblem(text) {
    try {
      const response = await axios.post(`${AI_SERVICE_URL}/api/classify`, {
        text
      });

      return response.data;
    } catch (error) {
      console.error('AI classify error:', error.message);
      return this.fallbackClassify(text);
    }
  }

  fallbackClassify(text) {
    const lowerText = text.toLowerCase();
    
    const categories = {
      'technical': ['错误', 'bug', '崩溃', '登录', '连接', '加载', 'error', 'crash', 'login', 'connect'],
      'billing': ['支付', '退款', '账单', '发票', '付款', 'payment', 'refund', 'bill', 'invoice'],
      'account': ['账户', '密码', '注册', '个人资料', '设置', 'account', 'password', 'register', 'profile'],
      'product': ['产品', '功能', '使用', '说明', 'product', 'feature', 'usage', 'guide'],
      'general': ['咨询', '问题', '帮助', 'support', 'question', 'help']
    };

    for (const [category, keywords] of Object.entries(categories)) {
      for (const keyword of keywords) {
        if (lowerText.includes(keyword)) {
          return {
            category,
            confidence: 0.6,
            source: 'fallback'
          };
        }
      }
    }

    return {
      category: 'general',
      confidence: 0.5,
      source: 'fallback'
    };
  }
}

module.exports = new AIService();