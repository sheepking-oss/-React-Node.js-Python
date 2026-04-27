from flask import Flask, request, jsonify
from flask_cors import CORS
import os
import sys

sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from services.classifier import TextClassifier
from services.tag_recommender import TagRecommender
from services.knowledge_searcher import KnowledgeSearcher

app = Flask(__name__)
CORS(app)

classifier = TextClassifier()
tag_recommender = TagRecommender()
knowledge_searcher = KnowledgeSearcher()

sample_knowledge = [
    {
        'id': 'kb-001',
        'title': '如何重置账户密码',
        'content': '如果您忘记了密码，可以通过以下步骤重置：1. 点击登录页面的"忘记密码"链接；2. 输入您注册时使用的邮箱地址；3. 查收重置密码邮件，点击邮件中的链接；4. 设置新密码并确认。',
        'summary': '通过邮箱快速重置您的账户密码',
        'tags': ['密码', '账户', '登录', '忘记密码'],
        'keywords': ['重置密码', '忘记密码', '修改密码'],
        'category': 'account',
        'status': 'published',
        'views': 156,
        'helpfulCount': 42,
        'difficulty': 'beginner'
    },
    {
        'id': 'kb-002',
        'title': '支付失败常见原因及解决方法',
        'content': '支付失败可能有以下原因：1. 余额不足：请检查支付账户余额；2. 网络问题：请检查网络连接后重试；3. 银行卡限额：请联系银行确认限额；4. 支付密码错误：请确认密码后重试。',
        'summary': '了解支付失败的常见原因及解决方案',
        'tags': ['支付', '付款', '支付失败', '订单'],
        'keywords': ['支付失败', '无法支付', '付款问题'],
        'category': 'billing',
        'status': 'published',
        'views': 234,
        'helpfulCount': 67,
        'difficulty': 'beginner'
    },
    {
        'id': 'kb-003',
        'title': '申请退款流程说明',
        'content': '退款申请流程：1. 进入订单详情页；2. 点击"申请退款"按钮；3. 选择退款原因并填写说明；4. 提交申请等待审核；5. 审核通过后，款项将在3-5个工作日内原路退回。',
        'summary': '详细的退款申请流程指南',
        'tags': ['退款', '退货', '订单', '售后'],
        'keywords': ['申请退款', '退款流程', '退货退款'],
        'category': 'billing',
        'status': 'published',
        'views': 189,
        'helpfulCount': 51,
        'difficulty': 'intermediate'
    },
    {
        'id': 'kb-004',
        'title': '页面加载慢或无法访问的解决方法',
        'content': '如果页面加载慢或无法访问，请尝试：1. 清除浏览器缓存和Cookie；2. 尝试使用其他浏览器；3. 检查网络连接；4. 关闭VPN或代理；5. 尝试使用手机流量访问。如问题持续，请联系客服。',
        'summary': '解决页面加载和访问问题的常用方法',
        'tags': ['页面', '加载', '访问', '技术问题', '卡顿'],
        'keywords': ['页面加载慢', '无法访问', '卡顿', '技术问题'],
        'category': 'technical',
        'status': 'published',
        'views': 312,
        'helpfulCount': 89,
        'difficulty': 'intermediate'
    },
    {
        'id': 'kb-005',
        'title': '如何开具发票',
        'content': '开具发票步骤：1. 进入订单列表；2. 选择需要开票的订单；3. 点击"申请发票"；4. 填写发票信息（抬头、税号等）；5. 选择发票类型（电子发票/纸质发票）；6. 提交申请，电子发票将在1-3个工作日内发送至您的邮箱。',
        'summary': '申请发票的详细步骤说明',
        'tags': ['发票', '报销', '财务', '税号'],
        'keywords': ['开具发票', '申请发票', '电子发票'],
        'category': 'billing',
        'status': 'published',
        'views': 145,
        'helpfulCount': 38,
        'difficulty': 'beginner'
    }
]

for item in sample_knowledge:
    knowledge_searcher.add_knowledge(item)

@app.route('/health', methods=['GET'])
def health_check():
    return jsonify({'status': 'ok', 'service': 'ai-service'})

