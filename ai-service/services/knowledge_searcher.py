import re
import math
from collections import defaultdict, Counter
from datetime import datetime

class KnowledgeSearcher:
    def __init__(self):
        self.knowledge_base = []
        self.inverted_index = defaultdict(set)
        self.idf_scores = {}
        self.doc_count = 0

    def add_knowledge(self, knowledge_item):
        doc_id = knowledge_item.get('_id') or knowledge_item.get('id')
        if not doc_id:
            doc_id = len(self.knowledge_base)

        title = knowledge_item.get('title', '')
        content = knowledge_item.get('content', '')
        summary = knowledge_item.get('summary', '')
        tags = knowledge_item.get('tags', [])
        keywords = knowledge_item.get('keywords', [])
        category = knowledge_item.get('category', '')

        combined_text = f"{title} {summary} {content} {' '.join(tags)} {' '.join(keywords)} {category}"
        
        tokens = self._tokenize(combined_text)
        
        for token in set(tokens):
            self.inverted_index[token].add(doc_id)

        self.knowledge_base.append({
            'doc_id': doc_id,
            'title': title,
            'content': content,
            'summary': summary,
            'tags': tags,
            'keywords': keywords,
            'category': category,
            'status': knowledge_item.get('status', 'published'),
            'views': knowledge_item.get('views', 0),
            'helpful_count': knowledge_item.get('helpfulCount', 0),
            'difficulty': knowledge_item.get('difficulty', 'beginner'),
            'tokens': tokens,
            'token_counts': Counter(tokens)
        })

        self.doc_count = len(self.knowledge_base)

    def search(self, query, filters=None, limit=10):
        if not query or not query.strip():
            return []

        filters = filters or {}
        
        query_tokens = self._tokenize(query.lower())
        if not query_tokens:
            return []

        doc_scores = defaultdict(float)
        query_tf = Counter(query_tokens)

        for token, q_tf in query_tf.items():
            if token not in self.inverted_index:
                continue

            doc_ids = self.inverted_index[token]
            
            idf = self._calculate_idf(token)
            
            q_weight = (1 + math.log(q_tf)) * idf

            for doc_id in doc_ids:
                doc = self._get_doc_by_id(doc_id)
                if not doc:
                    continue

                if filters.get('status') and doc['status'] != filters['status']:
                    continue

                if filters.get('category') and doc['category'] != filters['category']:
                    continue

                d_tf = doc['token_counts'].get(token, 0)
                d_weight = (1 + math.log(d_tf)) * idf

                score = q_weight * d_weight

                title_lower = doc['title'].lower()
                if token in title_lower:
                    score *= 1.5

                for tag in doc['tags']:
                    if token in tag.lower():
                        score *= 1.3

                doc_scores[doc_id] += score

        results = []
        for doc_id, score in sorted(doc_scores.items(), key=lambda x: x[1], reverse=True):
            doc = self._get_doc_by_id(doc_id)
            if not doc:
                continue

            popularity_score = math.log(1 + doc.get('views', 0) + doc.get('helpful_count', 0) * 2)
            final_score = score * (1 + 0.05 * popularity_score)

            results.append({
                '_id': doc['doc_id'],
                'title': doc['title'],
                'summary': doc['summary'] or self._generate_summary(doc['content'], query),
                'category': doc['category'],
                'tags': doc['tags'],
                'score': round(final_score, 4),
                'views': doc['views'],
                'helpfulCount': doc['helpful_count'],
                'difficulty': doc['difficulty'],
                'match_type': 'tf-idf'
            })

            if len(results) >= limit:
                break

        return results

    def semantic_search(self, query, context=None, limit=10):
        base_results = self.search(query, limit=limit * 2)
        
        if context:
            context_tokens = self._tokenize(context.lower())
            for result in base_results:
                doc = self._get_doc_by_id(result['_id'])
                if doc:
                    context_match = 0
                    for token in context_tokens:
                        if token in doc['tokens']:
                            context_match += 1
                    if context_match > 0:
                        result['score'] *= (1 + 0.1 * context_match)
                        result['context_match'] = context_match

            base_results.sort(key=lambda x: x['score'], reverse=True)

        return base_results[:limit]

    def get_recommendations(self, conversation_context, ticket_data=None, limit=5):
        query_text = conversation_context.get('message', '')
        history = conversation_context.get('conversation_history', [])

        combined_query = query_text
        for item in history[-5:]:
            combined_query += ' ' + item.get('content', '')

        if ticket_data:
            combined_query += ' ' + ticket_data.get('title', '')
            combined_query += ' ' + ticket_data.get('description', '')
            for tag in ticket_data.get('tags', []):
                combined_query += ' ' + tag

        results = self.semantic_search(combined_query, context=query_text, limit=limit)

        recommendations = []
        for result in results:
            recommendations.append({
                'knowledgeId': result['_id'],
                'title': result['title'],
                'summary': result['summary'],
                'category': result['category'],
                'tags': result['tags'],
                'confidence': min(0.95, result['score'] / 10 if result['score'] > 0 else 0.5),
                'source': 'recommendation',
                'helpfulCount': result['helpfulCount'],
                'views': result['views'],
                'score': result['score']
            })

        return recommendations

    def get_related_articles(self, article_id, limit=5):
        source_doc = self._get_doc_by_id(article_id)
        if not source_doc:
            return []

        source_tokens = set(source_doc['tokens'])
        source_tags = set(source_doc['tags'])

        scores = []

        for doc in self.knowledge_base:
            if doc['doc_id'] == article_id:
                continue

            if doc['status'] != 'published':
                continue

            token_overlap = len(source_tokens & set(doc['tokens']))
            tag_overlap = len(source_tags & set(doc['tags']))

            category_bonus = 1.2 if doc['category'] == source_doc['category'] else 1.0

            score = (token_overlap * 0.7 + tag_overlap * 1.5) * category_bonus

            if score > 0:
                popularity_bonus = math.log(1 + doc['views'] + doc['helpful_count'])
                score *= (1 + 0.05 * popularity_bonus)

                scores.append({
                    '_id': doc['doc_id'],
                    'title': doc['title'],
                    'summary': doc['summary'],
                    'category': doc['category'],
                    'tags': doc['tags'],
                    'score': round(score, 4),
                    'views': doc['views'],
                    'helpfulCount': doc['helpful_count']
                })

        scores.sort(key=lambda x: x['score'], reverse=True)
        return scores[:limit]

    def _tokenize(self, text):
        if not text:
            return []

        tokens = []

        chinese_pattern = re.compile(r'[\u4e00-\u9fa5]+')
        chinese_texts = chinese_pattern.findall(text)

        for chinese_text in chinese_texts:
            for i in range(len(chinese_text) - 1):
                bigram = chinese_text[i:i+2]
                tokens.append(bigram)

            for i in range(len(chinese_text) - 2):
                trigram = chinese_text[i:i+3]
                tokens.append(trigram)

            for char in chinese_text:
                tokens.append(char)

        english_pattern = re.compile(r'[a-zA-Z]{2,}')
        english_words = english_pattern.findall(text.lower())
        tokens.extend(english_words)

        number_pattern = re.compile(r'\d+')
        numbers = number_pattern.findall(text)
        tokens.extend(numbers)

        return tokens

    def _calculate_idf(self, token):
        if token in self.idf_scores:
            return self.idf_scores[token]

        doc_freq = len(self.inverted_index.get(token, set()))
        idf = math.log((self.doc_count - doc_freq + 0.5) / (doc_freq + 0.5) + 1)
        
        self.idf_scores[token] = idf
        return idf

    def _get_doc_by_id(self, doc_id):
        for doc in self.knowledge_base:
            if doc['doc_id'] == doc_id:
                return doc
        return None

    def _generate_summary(self, content, query, max_length=200):
        if not content:
            return ''

        query_lower = query.lower()
        sentences = re.split(r'[。！？.!?\n]+', content)

        relevant_sentences = []
        for sentence in sentences:
            sentence_lower = sentence.lower()
            if any(term in sentence_lower for term in query_lower.split()):
                relevant_sentences.append(sentence)

        if relevant_sentences:
            summary = '。'.join(relevant_sentences[:2])
        else:
            summary = sentences[0] if sentences else content[:100]

        if len(summary) > max_length:
            summary = summary[:max_length] + '...'

        return summary

    def get_knowledge_stats(self):
        if not self.knowledge_base:
            return {
                'total_articles': 0,
                'categories': {},
                'total_views': 0,
                'total_helpful': 0
            }

        category_counts = Counter()
        total_views = 0
        total_helpful = 0

        for doc in self.knowledge_base:
            category_counts[doc['category']] += 1
            total_views += doc.get('views', 0)
            total_helpful += doc.get('helpful_count', 0)

        return {
            'total_articles': len(self.knowledge_base),
            'categories': dict(category_counts),
            'total_views': total_views,
            'total_helpful': total_helpful
        }