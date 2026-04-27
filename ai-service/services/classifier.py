import re
import math
from collections import defaultdict, Counter
import jieba

class TextClassifier:
    def __init__(self):
        self.categories = {
            'technical': {
                'keywords': ['错误', 'bug', '崩溃', '登录', '连接', '加载', 'error', 'crash', 
                            'login', 'connect', 'loading', '无法访问', '页面', '功能', '异常'],
                'weight': 1.5
            },
            'billing': {
                'keywords': ['支付', '退款', '账单', '发票', '付款', 'payment', 'refund', 'bill',
                            'invoice', '金额', '订单', '价格', '费用', '充值', '余额'],
                'weight': 1.5
            },
            'account': {
                'keywords': ['账户', '密码', '注册', '个人资料', '设置', 'account', 'password', 
                            'register', 'profile', '用户', '登录', '忘记', '找回', '验证'],
                'weight': 1.3
            },
            'product': {
                'keywords': ['产品', '功能', '使用', '说明', 'product', 'feature', 'usage', 
                            'guide', '教程', '操作', '步骤', '方法'],
                'weight': 1.2
            },
            'general': {
                'keywords': ['咨询', '问题', '帮助', 'support', 'question', 'help', '请问',
                            '怎么', '如何', '为什么', '什么', '能否'],
                'weight': 1.0
            }
        }
        
        self.priority_keywords = {
            'urgent': ['紧急', '立刻', '马上', 'critical', 'emergency', 'down', '停机', 
                      '无法使用', '不能访问', '崩溃', '全部', '所有'],
            'high': ['尽快', '重要', '尽快处理', '麻烦', '希望', '比较急', '重要问题'],
            'medium': ['一般', '普通', '常规'],
            'low': ['不急', '慢慢', '有空', '建议', '优化', '改进']
        }

    def classify(self, text):
        if not text or not text.strip():
            return {
                'category': 'general',
                'confidence': 0.5,
                'scores': {}
            }

        text_lower = text.lower()
        words = self._tokenize(text_lower)
        
        scores = {}
        max_score = 0
        best_category = 'general'

        for category, config in self.categories.items():
            score = 0
            match_count = 0
            matched_keywords = []

            for keyword in config['keywords']:
                keyword_lower = keyword.lower()
                if keyword_lower in text_lower:
                    score += config['weight']
                    match_count += 1
                    matched_keywords.append(keyword)
                    if len(keyword) > 2:
                        score += 0.2

            word_matches = set(words) & set(config['keywords'])
            score += len(word_matches) * 0.3

            scores[category] = {
                'score': score,
                'match_count': match_count,
                'matched_keywords': matched_keywords
            }

            if score > max_score:
                max_score = score
                best_category = category

        if max_score == 0:
            best_category = 'general'
            confidence = 0.5
        else:
            total_scores = sum(s['score'] for s in scores.values())
            if total_scores > 0:
                confidence = scores[best_category]['score'] / total_scores
            else:
                confidence = 0.5

            confidence = min(0.95, max(0.3, confidence + 0.2))

        return {
            'category': best_category,
            'confidence': round(confidence, 3),
            'scores': scores,
            'source': 'rule-based'
        }

    def predict_priority(self, text):
        if not text or not text.strip():
            return {
                'priority': 'medium',
                'confidence': 0.5,
                'reasoning': 'No keywords found, defaulting to medium'
            }

        text_lower = text.lower()
        
        for priority, keywords in self.priority_keywords.items():
            for keyword in keywords:
                if keyword.lower() in text_lower:
                    return {
                        'priority': priority,
                        'confidence': 0.8 if priority in ['urgent', 'high'] else 0.6,
                        'matched_keyword': keyword,
                        'source': 'rule-based'
                    }

        return {
            'priority': 'medium',
            'confidence': 0.5,
            'reasoning': 'No urgent keywords found',
            'source': 'rule-based'
        }

    def _tokenize(self, text):
        chinese_pattern = re.compile(r'[\u4e00-\u9fa5]+')
        chinese_texts = chinese_pattern.findall(text)
        
        all_words = []
        for chinese_text in chinese_texts:
            words = jieba.cut(chinese_text)
            all_words.extend(words)
        
        english_pattern = re.compile(r'[a-zA-Z]+')
        english_words = english_pattern.findall(text)
        all_words.extend(english_words)
        
        return all_words