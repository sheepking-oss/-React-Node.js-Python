import axios from 'axios';

const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:3001/api';

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json'
  }
});

api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('auth_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('auth_token');
      localStorage.removeItem('auth_user');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

export default api;

export const authApi = {
  login: (credentials) => api.post('/auth/login', credentials),
  register: (userData) => api.post('/auth/register', userData),
  logout: () => api.post('/auth/logout'),
  getMe: () => api.get('/auth/me')
};

export const conversationApi = {
  getAll: (params) => api.get('/conversations', { params }),
  getById: (id) => api.get(`/conversations/${id}`),
  create: (data) => api.post('/conversations', data),
  assignAgent: (id, agentId) => api.post(`/conversations/${id}/assign`, { agentId }),
  sendMessage: (id, data) => api.post(`/conversations/${id}/messages`, data),
  convertToTicket: (id, data) => api.post(`/conversations/${id}/convert-to-ticket`, data),
  close: (id) => api.post(`/conversations/${id}/close`),
  submitSatisfaction: (id, data) => api.post(`/conversations/${id}/satisfaction`, data)
};

export const ticketApi = {
  getAll: (params) => api.get('/tickets', { params }),
  getById: (id) => api.get(`/tickets/${id}`),
  create: (data) => api.post('/tickets', data),
  updateStatus: (id, data) => api.put(`/tickets/${id}/status`, data),
  assign: (id, data) => api.post(`/tickets/${id}/assign`, data),
  reassign: (id, data) => api.post(`/tickets/${id}/reassign`, data),
  escalate: (id, data) => api.post(`/tickets/${id}/escalate`, data),
  linkKnowledge: (id, data) => api.post(`/tickets/${id}/link-knowledge`, data),
  submitSatisfaction: (id, data) => api.post(`/tickets/${id}/satisfaction`, data),
  getHistory: (id) => api.get(`/tickets/${id}/history`)
};

export const knowledgeApi = {
  getAll: (params) => api.get('/knowledge', { params }),
  getById: (id) => api.get(`/knowledge/${id}`),
  create: (data) => api.post('/knowledge', data),
  update: (id, data) => api.put(`/knowledge/${id}`, data),
  search: (query, params) => api.post('/knowledge/search', { query, ...params }),
  getRecommendations: (data) => api.post('/knowledge/recommend', data),
  submitFeedback: (id, data) => api.post(`/knowledge/${id}/feedback`, data),
  getCategories: () => api.get('/knowledge/categories/list'),
  getPopularTags: (params) => api.get('/knowledge/tags/popular', { params })
};

export const statsApi = {
  getOverview: () => api.get('/stats/overview'),
  getTicketTrend: (params) => api.get('/stats/tickets/trend', { params }),
  getAgentPerformance: (params) => api.get('/stats/agents/performance', { params }),
  getSatisfactionTrend: (params) => api.get('/stats/satisfaction/trend', { params }),
  getKnowledgeStats: () => api.get('/stats/knowledge/stats')
};

export const agentApi = {
  getAll: (params) => api.get('/agents', { params }),
  getAvailable: (skill) => api.get('/agents/available', { params: { skill } }),
  getById: (id) => api.get(`/agents/${id}`),
  updateStatus: (id, data) => api.put(`/agents/${id}/status`, data),
  updateSkills: (id, data) => api.put(`/agents/${id}/skills`, data),
  getTickets: (id, params) => api.get(`/agents/${id}/tickets`, { params })
};