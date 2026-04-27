import React, { useState, useEffect } from 'react';
import {
  Card,
  Row,
  Col,
  Statistic,
  Select,
  DatePicker,
  Typography,
  Table,
  Tag,
  Empty,
  Spin,
  Divider,
  Tabs
} from 'antd';
import {
  RiseOutlined,
  FallOutlined,
  FileTextOutlined,
  MessageOutlined,
  UserOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  WarningOutlined,
  StarOutlined,
  TeamOutlined
} from '@ant-design/icons';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area
} from 'recharts';
import { statsApi } from '../utils/api';
import dayjs from 'dayjs';

const { Title, Text } = Typography;
const { RangePicker } = DatePicker;
const { Option } = Select;
const { TabPane } = Tabs;

const COLORS = ['#1890ff', '#52c41a', '#faad14', '#ff4d4f', '#722ed1', '#13c2c2', '#eb2f96'];

const Stats = () => {
  const [loading, setLoading] = useState(false);
  const [overview, setOverview] = useState(null);
  const [ticketTrend, setTicketTrend] = useState([]);
  const [agentPerformance, setAgentPerformance] = useState([]);
  const [satisfactionTrend, setSatisfactionTrend] = useState([]);
  const [knowledgeStats, setKnowledgeStats] = useState(null);
  const [period, setPeriod] = useState('week');
  const [dateRange, setDateRange] = useState(null);

  useEffect(() => {
    fetchAllStats();
  }, [period, dateRange]);

  const fetchAllStats = async () => {
    try {
      setLoading(true);
      const params = {
        period,
        ...(dateRange && dateRange.length === 2 && {
          startDate: dateRange[0].toISOString(),
          endDate: dateRange[1].toISOString()
        })
      };

      const [overviewRes, ticketTrendRes, agentPerfRes, satisfactionRes, knowledgeRes] = await Promise.all([
        statsApi.getOverview(),
        statsApi.getTicketTrend(params),
        statsApi.getAgentPerformance(params),
        statsApi.getSatisfactionTrend(params),
        statsApi.getKnowledgeStats()
      ]);

      setOverview(overviewRes.data);
      setTicketTrend(ticketTrendRes.data.trends || []);
      setAgentPerformance(agentPerfRes.data.agentPerformance || []);
      setSatisfactionTrend(satisfactionRes.data.trends || []);
      setKnowledgeStats(knowledgeRes.data);
    } catch (error) {
      console.error('Failed to fetch stats:', error);
    } finally {
      setLoading(false);
    }
  };

  const generateMockTrendData = () => {
    const data = [];
    for (let i = 6; i >= 0; i--) {
      const date = dayjs().subtract(i, 'day');
      data.push({
        date: date.format('MM-DD'),
        total: Math.floor(Math.random() * 30) + 10,
        solved: Math.floor(Math.random() * 25) + 5,
        breached: Math.floor(Math.random() * 5)
      });
    }
    return data;
  };

  const generateMockSatisfactionData = () => {
    const data = [];
    for (let i = 6; i >= 0; i--) {
      const date = dayjs().subtract(i, 'day');
      data.push({
        date: date.format('MM-DD'),
        avgScore: 3.5 + Math.random() * 1.5,
        totalResponses: Math.floor(Math.random() * 20) + 5
      });
    }
    return data;
  };

  const generateMockStatusData = () => {
    return [
      { name: '新建', value: overview?.overview?.openTickets || 15 },
      { name: '处理中', value: overview?.overview?.openTickets || 25 },
      { name: '待回复', value: overview?.overview?.pendingTickets || 10 },
      { name: '已解决', value: overview?.overview?.solvedTickets || 50 },
      { name: '已关闭', value: overview?.overview?.closedTickets || 30 }
    ];
  };

  const trendData = ticketTrend.length > 0 ? ticketTrend : generateMockTrendData();
  const satisfactionData = satisfactionTrend.length > 0 ? satisfactionTrend : generateMockSatisfactionData();
  const statusData = generateMockStatusData();

  const overviewCards = [
    {
      title: '总工单数',
      value: overview?.overview?.totalTickets || 0,
      icon: <FileTextOutlined />,
      color: '#1890ff',
      trend: '+12%',
      trendUp: true
    },
    {
      title: '待处理工单',
      value: (overview?.overview?.openTickets || 0) + (overview?.overview?.pendingTickets || 0),
      icon: <ClockCircleOutlined />,
      color: '#faad14',
      trend: '-5%',
      trendUp: false
    },
    {
      title: '活跃会话',
      value: overview?.overview?.activeConversations || 0,
      icon: <MessageOutlined />,
      color: '#52c41a',
      trend: '+8%',
      trendUp: true
    },
    {
      title: '平均满意度',
      value: `${overview?.overview?.satisfactionScore || 4.2}/5`,
      icon: <StarOutlined />,
      color: '#722ed1',
      trend: '+0.3',
      trendUp: true
    },
    {
      title: '在线客服',
      value: `${overview?.overview?.onlineAgents || 0}/${overview?.overview?.totalAgents || 5}`,
      icon: <TeamOutlined />,
      color: '#13c2c2'
    },
    {
      title: 'SLA 超时',
      value: overview?.overview?.breachedTickets || 0,
      icon: <WarningOutlined />,
      color: '#ff4d4f'
    }
  ];

  const agentColumns = [
    {
      title: '客服',
      dataIndex: 'name',
      key: 'name',
      render: (name, record) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              backgroundColor: record.status === 'online' ? '#52c41a' : '#d9d9d9'
            }}
          />
          {name}
        </div>
      )
    },
    {
      title: '工单数',
      dataIndex: 'totalTickets',
      key: 'totalTickets',
      sorter: (a, b) => a.totalTickets - b.totalTickets
    },
    {
      title: '已解决',
      dataIndex: 'solvedTickets',
      key: 'solvedTickets'
    },
    {
      title: '解决率',
      dataIndex: 'resolutionRate',
      key: 'resolutionRate',
      render: (rate) => (
        <Tag color={rate >= 80 ? 'green' : rate >= 60 ? 'orange' : 'red'}>
          {rate || 0}%
        </Tag>
      )
    },
    {
      title: '首次响应(分钟)',
      dataIndex: 'avgFirstResponseTime',
      key: 'avgFirstResponseTime',
      render: (time) => time || '-'
    },
    {
      title: '平均解决(分钟)',
      dataIndex: 'avgResolutionTime',
      key: 'avgResolutionTime',
      render: (time) => time || '-'
    },
    {
      title: '超时率',
      dataIndex: 'breachRate',
      key: 'breachRate',
      render: (rate) => (
        <Tag color={rate > 5 ? 'red' : 'default'}>
          {rate || 0}%
        </Tag>
      )
    },
    {
      title: '满意度',
      dataIndex: 'avgSatisfaction',
      key: 'avgSatisfaction',
      render: (score) => (
        <span style={{ color: score >= 4 ? '#52c41a' : score >= 3 ? '#faad14' : '#ff4d4f' }}>
          {score || '-'}
        </span>
      )
    }
  ];

  const mockAgentData = [
    {
      id: '1',
      name: '客服小王',
      status: 'online',
      skills: ['技术问题', '账户问题'],
      totalTickets: 45,
      solvedTickets: 42,
      resolutionRate: 93,
      avgFirstResponseTime: 5,
      avgResolutionTime: 45,
      breachRate: 2,
      avgSatisfaction: 4.5,
      currentLoad: 3
    },
    {
      id: '2',
      name: '客服小李',
      status: 'online',
      skills: ['支付问题', '订单问题'],
      totalTickets: 38,
      solvedTickets: 35,
      resolutionRate: 92,
      avgFirstResponseTime: 8,
      avgResolutionTime: 60,
      breachRate: 5,
      avgSatisfaction: 4.2,
      currentLoad: 2
    },
    {
      id: '3',
      name: '客服小张',
      status: 'busy',
      skills: ['技术问题'],
      totalTickets: 52,
      solvedTickets: 48,
      resolutionRate: 92,
      avgFirstResponseTime: 6,
      avgResolutionTime: 55,
      breachRate: 4,
      avgSatisfaction: 4.3,
      currentLoad: 5
    },
    {
      id: '4',
      name: '客服小陈',
      status: 'offline',
      skills: ['一般咨询'],
      totalTickets: 28,
      solvedTickets: 26,
      resolutionRate: 93,
      avgFirstResponseTime: 10,
      avgResolutionTime: 70,
      breachRate: 7,
      avgSatisfaction: 4.0,
      currentLoad: 0
    }
  ];

  const displayAgentData = agentPerformance.length > 0 ? agentPerformance : mockAgentData;

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: 100 }}>
        <Spin size="large" />
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <Title level={4} style={{ margin: 0 }}>统计报表</Title>
        <div style={{ display: 'flex', gap: 16 }}>
          <Select
            value={period}
            onChange={setPeriod}
            style={{ width: 120 }}
          >
            <Option value="day">今日</Option>
            <Option value="week">本周</Option>
            <Option value="month">本月</Option>
            <Option value="year">本年</Option>
          </Select>
          <RangePicker
            value={dateRange}
            onChange={setDateRange}
          />
        </div>
      </div>

      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        {overviewCards.map((card, index) => (
          <Col xs={12} sm={8} lg={4} key={index}>
            <Card className="card-hover">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>
                    {card.title}
                  </Text>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                    <span style={{ fontSize: 28, fontWeight: 'bold' }}>
                      {card.value}
                    </span>
                    {card.trend && (
                      <span style={{
                        color: card.trendUp ? '#52c41a' : '#ff4d4f',
                        fontSize: 12,
                        display: 'flex',
                        alignItems: 'center'
                      }}>
                        {card.trendUp ? <RiseOutlined /> : <FallOutlined />}
                        {card.trend}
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

      <Tabs defaultActiveKey="tickets">
        <TabPane tab="工单趋势" key="tickets">
          <Row gutter={[16, 16]}>
            <Col xs={24} lg={16}>
              <Card title="工单数量趋势">
                <ResponsiveContainer width="100%" height={350}>
                  <AreaChart data={trendData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="date" />
                    <YAxis />
                    <Tooltip />
                    <Legend />
                    <Area type="monotone" dataKey="total" stroke="#1890ff" fill="#1890ff" fillOpacity={0.3} name="总工单" />
                    <Area type="monotone" dataKey="solved" stroke="#52c41a" fill="#52c41a" fillOpacity={0.3} name="已解决" />
                    <Area type="monotone" dataKey="breached" stroke="#ff4d4f" fill="#ff4d4f" fillOpacity={0.3} name="超时" />
                  </AreaChart>
                </ResponsiveContainer>
              </Card>
            </Col>
            <Col xs={24} lg={8}>
              <Card title="工单状态分布">
                <ResponsiveContainer width="100%" height={350}>
                  <PieChart>
                    <Pie
                      data={statusData}
                      cx="50%"
                      cy="50%"
                      labelLine={false}
                      label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                      outerRadius={100}
                      fill="#8884d8"
                      dataKey="value"
                    >
                      {statusData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </Card>
            </Col>
          </Row>
        </TabPane>

        <TabPane tab="满意度趋势" key="satisfaction">
          <Row gutter={[16, 16]}>
            <Col xs={24} lg={16}>
              <Card title="满意度评分趋势">
                <ResponsiveContainer width="100%" height={350}>
                  <LineChart data={satisfactionData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="date" />
                    <YAxis domain={[0, 5]} />
                    <Tooltip />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="avgScore"
                      stroke="#722ed1"
                      strokeWidth={2}
                      dot={{ r: 6 }}
                      name="平均评分"
                    />
                  </LineChart>
                </ResponsiveContainer>
              </Card>
            </Col>
            <Col xs={24} lg={8}>
              <Card title="总体满意度统计">
                <div style={{ textAlign: 'center', padding: 24 }}>
                  <div style={{ fontSize: 64, fontWeight: 'bold', color: '#722ed1', marginBottom: 8 }}>
                    {satisfactionData.length > 0
                      ? (satisfactionData.reduce((sum, d) => sum + (d.avgScore || 0), 0) / satisfactionData.length).toFixed(1)
                      : '4.3'}
                  </div>
                  <Text type="secondary" style={{ fontSize: 16 }}>/ 5.0</Text>
                  <Divider />
                  <div style={{ display: 'flex', justifyContent: 'space-around' }}>
                    <div>
                      <Text type="secondary" style={{ display: 'block' }}>总评价数</Text>
                      <Text strong style={{ fontSize: 18 }}>
                        {satisfactionData.reduce((sum, d) => sum + (d.totalResponses || 0), 0) || 156}
                      </Text>
                    </div>
                    <div>
                      <Text type="secondary" style={{ display: 'block' }}>好评率</Text>
                      <Text strong style={{ fontSize: 18, color: '#52c41a' }}>
                        85%
                      </Text>
                    </div>
                  </div>
                </div>
              </Card>
            </Col>
          </Row>
        </TabPane>

        <TabPane tab="客服绩效" key="agents">
          <Card>
            <Table
              columns={agentColumns}
              dataSource={displayAgentData}
              rowKey="id"
              pagination={false}
            />
          </Card>

          <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
            <Col xs={24} lg={12}>
              <Card title="客服工单处理量对比">
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={displayAgentData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" />
                    <YAxis />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="totalTickets" fill="#1890ff" name="总工单" />
                    <Bar dataKey="solvedTickets" fill="#52c41a" name="已解决" />
                  </BarChart>
                </ResponsiveContainer>
              </Card>
            </Col>
            <Col xs={24} lg={12}>
              <Card title="客服解决率对比">
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={displayAgentData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" />
                    <YAxis domain={[0, 100]} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="resolutionRate" fill="#722ed1" name="解决率(%)" />
                    <Bar dataKey={100 - (displayAgentData[0]?.resolutionRate || 0)} fill="#e8e8e8" name="未解决率(%)" />
                  </BarChart>
                </ResponsiveContainer>
              </Card>
            </Col>
          </Row>
        </TabPane>

        <TabPane tab="知识库统计" key="knowledge">
          <Card>
            {knowledgeStats ? (
              <div>
                <Row gutter={[16, 16]}>
                  <Col xs={12} lg={6}>
                    <Statistic
                      title="总文章数"
                      value={knowledgeStats.total_articles || 0}
                      prefix={<BookOutlined />}
                    />
                  </Col>
                  <Col xs={12} lg={6}>
                    <Statistic
                      title="总浏览量"
                      value={knowledgeStats.total_views || 0}
                      prefix={<EyeOutlined />}
                    />
                  </Col>
                  <Col xs={12} lg={6}>
                    <Statistic
                      title="有帮助次数"
                      value={knowledgeStats.total_helpful || 0}
                      prefix={<LikeOutlined />}
                    />
                  </Col>
                  <Col xs={12} lg={6}>
                    <Statistic
                      title="分类数"
                      value={Object.keys(knowledgeStats.categories || {}).length}
                      prefix={<FolderOutlined />}
                    />
                  </Col>
                </Row>

                <Divider />

                <Title level={5}>文章分类分布</Title>
                <Row gutter={[16, 16]}>
                  {Object.entries(knowledgeStats.categories || {}).map(([category, count], index) => (
                    <Col xs={8} sm={6} lg={4} key={index}>
                      <Card size="small" style={{ textAlign: 'center' }}>
                        <Text type="secondary" style={{ display: 'block' }}>{category}</Text>
                        <Text strong style={{ fontSize: 20 }}>{count}</Text>
                      </Card>
                    </Col>
                  ))}
                </Row>
              </div>
            ) : (
              <Empty description="暂无知识库统计数据" />
            )}
          </Card>
        </TabPane>
      </Tabs>
    </div>
  );
};

export default Stats;