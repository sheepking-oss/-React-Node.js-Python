import React, { useState, useEffect } from 'react';
import { Row, Col, Card, Statistic, Table, Tag, Progress, List, Avatar, Button, Space, Typography, Empty, Spin } from 'antd';
import {
  MessageOutlined,
  FileTextOutlined,
  ClockCircleOutlined,
  CheckCircleOutlined,
  WarningOutlined,
  TeamOutlined,
  RiseOutlined,
  ArrowUpOutlined,
  ArrowDownOutlined
} from '@ant-design/icons';
import { Link } from 'react-router-dom';
import { statsApi, ticketApi, conversationApi } from '../utils/api';

const { Title, Text } = Typography;

const Dashboard = () => {
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState(null);
  const [recentTickets, setRecentTickets] = useState([]);
  const [recentConversations, setRecentConversations] = useState([]);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [overviewRes, ticketsRes, conversationsRes] = await Promise.all([
        statsApi.getOverview(),
        ticketApi.getAll({ limit: 5, sortBy: 'createdAt', sortOrder: 'desc' }),
        conversationApi.getAll({ limit: 5 })
      ]);

      setOverview(overviewRes.data);
      setRecentTickets(ticketsRes.data.tickets || []);
      setRecentConversations(conversationsRes.data.conversations || []);
    } catch (error) {
      console.error('Failed to fetch dashboard data:', error);
    } finally {
      setLoading(false);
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
      pending: '待回复',
      'on-hold': '暂停',
      escalated: '已升级',
      solved: '已解决',
      closed: '已关闭'
    };
    return texts[status] || status;
  };

  const ticketColumns = [
    {
      title: '工单编号',
      dataIndex: 'ticketNumber',
      key: 'ticketNumber',
      render: (text, record) => (
        <Link to={`/tickets/${record._id}`}>
          <Text strong>{text}</Text>
        </Link>
      )
    },
    {
      title: '标题',
      dataIndex: 'title',
      key: 'title',
      render: (text) => <span className="truncate" style={{ maxWidth: 200 }}>{text}</span>
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      render: (status) => (
        <Tag color={getStatusColor(status)}>
          {getStatusText(status)}
        </Tag>
      )
    },
    {
      title: '优先级',
      dataIndex: 'priority',
      key: 'priority',
      render: (priority) => (
        <Tag color={getPriorityColor(priority)}>
          {priority === 'urgent' ? '紧急' : priority === 'high' ? '高' : priority === 'medium' ? '中' : '低'}
        </Tag>
      )
    }
  ];

  const statCards = [
    {
      title: '今日工单',
      value: overview?.overview?.todayTickets || 0,
      icon: <FileTextOutlined />,
      color: '#1890ff',
      change: '+12%',
      trend: 'up'
    },
    {
      title: '待处理工单',
      value: overview?.overview?.openTickets || 0,
      icon: <ClockCircleOutlined />,
      color: '#faad14',
      change: '-5%',
      trend: 'down'
    },
    {
      title: '活跃会话',
      value: overview?.overview?.activeConversations || 0,
      icon: <MessageOutlined />,
      color: '#52c41a',
      change: '+8%',
      trend: 'up'
    },
    {
      title: '满意度',
      value: `${overview?.overview?.satisfactionScore || 0}/5`,
      icon: <CheckCircleOutlined />,
      color: '#722ed1',
      suffix: ''
    }
  ];

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: '50px' }}>
        <Spin size="large" />
      </div>
    );
  }

  return (
    <div>
      <Title level={3} style={{ marginBottom: 24 }}>工作台</Title>

      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        {statCards.map((card, index) => (
          <Col xs={24} sm={12} lg={6} key={index}>
            <Card className="card-hover">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>
                    {card.title}
                  </Text>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                    <span style={{ fontSize: 28, fontWeight: 'bold' }}>
                      {card.value}
                      {card.suffix !== undefined && card.suffix}
                    </span>
                    {card.trend && (
                      <span style={{
                        color: card.trend === 'up' ? '#52c41a' : '#ff4d4f',
                        fontSize: 12
                      }}>
                        {card.trend === 'up' ? <ArrowUpOutlined /> : <ArrowDownOutlined />}
                        {card.change}
                      </span>
                    )}
                  </div>
                </div>
                <div style={{
                  width: 48,
                  height: 48,
                  borderRadius: 8,
                  backgroundColor: `${card.color}15`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 24,
                  color: card.color
                }}>
                  {card.icon}
                </div>
              </div>
            </Card>
          </Col>
        ))}
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <Card
            title="最近工单"
            extra={
              <Link to="/tickets">
                <Button type="link" size="small">查看全部</Button>
              </Link>
            }
          >
            {recentTickets.length > 0 ? (
              <Table
                columns={ticketColumns}
                dataSource={recentTickets}
                rowKey="_id"
                pagination={false}
                size="small"
              />
            ) : (
              <Empty description="暂无工单" />
            )}
          </Card>
        </Col>

        <Col xs={24} lg={12}>
          <Card
            title="最近会话"
            extra={
              <Link to="/conversations">
                <Button type="link" size="small">查看全部</Button>
              </Link>
            }
          >
            {recentConversations.length > 0 ? (
              <List
                dataSource={recentConversations}
                renderItem={(item) => (
                  <List.Item>
                    <List.Item.Meta
                      avatar={
                        <Avatar style={{ backgroundColor: '#1890ff' }}>
                          {item.customerId?.name?.charAt(0) || 'C'}
                        </Avatar>
                      }
                      title={
                        <Link to={`/conversations/${item._id}`}>
                          {item.subject || '新会话'}
                        </Link>
                      }
                      description={
                        <span className="truncate" style={{ maxWidth: 300 }}>
                          {item.lastMessage || '暂无消息'}
                        </span>
                      }
                    />
                    <div>
                      <Tag color={item.status === 'active' ? 'green' : 'default'}>
                        {item.status === 'active' ? '进行中' : item.status === 'pending' ? '等待中' : '已结束'}
                      </Tag>
                    </div>
                  </List.Item>
                )}
              />
            ) : (
              <Empty description="暂将会话" />
            )}
          </Card>
        </Col>
      </Row>

      <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
        <Col xs={24} lg={12}>
          <Card title="客服状态">
            <List>
              <List.Item>
                <List.Item.Meta
                  avatar={<div style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: '#52c41a' }} />}
                  title={
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <TeamOutlined style={{ color: '#52c41a' }} />
                      在线客服
                    </span>
                  }
                  description={`当前有 ${overview?.overview?.onlineAgents || 0} 名客服在线`}
                />
                <Progress
                  type="circle"
                  percent={Math.round((overview?.overview?.onlineAgents || 0) / (overview?.overview?.totalAgents || 1) * 100)}
                  width={60}
                />
              </List.Item>
              <List.Item>
                <List.Item.Meta
                  avatar={<div style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: '#faad14' }} />}
                  title={
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <WarningOutlined style={{ color: '#faad14' }} />
                      SLA 预警
                    </span>
                  }
                  description={`有 ${overview?.overview?.breachedTickets || 0} 个工单即将超时`}
                />
                <Tag color="orange">需要关注</Tag>
              </List.Item>
            </List>
          </Card>
        </Col>

        <Col xs={24} lg={12}>
          <Card title="快速操作">
            <Row gutter={[8, 8]}>
              <Col span={12}>
                <Link to="/tickets">
                  <Button block icon={<FileTextOutlined />}>
                    新建工单
                  </Button>
                </Link>
              </Col>
              <Col span={12}>
                <Link to="/conversations">
                  <Button block icon={<MessageOutlined />}>
                    查看会话
                  </Button>
                </Link>
              </Col>
              <Col span={12}>
                <Link to="/knowledge">
                  <Button block icon={<BookOutlined />}>
                    知识库
                  </Button>
                </Link>
              </Col>
              <Col span={12}>
                <Link to="/stats">
                  <Button block icon={<BarChartOutlined />}>
                    统计报表
                  </Button>
                </Link>
              </Col>
            </Row>
          </Card>
        </Col>
      </Row>
    </div>
  );
};

export default Dashboard;