@app.route('/api/analyze/ticket', methods=['POST'])
def analyze_ticket():
    try:
        data = request.get_json()
        title = data.get('title', '')
        description = data.get('description', '')
        tags = data.get('tags', [])

        combined_text = f"{title} {description}"

        category_result = classifier.classify(combined_text)
        priority_result = classifier.predict_priority(combined_text)
        tag_recommendations = tag_recommender.recommend_tags(combined_text, existing_tags=tags)

        response = {
            'category': category_result['category'],
            'category_confidence': category_result['confidence'],
            'priority': priority_result['priority'],
            'priority_confidence': priority_result['confidence'],
            'tags': tag_recommendations,
            'analysis_details': {
                'category_scores': category_result.get('scores', {}),
                'priority_reasoning': priority_result.get('reasoning', ''),
                'matched_keyword': priority_result.get('matched_keyword')
            },
            'source': 'ai-service'
        }

        return jsonify(response)
    except Exception as e:
        print(f"Analyze ticket error: {e}")
        return jsonify({
            'category': 'general',
            'category_confidence': 0.5,
            'priority': 'medium',
            'priority_confidence': 0.5,
            'tags': [],
            'source': 'fallback',
            'error': str(e)
        }), 200

@app.route('/api/classify', methods=['POST'])
def classify_text():
    try:
        data = request.get_json()
        text = data.get('text', '')

        result = classifier.classify(text)
        priority = classifier.predict_priority(text)

        return jsonify({
            'category': result['category'],
            'confidence': result['confidence'],
            'priority': priority['priority'],
            'priority_confidence': priority['confidence'],
            'scores': result.get('scores', {}),
            'source': 'rule-based'
        })
    except Exception as e:
        print(f"Classify error: {e}")
        return jsonify({
            'category': 'general',
            'confidence': 0.5,
            'priority': 'medium',
            'priority_confidence': 0.5,
            'source': 'fallback',
            'error': str(e)
        }), 200

@app.route('/api/recommendations', methods=['POST'])
def get_recommendations():
    try:
        data = request.get_json()
        message = data.get('message', '')
        conversation_history = data.get('conversationHistory', [])
        conversation_id = data.get('conversationId')

        combined_text = message
        for item in conversation_history[-10:]:
            combined_text += ' ' + item.get('content', '')

        tags = tag_recommender.recommend_tags(combined_text)

        recommendations = knowledge_searcher.get_recommendations(
            {'message': message, 'conversation_history': conversation_history},
            limit=5
        )

        suggested_responses = generate_suggested_responses(message, combined_text)

        response = {
            'tags': tags,
            'articles': recommendations,
            'suggestedResponses': suggested_responses,
            'source': 'ai-service',
            'conversationId': conversation_id
        }

        return jsonify(response)
    except Exception as e:
        print(f"Recommendations error: {e}")
        return jsonify({
            'tags': [],
            'articles': [],
            'suggestedResponses': [],
            'source': 'fallback',
            'error': str(e)
        }), 200

@app.route('/api/knowledge/search', methods=['POST'])
def search_knowledge():
    try:
        data = request.get_json()
        query = data.get('query', '')
        user_role = data.get('userRole', 'customer')
        limit = data.get('limit', 10)
        filters = data.get('filters', {})

        results = knowledge_searcher.search(query, filters=filters, limit=limit)

        if not results:
            results = knowledge_searcher.semantic_search(query, limit=limit)

        return jsonify({
            'query': query,
            'results': results,
            'total': len(results),
            'source': 'ai-service'
        })
    except Exception as e:
        print(f"Knowledge search error: {e}")
        return jsonify({
            'query': '',
            'results': [],
            'total': 0,
            'source': 'fallback',
            'error': str(e)
        }), 200

@app.route('/api/knowledge/recommendations', methods=['POST'])
def knowledge_recommendations():
    try:
        data = request.get_json()
        conversation_id = data.get('conversationId')
        message = data.get('message', '')
        ticket_id = data.get('ticketId')
        limit = data.get('limit', 5)

        conversation_context = {
            'message': message,
            'conversation_history': []
        }

        ticket_data = None
        if ticket_id:
            ticket_data = {}

        recommendations = knowledge_searcher.get_recommendations(
            conversation_context,
            ticket_data=ticket_data,
            limit=limit
        )

        return jsonify({
            'recommendations': recommendations,
            'conversationId': conversation_id,
            'ticketId': ticket_id,
            'source': 'ai-service'
        })
    except Exception as e:
        print(f"Knowledge recommendations error: {e}")
        return jsonify({
            'recommendations': [],
            'source': 'fallback',
            'error': str(e)
        }), 200

