# 智能客服工单与知识推荐平台

这是一个面向售后和在线服务场景的智能客服平台，使用 React、Node.js、Python 三端架构开发。

## 系统架构

```
┌─────────────────────────────────────────────────────────────┐
│                        前端 (React)                          │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐       │
│  │  客服工作台   │ │  会话管理    │ │  工单管理    │       │
│  └──────────────┘ └──────────────┘ └──────────────┘       │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐       │
│  │  知识库       │ │  统计报表    │ │  客服管理    │       │
│  └──────────────┘ └──────────────┘ └──────────────┘       │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                    后端 (Node.js + Express)                  │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐       │
│  │  会话服务     │ │  工单服务    │ │  Socket.io   │       │
│  │  (实时通信)   │ │  (状态机)    │ │  (消息链路)  │       │
│  └──────────────┘ └──────────────┘ └──────────────┘       │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐       │
│  │  分配策略     │ │  SLA管理     │ │  认证授权    │       │
│  └──────────────┘ └──────────────┘ └──────────────┘       │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                    AI 服务 (Python + Flask)                  │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐       │
│  │  问题分类     │ │  标签推荐    │ │  知识库匹配  │       │
│  └──────────────┘ └──────────────┘ └──────────────┘       │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐       │
│  │  智能回复推荐 │ │  TF-IDF搜索  │ │  关键词提取  │       │
│  └──────────────┘ └──────────────┘ └──────────────┘       │
└─────────────────────────────────────────────────────────────┘
```

## 核心功能

### 1. 在线会话管理
- 实时消息通信 (Socket.io)
- 客服分配与转派
- 消息已读回执
- 输入状态同步
- 会话转工单

### 2. 工单系统
- 工单创建与编辑
- 状态流转 (状态机)
- 优先级管理
- SLA 监控
- 满意度评价

### 3. 客服分配与转派
- 智能自动分配 (技能匹配 + 负载均衡)
- 手动分配
- 工单转派
- 客服状态管理

### 4. 知识库系统
- 知识文章管理
- 智能搜索 (TF-IDF)
- 知识推荐
- 相关文章关联
- 帮助评价

### 5. AI 智能辅助
- 问题分类
- 标签推荐
- 智能回复建议
- 知识库自动匹配
- 推荐结果回写

### 6. 统计报表
- 工单趋势分析
- 满意度趋势
- 客服绩效统计
- 知识库使用统计
- SLA 达标率

## 技术栈

### 前端
- React 18
- React Router 6
- Ant Design 5
- Socket.io-client
- Axios
- Recharts (图表)
- Day.js (日期处理)

### 后端 (Node.js)
- Express 4
- Socket.io (实时通信)
- MongoDB + Mongoose
- JWT (认证)
- Bcrypt (密码加密)
- Axios (HTTP 客户端)
- Express-Validator (参数校验)

### AI 服务 (Python)
- Flask
- Jieba (中文分词)
- Scikit-learn (机器学习)
- TF-IDF 文本检索

## 快速开始

### 环境要求
- Node.js >= 16.0.0
- Python >= 3.8
- MongoDB >= 4.4
- npm 或 yarn

### 安装步骤

#### 1. 安装 Node.js 后端依赖
```bash
cd backend
npm install
```

#### 2. 安装 Python AI 服务依赖
```bash
cd ai-service
pip install -r requirements.txt
```

#### 3. 安装 React 前端依赖
```bash
cd frontend
npm install
```

### 配置

#### 后端配置 (`backend/.env`)
```env
PORT=3001
MONGODB_URI=mongodb://localhost:27017/customer-service
JWT_SECRET=your_jwt_secret_key_here
FRONTEND_URL=http://localhost:3000
AI_SERVICE_URL=http://localhost:5001
```

#### 前端配置 (`frontend/.env`)
```env
REACT_APP_API_URL=http://localhost:3001/api
REACT_APP_SOCKET_URL=http://localhost:3001
```

### 启动服务

#### 1. 启动 MongoDB (确保 MongoDB 服务正在运行)
```bash
# Windows (以管理员身份运行)
net start MongoDB

# 或使用 Docker
docker run -d -p 27017:27017 --name mongodb mongo:latest
```

