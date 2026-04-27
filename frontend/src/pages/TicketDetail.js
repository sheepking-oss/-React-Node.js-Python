import React, { useState, useEffect, useRef } from 'react';
import {
  Card,
  Typography,
  Tag,
  Button,
  Space,
  Divider,
  Descriptions,
  Timeline,
  Avatar,
  Input,
  Form,
  Select,
  Modal,
  message,
  Empty,
  Spin,
  Tabs,
  List,
  Badge,
  Popconfirm,
  Drawer,
  Rate,
  Dropdown,
  Menu,
  Tooltip
} from 'antd';
import {
  ArrowLeftOutlined,
  EditOutlined,
  CheckCircleOutlined,
  UserOutlined,
  ClockCircleOutlined,
  TagOutlined,
  MessageOutlined,
  BookOutlined,
  PlusOutlined,
  SendOutlined,
  ReloadOutlined,
  MoreOutlined,
  TransferOutlined,
  WarningOutlined,
  FileTextOutlined,
  CustomerServiceOutlined
} from '@ant-design/icons';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { ticketApi, agentApi, conversationApi, knowledgeApi } from '../utils/api';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import 'dayjs/locale/zh-cn';

dayjs.extend(relativeTime);
dayjs.locale('zh-cn');

const { Title, Text, Paragraph } = Typography;
const { TextArea } = Input;
const { Option } = Select;
const { TabPane } = Tabs;

const TicketDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, isAgent, isAdmin } = useAuth();
  const [loading, setLoading] = useState(false);
  const [ticket, setTicket] = useState(null);
  const [history, setHistory] = useState([]);
  const [agents, setAgents] = useState([]);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [showReassignModal, setShowReassignModal] = useState(false);
  const [showSatisfactionModal, setShowSatisfactionModal] = useState(false);
  const [showKnowledgeDrawer, setShowKnowledgeDrawer] = useState(false);
  const [form] = Form.useForm();
  const [assignForm] = Form.useForm();
  const [knowledgeSearchValue, setKnowledgeSearchValue] = useState('');
  const [knowledgeResults, setKnowledgeResults] = useState([]);
  const [knowledgeLoading, setKnowledgeLoading] = useState(false);
  const [satisfactionForm] = Form.useForm();
  const messagesEndRef = useRef(null);

  useEffect(() => {
    if (id) {
      fetchTicketDetail();
      fetchTicketHistory();
      if (isAgent || isAdmin) {
        fetchAgents();
      }
    }
  }, [id]);

  const fetchTicketDetail = async () => {
    try {
      setLoading(true);
      const response = await ticketApi.getById(id);
      setTicket(response.data.ticket);
    } catch (error) {
      console.error('Failed to fetch ticket:', error);
      message.error('获取工单详情失败');
    } finally {
      setLoading(false);
    }
  };

  const fetchTicketHistory = async () => {
    try {
      const response = await ticketApi.getHistory(id);
      setHistory(response.data.history || []);
    } catch (error) {
      console.error('Failed to fetch history:', error);
    }
  };

  const fetchAgents = async () => {
    try {
      const response = await agentApi.getAll();
      setAgents(response.data.agents || []);
    } catch (error) {
      console.error('Failed to fetch agents:', error);
    }
  };

  const searchKnowledge = async (query) => {
    if (!query.trim()) {
      setKnowledgeResults([]);
      return;
    }

    try {
      setKnowledgeLoading(true);
      const response = await knowledgeApi.search(query, { limit: 10 });
      setKnowledgeResults(response.data.results || []);
    } catch (error) {
      console.error('Failed to search knowledge:', error);
    } finally {
      setKnowledgeLoading(false);
    }
  };

  const handleStatusChange = async (newStatus, reason) => {
    try {
      await ticketApi.updateStatus(id, {
        status: newStatus,
        reason
      });
      message.success('状态更新成功');
      fetchTicketDetail();
      fetchTicketHistory();
    } catch (error) {
      message.error('状态更新失败');
    }
  };

  const handleAssign = async (values) => {
    try {
      await ticketApi.assign(id, {
        assigneeId: values.assigneeId
      });
      message.success('分配成功');
      setShowAssignModal(false);
      assignForm.resetFields();
      fetchTicketDetail();
      fetchTicketHistory();
    } catch (error) {
      message.error('分配失败');
    }
  };

  const handleReassign = async (values) => {
    try {
      await ticketApi.reassign(id, {
        newAssigneeId: values.newAssigneeId,
        reason: values.reason
      });
      message.success('转派成功');
      setShowReassignModal(false);
      fetchTicketDetail();
      fetchTicketHistory();
    } catch (error) {
      message.error('转派失败');
    }
  };

  const handleSatisfactionSubmit = async (values) => {
    try {
      await ticketApi.submitSatisfaction(id, {
        score: values.score,
        comment: values.comment
      });
      message.success('满意度评价提交成功');
      setShowSatisfactionModal(false);
      fetchTicketDetail();
    } catch (error) {
      message.error('提交失败');
    }
  };

  const handleEscalate = async (reason) => {
    try {
      await ticketApi.escalate(id, {
        reason,
        targetGroup: 'escalation'
      });
      message.success('工单已升级');
      fetchTicketDetail();
      fetchTicketHistory();
    } catch (error) {
      message.error('升级失败');
    }
  };

  const handleLinkKnowledge = async (knowledgeId) => {
    try {
      await ticketApi.linkKnowledge(id, {
        knowledgeId,
        helpful: true
      });
      message.success('知识已关联');
      fetchTicketDetail();
    } catch (error) {
      message.error('关联失败');
    }
  };

  const getStatusColor = (status) => {
    const colors = {
      new: 'blue',
      open: 'green',
      pending: 'orange',
      'on-hold': 'default',
      escalated: 'red',
      solved: 'purple',
      closed: 'default'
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

  const getStatusText = (status) => {
    const texts = {
      new: '新建',
      open: '处理中',
      pending: '待客户回复',
      'on-hold': '暂停',
      escalated: '已升级',
      solved: '已解决',
      closed: '已关闭'
    };
    return texts[status] || status;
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

  const getValidTransitions = (currentStatus) => {
    const transitions = {
      new: [
        { status: 'open', label: '开始处理', icon: <CheckCircleOutlined /> },
        { status: 'closed', label: '关闭', icon: <CheckCircleOutlined /> }
      ],
      open: [
        { status: 'pending', label: '等待客户', icon: <ClockCircleOutlined /> },
        { status: 'solved', label: '标记解决', icon: <CheckCircleOutlined /> },
        { status: 'closed', label: '关闭', icon: <CheckCircleOutlined /> },
        { status: 'on-hold', label: '暂停', icon: <ClockCircleOutlined /> }
      ],
      pending: [
        { status: 'open', label: '继续处理', icon: <CheckCircleOutlined /> },
        { status: 'solved', label: '标记解决', icon: <CheckCircleOutlined /> },
        { status: 'closed', label: '关闭', icon: <CheckCircleOutlined /> }
      ],
      'on-hold': [
        { status: 'open', label: '恢复处理', icon: <CheckCircleOutlined /> },
        { status: 'closed', label: '关闭', icon: <CheckCircleOutlined /> }
      ],
      escalated: [
        { status: 'open', label: '继续处理', icon: <CheckCircleOutlined /> },
        { status: 'solved', label: '标记解决', icon: <CheckCircleOutlined /> },
        { status: 'closed', label: '关闭', icon: <CheckCircleOutlined /> }
      ],
      solved: [
        { status: 'open', label: '重新打开', icon: <EditOutlined /> },
        { status: 'closed', label: '关闭', icon: <CheckCircleOutlined /> }
      ],
      closed: [
        { status: 'open', label: '重新打开', icon: <EditOutlined /> }
      ]
    };
    return transitions[currentStatus] || [];
  };

  const actionMenu = (
    <Menu>
      <Menu.Item key="escalate" icon={<WarningOutlined />} onClick={() => {
        Modal.confirm({
          title: '升级工单',
          content: (
            <Form layout="vertical">
              <Form.Item label="升级原因" name="reason">
                <TextArea rows={3} placeholder="请输入升级原因" />
              </Form.Item>
            </Form>
          ),
          onOk: () => handleEscalate('需要更高级别的支持')
        });
      }}>
        升级工单
      </Menu.Item>
      <Menu.Item key="edit" icon={<EditOutlined />} onClick={() => setShowEditModal(true)}>
        编辑工单
      </Menu.Item>
      <Menu.Item key="history" icon={<ReloadOutlined />} onClick={fetchTicketDetail}>
        刷新
      </Menu.Item>
    </Menu>
  );

  if (loading && !ticket) {
    return (
      <div style={{ textAlign: 'center', padding: '100px' }}>
        <Spin size="large" />
      </div>
    );
  }

  if (!ticket) {
    return (
      <Empty description="工单不存在" />
    );
  }

  return (
    <div>
      <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <Button
            icon={<ArrowLeftOutlined />}
            onClick={() => navigate('/tickets')}
          >
            返回列表
          </Button>
          <div>
            <Title level={4} style={{ margin: 0 }}>
              {ticket.title}
            </Title>
            <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
              <Tag color={getStatusColor(ticket.status)}>
                {getStatusText(ticket.status)}
              </Tag>
              <Tag color={getPriorityColor(ticket.priority)}>
                优先级: {getPriorityText(ticket.priority)}
              </Tag>
              <Text type="secondary">
                工单编号: {ticket.ticketNumber}
              </Text>
            </div>
          </div>
        </div>

        <Space>
          <Button
            icon={<ReloadOutlined />}
            onClick={fetchTicketDetail}
          >
            刷新
          </Button>

          {isAgent && ticket.status !== 'closed' && (
            <>
              {!ticket.assigneeId && (
                <Button
                  type="primary"
                  onClick={() => setShowAssignModal(true)}
                >
                  分配工单
                </Button>
              )}

              {ticket.assigneeId && (
                <Button
                  onClick={() => setShowReassignModal(true)}
                >
                  转派
                </Button>
              )}

              <Dropdown overlay={actionMenu} placement="bottomRight">
                <Button icon={<MoreOutlined />}>
                  更多操作
                </Button>
              </Dropdown>
            </>
          )}

          {!isAgent && (ticket.status === 'solved' || ticket.status === 'closed') && !ticket.satisfaction?.score && (
            <Button
              type="primary"
              onClick={() => setShowSatisfactionModal(true)}
            >
              评价服务
            </Button>
          )}
        </Space>
      </div>

      {isAgent && ticket.status !== 'closed' && (
        <Card style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Text type="secondary" style={{ marginRight: 8 }}>更改状态:</Text>
            {getValidTransitions(ticket.status).map((transition) => (
              <Tooltip key={transition.status} title={transition.label}>
                <Button
                  size="small"
                  icon={transition.icon}
                  onClick={() => {
                    if (transition.status === 'solved' || transition.status === 'closed') {
                      Modal.confirm({
                        title: `确认${transition.label}`,
                        content: (
                          <Form layout="vertical">
                            <Form.Item label="备注" name="note">
                              <TextArea rows={2} placeholder="选填" />
                            </Form.Item>
                          </Form>
                        ),
                        onOk: () => handleStatusChange(transition.status, transition.label)
                      });
                    } else {
                      handleStatusChange(transition.status, transition.label);
                    }
                  }}
                >
                  {transition.label}
                </Button>
              </Tooltip>
            ))}
          </div>
        </Card>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 300px', gap: 16 }}>
        <div>
          <Card title="工单详情">
            <Tabs defaultActiveKey="info">
              <TabPane tab="基本信息" key="info">
                <Descriptions column={2} bordered size="small">
                  <Descriptions.Item label="工单编号">{ticket.ticketNumber}</Descriptions.Item>
                  <Descriptions.Item label="状态">
                    <Tag color={getStatusColor(ticket.status)}>
                      {getStatusText(ticket.status)}
                    </Tag>
                  </Descriptions.Item>
                  <Descriptions.Item label="优先级">
                    <Tag color={getPriorityColor(ticket.priority)}>
                      {getPriorityText(ticket.priority)}
                    </Tag>
                  </Descriptions.Item>
                  <Descriptions.Item label="分类">{ticket.category || '未分类'}</Descriptions.Item>
                  <Descriptions.Item label="客户">
                    {ticket.customerId?.name || '未知'}
                  </Descriptions.Item>
                  <Descriptions.Item label="负责人">
                    {ticket.assigneeId?.name || (
                      <Tag color="default">未分配</Tag>
                    )}
                  </Descriptions.Item>
                  <Descriptions.Item label="创建时间">
                    {dayjs(ticket.createdAt).format('YYYY-MM-DD HH:mm')}
                  </Descriptions.Item>
                  <Descriptions.Item label="更新时间">
                    {dayjs(ticket.updatedAt).format('YYYY-MM-DD HH:mm')}
                  </Descriptions.Item>
                  {ticket.closedAt && (
                    <Descriptions.Item label="关闭时间" span={2}>
                      {dayjs(ticket.closedAt).format('YYYY-MM-DD HH:mm')}
                    </Descriptions.Item>
                  )}
                  <Descriptions.Item label="标签" span={2}>
                    {ticket.tags?.length > 0 ? (
                      <Space wrap>
                        {ticket.tags.map((tag, i) => (
                          <Tag key={i}>{tag}</Tag>
                        ))}
                      </Space>
                    ) : (
                      <Text type="secondary">无标签</Text>
                    )}
                  </Descriptions.Item>
                </Descriptions>

                <Divider />

                <div>
                  <Text strong>问题描述:</Text>
                  <Paragraph style={{ marginTop: 8, whiteSpace: 'pre-wrap' }}>
                    {ticket.description}
                  </Paragraph>
                </div>
              </TabPane>

              <TabPane tab="SLA 信息" key="sla">
                {ticket.sla && (
                  <Descriptions column={2} bordered>
                    <Descriptions.Item label="首次响应截止时间">
                      {ticket.sla.firstResponseDeadline ? (
                        dayjs(ticket.sla.firstResponseDeadline).format('YYYY-MM-DD HH:mm')
                      ) : '-'}
                    </Descriptions.Item>
                    <Descriptions.Item label="实际首次响应时间">
                      {ticket.sla.firstResponseAt ? (
                        dayjs(ticket.sla.firstResponseAt).format('YYYY-MM-DD HH:mm')
                      ) : '-'}
                    </Descriptions.Item>
                    <Descriptions.Item label="解决截止时间">
                      {ticket.sla.resolutionDeadline ? (
                        dayjs(ticket.sla.resolutionDeadline).format('YYYY-MM-DD HH:mm')
                      ) : '-'}
                    </Descriptions.Item>
                    <Descriptions.Item label="实际解决时间">
                      {ticket.sla.resolvedAt ? (
                        dayjs(ticket.sla.resolvedAt).format('YYYY-MM-DD HH:mm')
                      ) : '-'}
                    </Descriptions.Item>
                    <Descriptions.Item label="SLA状态">
                      <Tag color={ticket.sla.isBreached ? 'red' : 'green'}>
                        {ticket.sla.isBreached ? '已超时' : '正常'}
                      </Tag>
                    </Descriptions.Item>
                    <Descriptions.Item label="实际解决时间(分钟)">
                      {ticket.sla.actualResolutionTime || '-'}
                    </Descriptions.Item>
                  </Descriptions>
                )}
              </TabPane>

              <TabPane tab="满意度" key="satisfaction">
                {ticket.satisfaction?.score ? (
                  <div style={{ textAlign: 'center', padding: 24 }}>
                    <div style={{ fontSize: 48, marginBottom: 16 }}>
                      {ticket.satisfaction.score}/5
                    </div>
                    <Rate disabled value={ticket.satisfaction.score} />
                    {ticket.satisfaction.comment && (
                      <Paragraph style={{ marginTop: 16 }}>
                        {ticket.satisfaction.comment}
                      </Paragraph>
                    )}
                    <Text type="secondary" style={{ display: 'block', marginTop: 8 }}>
                      评价时间: {dayjs(ticket.satisfaction.submittedAt).format('YYYY-MM-DD HH:mm')}
                    </Text>
                  </div>
                ) : (
                  <Empty description="暂无满意度评价" />
                )}
              </TabPane>
            </Tabs>
          </Card>

          <Card title="处理记录" style={{ marginTop: 16 }}>
            {history.length > 0 ? (
              <Timeline>
                {history.map((item, index) => (
                  <Timeline.Item
                    key={index}
                    color={item.type === 'status' ? 'blue' : 'green'}
                  >
                    <div>
                      <Text strong>
                        {item.type === 'status'
                          ? `状态变更: ${getStatusText(item.status)}`
                          : `分配给: ${item.assignee?.name || '未知'}`
                        }
                      </Text>
                    </div>
                    {item.reason && (
                      <Text type="secondary" style={{ display: 'block' }}>
                        原因: {item.reason}
                      </Text>
                    )}
                    <div style={{ marginTop: 4 }}>
                      <Text type="secondary">
                        操作人: {item.changedBy?.name || item.assignedBy?.name || '系统'}
                      </Text>
                      <Text type="secondary" style={{ marginLeft: 16 }}>
                        时间: {dayjs(item.changedAt || item.assignedAt).format('YYYY-MM-DD HH:mm')}
                      </Text>
                    </div>
                  </Timeline.Item>
                ))}
              </Timeline>
            ) : (
              <Empty description="暂无处理记录" />
            )}
          </Card>
        </div>

        <div>
          <Card
            title={
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span><BookOutlined /> 关联知识</span>
                <Button
                  type="link"
                  size="small"
                  onClick={() => setShowKnowledgeDrawer(true)}
                >
                  搜索知识库
                </Button>
              </div>
            }
            style={{ marginBottom: 16 }}
          >
            {ticket.linkedKnowledge?.length > 0 ? (
              <List
                dataSource={ticket.linkedKnowledge}
                renderItem={(item) => (
                  <List.Item>
                    <List.Item.Meta
                      title={item.knowledgeId?.title || '未知文章'}
                      description={
                        <div>
                          <Text type="secondary">
                            推荐来源: {item.recommendedBy === 'ai' ? 'AI推荐' : item.recommendedBy === 'agent' ? '客服推荐' : '客户选择'}
                          </Text>
                          {item.helpful !== undefined && (
                            <Tag color={item.helpful ? 'green' : 'default'} style={{ marginLeft: 8 }}>
                              {item.helpful ? '有帮助' : '无帮助'}
                            </Tag>
                          )}
                        </div>
                      }
                    />
                  </List.Item>
                )}
              />
            ) : (
              <Empty description="暂未关联知识" />
            )}
          </Card>

          <Card title="工单统计" style={{ marginBottom: 16 }}>
            <List>
              <List.Item>
                <List.Item.Meta
                  title="创建时长"
                  description={dayjs(ticket.createdAt).fromNow()}
                />
              </List.Item>
              {ticket.sla?.actualResolutionTime && (
                <List.Item>
                  <List.Item.Meta
                    title="解决用时"
                    description={`${ticket.sla.actualResolutionTime} 分钟`}
                  />
                </List.Item>
              )}
              <List.Item>
                <List.Item.Meta
                  title="状态变更次数"
                  description={ticket.statusHistory?.length || 0}
                />
              </List.Item>
              {ticket.assignmentHistory?.length > 0 && (
                <List.Item>
                  <List.Item.Meta
                    title="分配次数"
                    description={ticket.assignmentHistory.length}
                  />
                </List.Item>
              )}
            </List>
          </Card>

          {ticket.conversationId && (
            <Card>
              <Button
                type="primary"
                block
                icon={<MessageOutlined />}
                onClick={() => navigate(`/conversations/${ticket.conversationId}`)}
              >
                查看相关会话
              </Button>
            </Card>
          )}
        </div>
      </div>

      <Modal
        title="分配工单"
        open={showAssignModal}
        onCancel={() => setShowAssignModal(false)}
        footer={null}
      >
        <Form
          form={assignForm}
          layout="vertical"
          onFinish={handleAssign}
        >
          <Form.Item
            name="assigneeId"
            label="选择负责人"
            rules={[{ required: true, message: '请选择负责人' }]}
          >
            <Select placeholder="请选择客服">
              {agents.filter(a => a.status === 'online').map(agent => (
                <Option key={agent._id} value={agent._id}>
                  {agent.name} (当前负载: {agent.currentLoad || 0})
                </Option>
              ))}
            </Select>
          </Form.Item>

          <Form.Item style={{ textAlign: 'right', marginBottom: 0 }}>
            <Space>
              <Button onClick={() => setShowAssignModal(false)}>取消</Button>
              <Button type="primary" htmlType="submit">确认分配</Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="转派工单"
        open={showReassignModal}
        onCancel={() => setShowReassignModal(false)}
        footer={null}
      >
        <Form
          layout="vertical"
          onFinish={handleReassign}
        >
          <Form.Item
            name="newAssigneeId"
            label="转派给"
            rules={[{ required: true, message: '请选择目标客服' }]}
          >
            <Select placeholder="请选择目标客服">
              {agents
                .filter(a => a._id !== ticket.assigneeId?._id)
                .map(agent => (
                  <Option key={agent._id} value={agent._id}>
                    {agent.name} (当前负载: {agent.currentLoad || 0})
                  </Option>
                ))}
            </Select>
          </Form.Item>

          <Form.Item
            name="reason"
            label="转派原因"
            rules={[{ required: true, message: '请输入转派原因' }]}
          >
            <TextArea rows={3} placeholder="请输入转派原因" />
          </Form.Item>

          <Form.Item style={{ textAlign: 'right', marginBottom: 0 }}>
            <Space>
              <Button onClick={() => setShowReassignModal(false)}>取消</Button>
              <Button type="primary" htmlType="submit">确认转派</Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="评价服务"
        open={showSatisfactionModal}
        onCancel={() => setShowSatisfactionModal(false)}
        footer={null}
      >
        <Form
          form={satisfactionForm}
          layout="vertical"
          onFinish={handleSatisfactionSubmit}
        >
          <Form.Item
            name="score"
            label="满意度评分"
            rules={[{ required: true, message: '请选择评分' }]}
          >
            <Rate />
          </Form.Item>

          <Form.Item
            name="comment"
            label="评价内容"
          >
            <TextArea rows={4} placeholder="请输入您的评价（选填）" />
          </Form.Item>

          <Form.Item style={{ textAlign: 'right', marginBottom: 0 }}>
            <Space>
              <Button onClick={() => setShowSatisfactionModal(false)}>取消</Button>
              <Button type="primary" htmlType="submit">提交评价</Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      <Drawer
        title="搜索知识库"
        placement="right"
        onClose={() => setShowKnowledgeDrawer(false)}
        open={showKnowledgeDrawer}
        width={400}
      >
        <Input.Search
          placeholder="输入关键词搜索..."
          onSearch={searchKnowledge}
          enterButton
          loading={knowledgeLoading}
          style={{ marginBottom: 16 }}
        />

        {knowledgeResults.length > 0 ? (
          <List
            dataSource={knowledgeResults}
            renderItem={(item) => (
              <List.Item
                actions={[
                  <Button
                    type="link"
                    size="small"
                    onClick={() => handleLinkKnowledge(item._id)}
                  >
                    关联
                  </Button>
                ]}
              >
                <List.Item.Meta
                  title={<Text strong>{item.title}</Text>}
                  description={
                    <div>
                      <Text type="secondary" className="truncate-2">
                        {item.summary || '暂无摘要'}
                      </Text>
                      <div style={{ marginTop: 8 }}>
                        <Space size="small">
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
          <Empty description="输入关键词搜索相关知识" />
        )}
      </Drawer>
    </div>
  );
};

export default TicketDetail;