@app.route('/api/tags/recommend', methods=['POST'])
def recommend_tags():
    try:
        data = request.get_json()
        text = data.get('text', '')
        existing_tags = data.get('existingTags', [])
        conversation_history = data.get('conversationHistory', [])

        recommendations = tag_recommender.recommend_tags(
            text,
            existing_tags=existing_tags,
            conversation_history=conversation_history
        )

        history_based = tag_recommender.recommend_based_on_history(existing_tags)

        all_tags = recommendations + history_based
        seen = set()
        unique_tags = []
        for tag in all_tags:
            tag_name = tag['tag']
            if tag_name not in seen and tag_name not in existing_tags:
                seen.add(tag_name)
                unique_tags.append(tag)

        unique_tags.sort(key=lambda x: x['confidence'], reverse=True)

        return jsonify({
            'recommendations': unique_tags,
            'source': 'ai-service'
        })
    except Exception as e:
        print(f"Tag recommendation error: {e}")
        return jsonify({
            'recommendations': [],
            'source': 'fallback',
            'error': str(e)
        }), 200

@app.route('/api/knowledge/stats', methods=['GET'])
def get_knowledge_stats():
    try:
        stats = knowledge_searcher.get_knowledge_stats()
        return jsonify(stats)
    except Exception as e:
        print(f"Knowledge stats error: {e}")
        return jsonify({
            'total_articles': 0,
            'categories': {},
            'total_views': 0,
            'total_helpful': 0,
            'error': str(e)
        }), 200

@app.route('/api/knowledge/related/<article_id>', methods=['GET'])
def get_related_articles(article_id):
    try:
        limit = request.args.get('limit', 5, type=int)
        related = knowledge_searcher.get_related_articles(article_id, limit=limit)
        return jsonify({
            'articleId': article_id,
            'related': related,
            'source': 'ai-service'
        })
    except Exception as e:
        print(f"Related articles error: {e}")
        return jsonify({
            'articleId': article_id,
            'related': [],
            'source': 'fallback',
            'error': str(e)
        }), 200

def generate_suggested_responses(message, combined_text):
    message_lower = message.lower()
    responses = []

    if any(k in message_lower for k in ['退款', 'refund', '退货', '取消']):
        responses.extend([
            '您好，关于退款/退货问题，我可以帮您处理。请问您的订单号是多少？',
            '根据我们的退款政策，通常在3-5个工作日内处理完成。',
            '您可以在订单详情页申请退款，需要我为您指导具体操作吗？'
        ])

    if any(k in message_lower for k in ['登录', 'login', '密码', 'password', '忘记', '账号']):
        responses.extend([
            '您好，登录问题很常见。您是否尝试过重置密码？',
            '请检查您的邮箱或手机号是否正确输入，注意区分大小写。',
            '如果您忘记了密码，可以点击登录页面的"忘记密码"链接进行重置。'
        ])

    if any(k in message_lower for k in ['支付', '付款', 'payment', '账单', '金额']):
        responses.extend([
            '您好，支付遇到问题了吗？请告诉我具体的错误提示或情况。',
            '我们支持多种支付方式，包括支付宝、微信和银行卡。',
            '如果支付失败，请检查您的支付账户余额或网络连接。'
        ])

    if any(k in message_lower for k in ['发票', 'invoice', '开票', '报销']):
        responses.extend([
            '您好，关于发票问题，我可以为您解答。',
            '您可以在订单详情页申请发票，支持电子发票和纸质发票。',
            '电子发票通常在1-3个工作日内发送到您的邮箱。'
        ])

    if not responses:
        responses.extend([
            '您好，感谢您的咨询。请问有什么我可以帮助您的？',
            '请您详细描述一下您遇到的问题，我会尽力为您解答。',
            '请问这个问题是最近出现的，还是一直存在呢？'
        ])

    return responses[:5]

if __name__ == '__main__':
    print("AI Service starting on port 5001...")
    print(f"Loaded {len(sample_knowledge)} sample knowledge articles")
    app.run(host='0.0.0.0', port=5001, debug=True)