#### 2. 启动 Node.js 后端
```bash
cd backend
npm run dev
```
后端服务将在 http://localhost:3001 运行

#### 3. 启动 Python AI 服务
```bash
cd ai-service
python app.py
```
AI 服务将在 http://localhost:5001 运行

#### 4. 启动 React 前端
```bash
cd frontend
npm start
```
前端将在 http://localhost:3000 运行

### 同时启动所有服务 (需要 concurrently)
```bash
# 在根目录安装 concurrently
npm install

# 启动所有服务
npm run dev
```

## 演示账户

| 角色 | 用户名 | 密码 | 说明 |
|------|--------|------|------|
| 客服 | agent | agent123 | 可以处理会话和工单 |
| 客户 | customer | customer123 | 可以发起会话和创建工单 |
| 管理员 | admin | admin123 | 完整管理权限 |

## 目录结构

```
customer-service-platform/
├── backend/                    # Node.js 后端
│   ├── models/                 # 数据模型
│   │   ├── User.js            # 用户模型
│   │   ├── Conversation.js    # 会话模型
│   │   ├── Message.js         # 消息模型
│   │   ├── Ticket.js          # 工单模型
│   │   └── KnowledgeBase.js   # 知识库模型
│   ├── routes/                 # 路由
│   │   ├── auth.js            # 认证路由
│   │   ├── conversations.js   # 会话路由
│   │   ├── tickets.js         # 工单路由
│   │   ├── knowledge.js       # 知识库路由
│   │   ├── stats.js           # 统计路由
│   │   └── agents.js          # 客服路由
│   ├── services/               # 业务逻辑
│   │   ├── aiService.js       # AI 服务调用
│   │   ├── ticketService.js   # 工单服务
│   │   ├── messageService.js  # 消息服务
│   │   ├── stateMachine.js    # 状态机
│   │   └── assignmentService.js # 分配服务
│   ├── middleware/             # 中间件
│   │   └── auth.js            # 认证中间件
│   ├── sockets/                # Socket.io 处理
│   │   └── messageHandler.js  # 消息处理
│   ├── server.js               # 服务器入口
│   ├── package.json
│   └── .env                    # 环境变量
│
├── ai-service/                 # Python AI 服务
│   ├── services/               # AI 服务模块
│   │   ├── classifier.py      # 文本分类器
│   │   ├── tag_recommender.py # 标签推荐
│   │   └── knowledge_searcher.py # 知识库搜索
│   ├── app.py                  # Flask 应用入口
│   ├── requirements.txt        # Python 依赖
│   └── .env.example            # 环境变量示例
│
├── frontend/                   # React 前端
│   ├── public/
│   │   └── index.html
│   ├── src/
│   │   ├── components/         # 组件
│   │   │   └── layout/        # 布局组件
│   │   │       └── MainLayout.js
│   │   ├── contexts/           # React Context
│   │   │   ├── AuthContext.js # 认证上下文
│   │   │   └── SocketContext.js # Socket 上下文
│   │   ├── pages/              # 页面
│   │   │   ├── Login.js        # 登录页
│   │   │   ├── Dashboard.js    # 工作台
│   │   │   ├── ConversationPage.js # 会话页
│   │   │   ├── TicketList.js   # 工单列表
│   │   │   ├── TicketDetail.js # 工单详情
│   │   │   ├── KnowledgeBase.js # 知识库
│   │   │   ├── Stats.js        # 统计报表
│   │   │   └── Agents.js       # 客服管理
│   │   ├── utils/              # 工具函数
│   │   │   └── api.js          # API 封装
│   │   ├── App.js              # 应用入口
│   │   ├── index.js            # 渲染入口
│   │   └── index.css           # 样式
│   ├── package.json
│   └── .env                    # 环境变量
│
├── package.json                # 根目录 package
├── README.md                   # 项目说明
└── .gitignore
```

## 核心模块说明

### 状态机 (State Machine)
工单状态流转控制：
- `new` → `open` / `closed`
- `open` → `pending` / `solved` / `closed` / `on-hold` / `escalated`
- `pending` → `open` / `solved` / `closed`
- `solved` → `open` / `closed`
- `closed` → `open`

### 分配策略 (Assignment Strategy)
自动分配考虑因素：
1. 技能匹配度
2. 当前负载
3. 在线状态
4. 优先级权重

