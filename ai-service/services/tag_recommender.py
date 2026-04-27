import re
import math
from collections import defaultdict, Counter
from datetime import datetime

class TagRecommender:
    def __init__(self):
        self.tag_patterns = {
            '支付问题': {
                'keywords': ['支付', '付款', 'payment', '账单', 'invoice', '金额', '订单', 
                           '退款', 'refund', '充值', '余额', '扣费', '价格'],
                'confidence': 0.85,
                'category': 'billing'
            },
            '账户问题': {
                'keywords': ['账户', '账号', '密码', 'password', '登录', 'login', '注册', 
                           'register', '忘记密码', '找回', '验证', '绑定', '解绑'],
                'confidence': 0.85,
                'category': 'account'
            },
            '技术问题': {
                'keywords': ['错误', 'bug', '崩溃', 'crash', '异常', 'error', '无法访问',
                           '连接', 'connection', '加载', 'loading', '页面', '功能', '闪退'],
                'confidence': 0.8,
                'category': 'technical'
            },
            '使用问题': {
                'keywords': ['如何', '怎么', '如何使用', '操作', '步骤', '方法', '教程',
                           'guide', '说明', '指引', '能否', '请问'],
                'confidence': 0.75,
                'category': 'product'
            },
            '投诉建议': {
                'keywords': ['投诉', '建议', '优化', '改进', '反馈', '不满意', '希望',
                           '建议', '问题', '体验', '不好'],
                'confidence': 0.7,
                'category': 'general'
            },
            '订单问题': {
                'keywords': ['订单', 'order', '发货', '物流', '配送', '收货', '取消',
                           '退货', '换货', '修改'],
                'confidence': 0.85,
                'category': 'billing'
            },
            '发票问题': {
                'keywords': ['发票', 'invoice', '开票', '报销', '税号', '专票', '普票'],
                'confidence': 0.9,
                'category': 'billing'
            },
            '登录问题': {
                'keywords': ['登录', 'login', '无法登录', '登不上', '验证码', '短信',
                           '二维码', '扫码'],
                'confidence': 0.88,
                'category': 'account'
            },
            '性能问题': {
                'keywords': ['慢', '卡顿', '速度', '性能', '加载慢', '响应慢', '卡'],
                'confidence': 0.8,
                'category': 'technical'
            },
            '安全问题': {
                'keywords': ['安全', '被盗', '风险', '异常登录', '验证码', '隐私',
                           '泄露', '诈骗'],
                'confidence': 0.85,
                'category': 'security'
            }
        }

        self.tag_cooccurrence = defaultdict(Counter)
        self.tag_frequency = Counter()

    def recommend_tags(self, text, existing_tags=None, conversation_history=None):
        if not text or not text.strip():
            return []

        text_lower = text.lower()
        recommendations = []
        matched_patterns = set()

        for tag_name, pattern in self.tag_patterns.items():
            score = 0
            matched_keywords = []

            for keyword in pattern['keywords']:
                keyword_lower = keyword.lower()
                if keyword_lower in text_lower:
                    score += pattern['confidence']
                    matched_keywords.append(keyword)

                    if len(keyword) > 3:
                        score += 0.1
                    if len(keyword) > 5:
                        score += 0.1

            if conversation_history:
                for history_item in conversation_history:
                    history_text = history_item.get('content', '').lower()
                    for keyword in pattern['keywords']:
                        if keyword.lower() in history_text:
                            score += 0.1
                            if keyword not in matched_keywords:
                                matched_keywords.append(keyword)

            if score > 0:
                if existing_tags and tag_name in existing_tags:
                    score *= 0.7

                recommendations.append({
                    'tag': tag_name,
                    'confidence': round(min(0.95, score), 3),
                    'source': 'rule-based',
                    'matched_keywords': matched_keywords[:5],
                    'category': pattern['category']
                })
                matched_patterns.add(tag_name)

        if len(recommendations) == 0:
            general_tags = self._infer_general_tags(text)
            recommendations.extend(general_tags)

        recommendations.sort(key=lambda x: x['confidence'], reverse=True)

        for i, rec in enumerate(recommendations):
            if i < 3:
                rec['priority'] = 'high'
            elif i < 6:
                rec['priority'] = 'medium'
            else:
                rec['priority'] = 'low'

        return recommendations

    def _infer_general_tags(self, text):
        text_lower = text.lower()
        tags = []

        if any(w in text_lower for w in ['问题', '请问', '怎么', '如何', 'help', 'question']):
            tags.append({
                'tag': '一般咨询',
                'confidence': 0.6,
                'source': 'inferred',
                'category': 'general'
            })

        if any(w in text_lower for w in ['谢谢', '感谢', 'thanks', 'thank']):
            tags.append({
                'tag': '感谢反馈',
                'confidence': 0.7,
                'source': 'inferred',
                'category': 'general'
            })

        if any(w in text_lower for w in ['再见', 'bye', 'goodbye', '结束']):
            tags.append({
                'tag': '会话结束',
                'confidence': 0.65,
                'source': 'inferred',
                'category': 'general'
            })

        return tags

    def update_cooccurrence(self, tags):
        if not tags or len(tags) < 2:
            return

        for i, tag1 in enumerate(tags):
            self.tag_frequency[tag1] += 1
            for tag2 in tags[i+1:]:
                if tag1 != tag2:
                    self.tag_cooccurrence[tag1][tag2] += 1
                    self.tag_cooccurrence[tag2][tag1] += 1

    def get_related_tags(self, tag, limit=5):
        if tag not in self.tag_cooccurrence:
            return []

        related = self.tag_cooccurrence[tag].most_common(limit)
        return [{'tag': t, 'cooccurrence_count': c} for t, c in related]

    def get_popular_tags(self, limit=10):
        popular = self.tag_frequency.most_common(limit)
        return [{'tag': t, 'frequency': c} for t, c in popular]

    def recommend_based_on_history(self, existing_tags, limit=5):
        if not existing_tags:
            return []

        recommendations = Counter()

        for existing_tag in existing_tags:
            if existing_tag in self.tag_cooccurrence:
                related = self.tag_cooccurrence[existing_tag]
                for related_tag, count in related.items():
                    if related_tag not in existing_tags:
                        recommendations[related_tag] += count

        return [
            {'tag': tag, 'confidence': min(0.8, count / 10), 'source': 'cooccurrence'}
            for tag, count in recommendations.most_common(limit)
        ]