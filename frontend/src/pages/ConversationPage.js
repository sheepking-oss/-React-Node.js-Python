import React, { useState, useEffect, useRef } from 'react';
import {
  Layout,
  List,
  Input,
  Button,
  Card,
  Tag,
  Avatar,
  Badge,
  Empty,
  Spin,
  Typography,
  Tabs,
  Dropdown,
  Menu,
  Modal,
  Form,
  Select,
  Space,
  message,
  Popconfirm
} from 'antd';
import {
  SendOutlined,
  SearchOutlined,
  FileTextOutlined,
  UserOutlined,
  MoreOutlined,
  SmileOutlined,
  PaperClipOutlined,
  ReloadOutlined,
  PlusOutlined,
  ArrowLeftOutlined,
  CheckCircleOutlined,
  TagOutlined,
  BookOutlined
} from '@ant-design/icons';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useSocket } from '../contexts/SocketContext';
import { conversationApi, ticketApi, knowledgeApi, agentApi } from '../utils/api';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import 'dayjs/locale/zh-cn';

dayjs.extend(relativeTime);
dayjs.locale('zh-cn');

const { Sider, Content } = Layout;
const { TextArea } = Input;
const { Text, Title } = Typography;
const { Option } = Select;

const ConversationPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, isAgent } = useAuth();
  const {
    sendMessage,
    joinConversation,
    leaveConversation,
    sendTyping,
    markMessagesRead,
    on,
    off,
    connected
  } = useSocket();

  const [loading, setLoading] = useState(false);
  const [conversations, setConversations] = useState([]);
  const [currentConversation, setCurrentConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [inputValue, setInputValue] = useState('');
  const [searchValue, setSearchValue] = useState('');
  const [typingUsers, setTypingUsers] = useState({});
  const [recommendations, setRecommendations] = useState(null);
  const [showConvertModal, setShowConvertModal] = useState(false);
  const [showKnowledgePanel, setShowKnowledgePanel] = useState(false);
  const [knowledgeSearchResults, setKnowledgeSearchResults] = useState([]);
  const [knowledgeLoading, setKnowledgeLoading] = useState(false);
  const [sending, setSending] = useState(false);

  const messagesEndRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const [form] = Form.useForm();

  useEffect(() => {
    fetchConversations();
  }, []);

  useEffect(() => {
    if (id) {
      fetchConversationDetail(id);
      joinConversation(id);

      const handleNewMessage = (data) => {
        if (data.conversationId === id) {
          setMessages(prev => [...prev, data.message]);
          scrollToBottom();
        }
      };

      const handleTyping = (data) => {
        setTypingUsers(prev => ({
          ...prev,
          [id]: data
        }));
      };

      const handleAIRecommendations = (data) => {
        if (data.conversationId === id) {
          setRecommendations(data.recommendations);
        }
      };

      on('new_message', handleNewMessage);
      on('user_typing', handleTyping);
      on('ai_recommendations', handleAIRecommendations);

      return () => {
        off('new_message', handleNewMessage);
        off('user_typing', handleTyping);
        off('ai_recommendations', handleAIRecommendations);
        leaveConversation(id);
      };
    }
  }, [id, joinConversation, leaveConversation, on, off]);

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const fetchConversations = async () => {
    try {
      setLoading(true);
      const response = await conversationApi.getAll({ limit: 50 });
      setConversations(response.data.conversations || []);
    } catch (error) {
      console.error('Failed to fetch conversations:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchConversationDetail = async (conversationId) => {
    try {
      setLoading(true);
      const response = await conversationApi.getById(conversationId);
      setCurrentConversation(response.data.conversation);
      setMessages(response.data.messages || []);
      markMessagesRead(conversationId);
    } catch (error) {
      console.error('Failed to fetch conversation:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSendMessage = async () => {
    if (!inputValue.trim() || !id || sending) return;

    const content = inputValue.trim();
    setSending(true);

    try {
      sendMessage(id, content);

      const newMessage = {
        _id: Date.now(),
        content,
        senderId: user.id,
        senderType: isAgent ? 'agent' : 'customer',
        createdAt: new Date().toISOString()
      };
      setMessages(prev => [...prev, newMessage]);
      setInputValue('');
      scrollToBottom();

      if (isAgent) {
        try {
          const response = await conversationApi.sendMessage(id, { content });
          if (response.data.aiRecommendations) {
            setRecommendations(response.data.aiRecommendations);
          }
        } catch (error) {
          console.error('Failed to get AI recommendations:', error);
        }
      }
    } catch (error) {
      message.error('发送失败，请重试');
    } finally {
      setSending(false);
    }
  };

  const handleInputChange = (e) => {
    const value = e.target.value;
    setInputValue(value);

    if (id) {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
      sendTyping(id, true);
      typingTimeoutRef.current = setTimeout(() => {
        sendTyping(id, false);
      }, 2000);
    }
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const handleCreateConversation = async () => {
    try {
      const response = await conversationApi.create({
        subject: '新咨询',
        priority: 'medium'
      });
      message.success('会话创建成功');
      navigate(`/conversations/${response.data.conversation._id}`);
      fetchConversations();
    } catch (error) {
      message.error('创建会话失败');
    }
  };

  const handleConvertToTicket = async (values) => {
    try {
      const response = await conversationApi.convertToTicket(id, {
        title: values.title || currentConversation.subject,
        description: values.description || currentConversation.subject,
        priority: values.priority || currentConversation.priority,
        tags: values.tags || []
      });
      message.success('工单创建成功');
      setShowConvertModal(false);
      navigate(`/tickets/${response.data.ticket._id}`);
    } catch (error) {
      message.error('创建工单失败');
    }
  };

  const handleSearchKnowledge = async (query) => {
    if (!query.trim()) {
      setKnowledgeSearchResults([]);
      return;
    }

    try {
      setKnowledgeLoading(true);
      const response = await knowledgeApi.search(query, { limit: 10 });
      setKnowledgeSearchResults(response.data.results || []);
    } catch (error) {
      console.error('Failed to search knowledge:', error);
    } finally {
      setKnowledgeLoading(false);
    }
  };

  const handleCloseConversation = async () => {
    try {
      await conversationApi.close(id);
      message.success('会话已关闭');
      fetchConversationDetail(id);
    } catch (error) {
      message.error('关闭会话失败');
    }
  };

  const handleUseSuggestedResponse = (response) => {
    setInputValue(response);
  };

  const getStatusColor = (status) => {
    const colors = {
      pending: 'orange',
      active: 'green',
      closed: 'default',
      transferred: 'purple',
      escalated: 'red'
    };
    return colors[status] || 'default';
  };

  const getPriorityColor = (priority) => {
    const colors = {
      low: 'default',
      medium: 'blue',
      high: 'orange',
      urgent: 'red'
    };
    return colors[priority] || 'default';
  };

  const getPriorityText = (priority) => {
    const texts = {
      low: '低',
      medium: '中',
      high: '高',
      urgent: '紧急'
    };
    return texts[priority] || priority;
  };

  const getStatusText = (status) => {
    const texts = {
      pending: '等待中',
      active: '进行中',
      closed: '已关闭',
      transferred: '已转工单',
      escalated: '已升级'
    };
    return texts[status] || status;
  };

  const filteredConversations = conversations.filter(conv => {
    if (!searchValue) return true;
    const searchLower = searchValue.toLowerCase();
    return (
      conv.subject?.toLowerCase().includes(searchLower) ||
      conv.lastMessage?.toLowerCase().includes(searchLower) ||
      conv.customerId?.name?.toLowerCase().includes(searchLower)
    );
  });

  const conversationMenu = (
    <Menu>
      <Menu.Item key="convert" icon={<FileTextOutlined />} onClick={() => setShowConvertModal(true)}>
        转为工单
      </Menu.Item>
      {currentConversation?.status !== 'closed' && (
        <Menu.Item key="close" onClick={handleCloseConversation}>
          关闭会话
        </Menu.Item>
      )}
      <Menu.Item key="refresh" icon={<ReloadOutlined />} onClick={() => fetchConversationDetail(id)}>
        刷新
      </Menu.Item>
    </Menu>
  );

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Layout style={{ flex: 1, background: '#fff' }}>
        <Sider
          width={320}
          theme="light"
          style={{ borderRight: '1px solid #f0f0f0' }}
        >
          <div style={{ padding: 16, borderBottom: '1px solid #f0f0f0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <Title level={5} style={{ margin: 0 }}>会话列表</Title>
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={handleCreateConversation}
              >
                新建
              </Button>
            </div>
            <Input
              placeholder="搜索会话..."
              prefix={<SearchOutlined />}
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              allowClear
            />
          </div>

          <div style={{ height: 'calc(100vh - 250px)', overflow: 'auto' }} className="scrollbar-thin">
            {loading ? (
              <div style={{ textAlign: 'center', padding: 50 }}>
                <Spin />
              </div>
            ) : filteredConversations.length > 0 ? (
              <List
                dataSource={filteredConversations}
                renderItem={(item) => (
                  <List.Item
                    key={item._id}
                    onClick={() => navigate(`/conversations/${item._id}`)}
                    style={{
                      cursor: 'pointer',
                      padding: '12px 16px',
                      backgroundColor: id === item._id ? '#e6f7ff' : 'transparent',
                      borderBottom: '1px solid #f0f0f0'
                    }}
                  >
                    <div style={{ width: '100%' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                            <Avatar
                              size={32}
                              style={{ backgroundColor: item.agentId ? '#1890ff' : '#52c41a' }}
                            >
                              {item.customerId?.name?.charAt(0) || 'C'}
                            </Avatar>
                            <div>
                              <Text strong className="truncate" style={{ maxWidth: 180, display: 'block' }}>
                                {item.subject || '新会话'}
                              </Text>
                              <Text type="secondary" style={{ fontSize: 12 }}>
                                {item.customerId?.name || '未知用户'}
                              </Text>
                            </div>
                          </div>
                          <Text type="secondary" className="truncate" style={{ fontSize: 12, display: 'block', marginLeft: 40 }}>
                            {item.lastMessage || '暂无消息'}
                          </Text>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ marginBottom: 4 }}>
                            {item.unreadCount > 0 && (
                              <Badge count={item.unreadCount} size="small" />
                            )}
                          </div>
                          <Tag color={getStatusColor(item.status)}>
                            {getStatusText(item.status)}
                          </Tag>
                          <div style={{ fontSize: 11, color: '#999', marginTop: 4 }}>
                            {dayjs(item.lastMessageAt).fromNow()}
                          </div>
                        </div>
                      </div>
                    </div>
                  </List.Item>
                )}
              />
            ) : (
              <Empty description="暂将会话" style={{ marginTop: 50 }} />
            )}
          </div>
        </Sider>

        <Content style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
          {id && currentConversation ? (
            <>
              <div style={{
                padding: '12px 24px',
                borderBottom: '1px solid #f0f0f0',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                  <Avatar
                    size={40}
                    style={{ backgroundColor: '#1890ff' }}
                  >
                    {currentConversation.customerId?.name?.charAt(0) || 'C'}
                  </Avatar>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Text strong style={{ fontSize: 16 }}>
                        {currentConversation.subject || '新会话'}
                      </Text>
                      <Tag color={getStatusColor(currentConversation.status)}>
                        {getStatusText(currentConversation.status)}
                      </Tag>
                      <Tag color={getPriorityColor(currentConversation.priority)}>
                        优先级: {getPriorityText(currentConversation.priority)}
                      </Tag>
                    </div>
                    <div style={{ fontSize: 12, color: '#999', marginTop: 2 }}>
                      客户: {currentConversation.customerId?.name || '未知'}
                      {currentConversation.agentId && (
                        <span style={{ marginLeft: 16 }}>
                          接待客服: {currentConversation.agentId?.name || '未分配'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
                  <Button
                    icon={<BookOutlined />}
                    onClick={() => setShowKnowledgePanel(!showKnowledgePanel)}
                  >
                    知识库
                  </Button>
                  {isAgent && (
                    <Dropdown overlay={conversationMenu} placement="bottomRight">
                      <Button icon={<MoreOutlined />} />
                    </Dropdown>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
                <div style={{
                  flex: showKnowledgePanel ? '0 0 60%' : '1',
                  display: 'flex',
                  flexDirection: 'column',
                  overflow: 'hidden'
                }}>
                  <div style={{
                    flex: 1,
                    padding: '16px 24px',
                    overflowY: 'auto',
                    backgroundColor: '#fafafa'
                  }} className="scrollbar-thin">
                    {loading ? (
                      <div style={{ textAlign: 'center', padding: 50 }}>
                        <Spin />
                      </div>
                    ) : messages.length > 0 ? (
                      <div>
                        {messages.map((msg) => (
                          <div
                            key={msg._id || msg.createdAt}
                            className={`message-container ${msg.senderType}`}
                          >
                            {msg.senderType !== 'system' && (
                              <div className="message-avatar">
                                {msg.senderType === 'customer' ? (
                                  <UserOutlined />
                                ) : (
                                  <UserOutlined />
                                )}
                              </div>
                            )}
                            <div style={{ maxWidth: '70%' }}>
                              {msg.messageType === 'knowledge_card' ? (
                                <div className="knowledge-card">
                                  <div className="title">{msg.metadata?.title}</div>
                                  <div className="summary">{msg.metadata?.summary}</div>
                                  <div className="tags">
                                    {msg.metadata?.tags?.map((tag, i) => (
                                      <Tag key={i} size="small">{tag}</Tag>
                                    ))}
                                  </div>
                                </div>
                              ) : msg.senderType === 'system' ? (
                                <div style={{ textAlign: 'center', margin: '16px 0' }}>
                                  <Tag color="default">{msg.content}</Tag>
                                </div>
                              ) : (
                                <>
                                  <div className="message-content">
                                    {msg.content}
                                  </div>
                                  <div className="message-time" style={{
                                    textAlign: msg.senderType === 'agent' ? 'right' : 'left'
                                  }}>
                                    {dayjs(msg.createdAt).format('HH:mm')}
                                  </div>
                                </>
                              )}
                            </div>
                          </div>
                        ))}

                        {typingUsers[id]?.isTyping && (
                          <div className="typing-indicator">
                            <div className="dot"></div>
                            <div className="dot"></div>
                            <div className="dot"></div>
                            <span>{typingUsers[id]?.name || '对方'}正在输入...</span>
                          </div>
                        )}

                        <div ref={messagesEndRef} />
                      </div>
                    ) : (
                      <Empty description="暂无消息，发送第一条消息开始对话" style={{ marginTop: 100 }} />
                    )}
                  </div>

                  {recommendations && isAgent && (
                    <div className="recommendation-panel" style={{ borderTop: '1px solid #f0f0f0', padding: 16 }}>
                      <div className="section-title">
                        <TagOutlined style={{ color: '#1890ff' }} />
                        AI 智能推荐
                      </div>

                      {recommendations.suggestedResponses?.length > 0 && (
                        <div style={{ marginBottom: 12 }}>
                          <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 8 }}>
                            推荐回复:
                          </Text>
                          {recommendations.suggestedResponses.map((response, i) => (
                            <div
                              key={i}
                              className="suggested-response"
                              onClick={() => handleUseSuggestedResponse(response)}
                            >
                              {response}
                            </div>
                          ))}
                        </div>
                      )}

                      {recommendations.tags?.length > 0 && (
                        <div style={{ marginBottom: 12 }}>
                          <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 8 }}>
                            推荐标签:
                          </Text>
                          <Space>
                            {recommendations.tags.map((tag, i) => (
                              <Tag key={i} color="blue">
                                {tag.tag} ({Math.round(tag.confidence * 100)}%)
                              </Tag>
                            ))}
                          </Space>
                        </div>
                      )}
                    </div>
                  )}

                  {currentConversation.status !== 'closed' && (
                    <div className="chat-input-area">
                      <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                        <Button type="text" icon={<SmileOutlined />} size="small" />
                        <Button type="text" icon={<PaperClipOutlined />} size="small" />
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <TextArea
                          value={inputValue}
                          onChange={handleInputChange}
                          onKeyPress={handleKeyPress}
                          placeholder="输入消息... (Enter 发送, Shift+Enter 换行)"
                          autoSize={{ minRows: 1, maxRows: 4 }}
                          style={{ flex: 1 }}
                          disabled={!connected}
                        />
                        <Button
                          type="primary"
                          icon={<SendOutlined />}
                          onClick={handleSendMessage}
                          loading={sending}
                          disabled={!inputValue.trim() || !connected}
                          className="send-btn"
                        >
                          发送
                        </Button>
                      </div>
                    </div>
                  )}
                </div>

                {showKnowledgePanel && (
                  <div style={{
                    flex: '0 0 40%',
                    borderLeft: '1px solid #f0f0f0',
                    display: 'flex',
                    flexDirection: 'column'
                  }}>
                    <div style={{ padding: 16, borderBottom: '1px solid #f0f0f0' }}>
                      <Input.Search
                        placeholder="搜索知识库..."
                        onSearch={handleSearchKnowledge}
                        enterButton
                        loading={knowledgeLoading}
                      />
                    </div>

                    <div style={{ flex: 1, overflowY: 'auto' }} className="scrollbar-thin">
                      {knowledgeSearchResults.length > 0 ? (
                        <List
                          dataSource={knowledgeSearchResults}
                          renderItem={(item) => (
                            <List.Item
                              style={{ padding: '12px 16px', cursor: 'pointer' }}
                              onClick={() => {
                                setInputValue(`【${item.title}】\n${item.summary || ''}`);
                              }}
                            >
                              <List.Item.Meta
                                title={<Text strong>{item.title}</Text>}
                                description={
                                  <div>
                                    <Text type="secondary" className="truncate-2" style={{ display: 'block' }}>
                                      {item.summary || '暂无摘要'}
                                    </Text>
                                    <div style={{ marginTop: 8 }}>
                                      <Space>
                                        {item.tags?.slice(0, 3).map((tag, i) => (
                                          <Tag key={i} size="small">{tag}</Tag>
                                        ))}
                                      </Space>
                                    </div>
                                  </div>
                                }
                              />
                            </List.Item>
                          )}
                        />
                      ) : (
                        <Empty description="搜索知识库获取相关答案" style={{ marginTop: 50 }} />
                      )}
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: '#fafafa'
            }}>
              <MessageOutlined style={{ fontSize: 64, color: '#d9d9d9', marginBottom: 16 }} />
              <Text type="secondary" style={{ fontSize: 16 }}>
                选择一个会话开始对话，或创建新会话
              </Text>
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={handleCreateConversation}
                style={{ marginTop: 24 }}
              >
                创建新会话
              </Button>
            </div>
          )}
        </Content>
      </Layout>

      <Modal
        title="转为工单"
        open={showConvertModal}
        onCancel={() => setShowConvertModal(false)}
        footer={null}
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={handleConvertToTicket}
          initialValues={{
            title: currentConversation?.subject,
            priority: currentConversation?.priority || 'medium'
          }}
        >
          <Form.Item
            name="title"
            label="工单标题"
            rules={[{ required: true, message: '请输入工单标题' }]}
          >
            <Input placeholder="请输入工单标题" />
          </Form.Item>

          <Form.Item
            name="description"
            label="问题描述"
          >
            <Input.TextArea rows={4} placeholder="请输入问题描述" />
          </Form.Item>

          <Form.Item
            name="priority"
            label="优先级"
          >
            <Select>
              <Option value="low">低</Option>
              <Option value="medium">中</Option>
              <Option value="high">高</Option>
              <Option value="urgent">紧急</Option>
            </Select>
          </Form.Item>

          <Form.Item style={{ textAlign: 'right', marginBottom: 0 }}>
            <Space>
              <Button onClick={() => setShowConvertModal(false)}>取消</Button>
              <Button type="primary" htmlType="submit">确认创建</Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default ConversationPage;