### SLA 配置
| 优先级 | 首次响应 | 解决时间 |
|--------|----------|----------|
| 紧急 (urgent) | 1 小时 | 8 小时 |
| 高 (high) | 4 小时 | 24 小时 |
| 中 (medium) | 8 小时 | 72 小时 |
| 低 (low) | 24 小时 | 168 小时 |

### AI 推荐流程
1. 接收用户消息/工单内容
2. 文本预处理 (分词、关键词提取)
3. 问题分类
4. 标签推荐
5. 知识库匹配 (TF-IDF + 相似度计算)
6. 智能回复建议
7. 推荐结果回写

## API 文档

### 认证接口
- `POST /api/auth/login` - 登录
- `POST /api/auth/register` - 注册
- `POST /api/auth/logout` - 登出
- `GET /api/auth/me` - 获取当前用户

### 会话接口
- `GET /api/conversations` - 获取会话列表
- `POST /api/conversations` - 创建会话
- `GET /api/conversations/:id` - 获取会话详情
- `POST /api/conversations/:id/assign` - 分配客服
- `POST /api/conversations/:id/messages` - 发送消息
- `POST /api/conversations/:id/convert-to-ticket` - 转为工单
- `POST /api/conversations/:id/close` - 关闭会话
- `POST /api/conversations/:id/satisfaction` - 提交满意度

### 工单接口
- `GET /api/tickets` - 获取工单列表
- `POST /api/tickets` - 创建工单
- `GET /api/tickets/:id` - 获取工单详情
- `PUT /api/tickets/:id/status` - 更新状态
- `POST /api/tickets/:id/assign` - 分配工单
- `POST /api/tickets/:id/reassign` - 转派工单
- `POST /api/tickets/:id/escalate` - 升级工单
- `POST /api/tickets/:id/link-knowledge` - 关联知识
- `GET /api/tickets/:id/history` - 获取处理记录

### 知识库接口
- `GET /api/knowledge` - 获取文章列表
- `POST /api/knowledge` - 创建文章
- `GET /api/knowledge/:id` - 获取文章详情
- `PUT /api/knowledge/:id` - 更新文章
- `POST /api/knowledge/search` - 搜索文章
- `POST /api/knowledge/recommend` - 获取推荐
- `POST /api/knowledge/:id/feedback` - 提交反馈

### 统计接口
- `GET /api/stats/overview` - 获取概览统计
- `GET /api/stats/tickets/trend` - 工单趋势
- `GET /api/stats/agents/performance` - 客服绩效
- `GET /api/stats/satisfaction/trend` - 满意度趋势
- `GET /api/stats/knowledge/stats` - 知识库统计

## Socket.io 事件

### 客户端发送
- `authenticate` - 认证
- `join_conversation` - 加入会话
- `leave_conversation` - 离开会话
- `send_message` - 发送消息
- `typing` - 输入状态
- `read_messages` - 标记已读
- `link_knowledge` - 关联知识
- `status_update` - 更新状态

### 服务端推送
- `authenticated` - 认证成功
- `new_message` - 新消息
- `ai_recommendations` - AI 推荐
- `user_typing` - 用户输入中
- `user_joined` - 用户加入
- `user_left` - 用户离开
- `messages_read` - 消息已读
- `agent_online` - 客服上线
- `agent_offline` - 客服下线
- `agent_status_changed` - 客服状态变更

## 后续规划

- [ ] 集成真实的机器学习模型 (BERT, LSTM)
- [ ] 添加实时语音/视频通话
- [ ] 实现工单智能分类 (基于历史数据)
- [ ] 添加消息模板管理
- [ ] 实现自动化回复机器人
- [ ] 添加多语言支持
- [ ] 实现工单批量处理
- [ ] 添加数据导出功能
- [ ] 集成企业微信/钉钉/飞书
- [ ] 添加性能监控和告警

## 贡献指南

1. Fork 项目
2. 创建特性分支 (`git checkout -b feature/AmazingFeature`)
3. 提交更改 (`git commit -m 'Add some AmazingFeature'`)
4. 推送到分支 (`git push origin feature/AmazingFeature`)
5. 创建 Pull Request

## 许可证

MIT License

## 联系方式

如有问题或建议，请提交 Issue 或 Pull Request。