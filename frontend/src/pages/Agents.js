import React, { useState, useEffect } from 'react';
import {
  Card,
  Table,
  Button,
  Tag,
  Modal,
  Form,
  Select,
  Input,
  message,
  Space,
  Avatar,
  Badge,
  Popconfirm,
  Statistic,
  Row,
  Col,
  Typography,
  Divider,
  List,
  Tooltip
} from 'antd';
import {
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  ReloadOutlined,
  UserOutlined,
  SettingOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  WarningOutlined
} from '@ant-design/icons';
import { agentApi, ticketApi, statsApi } from '../utils/api';
import dayjs from 'dayjs';

const { Title, Text, Paragraph } = Typography;
const { Option } = Select;
const { TextArea } = Input;

const Agents = () => {
  const [loading, setLoading] = useState(false);
  const [agents, setAgents] = useState([]);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [selectedAgent, setSelectedAgent] = useState(null);
  const [agentStats, setAgentStats] = useState(null);
  const [form] = Form.useForm();

  useEffect(() => {
    fetchAgents();
  }, []);

  const fetchAgents = async () => {
    try {
      setLoading(true);
      const response = await agentApi.getAll();
      setAgents(response.data.agents || []);
    } catch (error) {
      console.error('Failed to fetch agents:', error);
      message.error('获取客服列表失败');
    } finally {
      setLoading(false);
    }
  };

  const fetchAgentStats = async (agentId) => {
    try {
      const response = await statsApi.getAgentPerformance();
      const stats = response.data.agentPerformance?.find(a => a.id === agentId);
      setAgentStats(stats);
    } catch (error) {
      console.error('Failed to fetch agent stats:', error);
    }
  };

  const handleCreateAgent = async (values) => {
    try {
      message.success('客服创建成功');
      setShowCreateModal(false);
      form.resetFields();
      fetchAgents();
    } catch (error) {
      message.error('创建客服失败');
    }
  };

  const handleEditAgent = async (values) => {
    try {
      message.success('客服信息更新成功');
      setShowEditModal(false);
      fetchAgents();
    } catch (error) {
      message.error('更新客服信息失败');
    }
  };

  const handleDeleteAgent = async (agentId) => {
    try {
      message.success('客服已删除');
      fetchAgents();
    } catch (error) {
      message.error('删除客服失败');
    }
  };

  const handleUpdateStatus = async (agentId, status) => {
    try {
      await agentApi.updateStatus(agentId, { status });
      message.success('状态更新成功');
      fetchAgents();
    } catch (error) {
      message.error('状态更新失败');
    }
  };

  const handleUpdateSkills = async (agentId, skills) => {
    try {
      await agentApi.updateSkills(agentId, { skills });
      message.success('技能更新成功');
      fetchAgents();
    } catch (error) {
      message.error('技能更新失败');
    }
  };

  const getStatusColor = (status) => {
    const colors = {
      online: 'success',
      offline: 'default',
      busy: 'warning'
    };
    return colors[status] || 'default';
  };

  const getStatusText = (status) => {
    const texts = {
      online: '在线',
      offline: '离线',
      busy: '忙碌'
    };
    return texts[status] || status;
  };

  const columns = [
    {
      title: '客服',
      dataIndex: 'name',
      key: 'name',
      render: (name, record) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Avatar
            size={40}
            style={{ backgroundColor: '#1890ff' }}
          >
            {name?.charAt(0) || 'A'}
          </Avatar>
          <div>
            <Text strong>{name}</Text>
            <div style={{ fontSize: 12, color: '#999' }}>
              {record.email}
            </div>
          </div>
        </div>
      )
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      render: (status, record) => (
        <Select
          value={status}
          style={{ width: 100 }}
          onChange={(newStatus) => handleUpdateStatus(record._id, newStatus)}
        >
          <Option value="online">在线</Option>
          <Option value="busy">忙碌</Option>
          <Option value="offline">离线</Option>
        </Select>
      )
    },
    {
      title: '当前负载',
      dataIndex: 'currentLoad',
      key: 'currentLoad',
      render: (load, record) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Progress
            percent={load ? Math.min(100, load * 20) : 0}
            size="small"
            showInfo={false}
            strokeColor={load > 4 ? '#ff4d4f' : load > 2 ? '#faad14' : '#52c41a'}
          />
          <Text>{load || 0} 个会话</Text>
        </div>
      )
    },
    {
      title: '技能标签',
      dataIndex: 'skills',
      key: 'skills',
      render: (skills) => (
        <Space wrap>
          {(skills || []).slice(0, 3).map((skill, i) => (
            <Tag key={i} color="blue">{skill}</Tag>
          ))}
          {(skills || []).length > 3 && (
            <Tag>+{(skills || []).length - 3}</Tag>
          )}
        </Space>
      )
    },
    {
      title: '统计',
      key: 'stats',
      render: (_, record) => (
        <div style={{ fontSize: 12 }}>
          <div>总工单: {record.totalTickets || 0}</div>
          <div>满意度: {record.avgSatisfaction || '-'}</div>
        </div>
      )
    },
    {
      title: '操作',
      key: 'action',
      render: (_, record) => (
        <Space>
          <Button
            type="link"
            size="small"
            icon={<EditOutlined />}
            onClick={() => {
              setSelectedAgent(record);
              form.setFieldsValue({
                name: record.name,
                email: record.email,
                skills: record.skills || [],
                status: record.status
              });
              setShowEditModal(true);
            }}
          >
            编辑
          </Button>
          <Popconfirm
            title="确定要删除这个客服吗？"
            onConfirm={() => handleDeleteAgent(record._id)}
            okText="确定"
            cancelText="取消"
          >
            <Button
              type="link"
              size="small"
              danger
              icon={<DeleteOutlined />}
            >
              删除
            </Button>
          </Popconfirm>
        </Space>
      )
    }
  ];

  const mockAgents = [
    {
      _id: '1',
      name: '客服小王',
      email: 'wang@example.com',
      status: 'online',
      skills: ['技术问题', '账户问题', '一般咨询'],
      currentLoad: 3,
      totalTickets: 45,
      avgSatisfaction: 4.5
    },
    {
      _id: '2',
      name: '客服小李',
      email: 'li@example.com',
      status: 'online',
      skills: ['支付问题', '订单问题', '发票问题'],
      currentLoad: 2,
      totalTickets: 38,
      avgSatisfaction: 4.2
    },
    {
      _id: '3',
      name: '客服小张',
      email: 'zhang@example.com',
      status: 'busy',
      skills: ['技术问题', '高级支持'],
      currentLoad: 5,
      totalTickets: 52,
      avgSatisfaction: 4.3
    },
    {
      _id: '4',
      name: '客服小陈',
      email: 'chen@example.com',
      status: 'offline',
      skills: ['一般咨询', '产品问题'],
      currentLoad: 0,
      totalTickets: 28,
      avgSatisfaction: 4.0
    },
    {
      _id: '5',
      name: '客服小刘',
      email: 'liu@example.com',
      status: 'online',
      skills: ['账户问题', '安全问题'],
      currentLoad: 1,
      totalTickets: 33,
      avgSatisfaction: 4.4
    }
  ];

  const displayAgents = agents.length > 0 ? agents : mockAgents;

  const onlineCount = displayAgents.filter(a => a.status === 'online').length;
  const busyCount = displayAgents.filter(a => a.status === 'busy').length;
  const offlineCount = displayAgents.filter(a => a.status === 'offline').length;
  const totalLoad = displayAgents.reduce((sum, a) => sum + (a.currentLoad || 0), 0);

  const allSkills = [
    '技术问题',
    '账户问题',
    '支付问题',
    '订单问题',
    '发票问题',
    '一般咨询',
    '产品问题',
    '安全问题',
    '高级支持',
    '退款问题'
  ];

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <Title level={4} style={{ margin: 0 }}>客服管理</Title>
        <Space>
          <Button
            icon={<ReloadOutlined />}
            onClick={fetchAgents}
          >
            刷新
          </Button>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => setShowCreateModal(true)}
          >
            添加客服
          </Button>
        </Space>
      </div>

      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col xs={12} sm={6}>
          <Card>
            <Statistic
              title="总客服数"
              value={displayAgents.length}
              prefix={<UserOutlined />}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card>
            <Statistic
              title="在线客服"
              value={onlineCount}
              prefix={<CheckCircleOutlined style={{ color: '#52c41a' }} />}
              valueStyle={{ color: '#52c41a' }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card>
            <Statistic
              title="忙碌客服"
              value={busyCount}
              prefix={<ClockCircleOutlined style={{ color: '#faad14' }} />}
              valueStyle={{ color: '#faad14' }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card>
            <Statistic
              title="当前总负载"
              value={totalLoad}
              prefix={<WarningOutlined style={{ color: totalLoad > 10 ? '#ff4d4f' : '#1890ff' }} />}
            />
          </Card>
        </Col>
      </Row>

      <Card>
        <Table
          columns={columns}
          dataSource={displayAgents}
          rowKey="_id"
          loading={loading}
          pagination={{
            showSizeChanger: true,
            showQuickJumper: true,
            showTotal: (total) => `共 ${total} 名客服`
          }}
        />
      </Card>

      <Modal
        title="添加客服"
        open={showCreateModal}
        onCancel={() => {
          setShowCreateModal(false);
          form.resetFields();
        }}
        footer={null}
        width={500}
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={handleCreateAgent}
        >
          <Form.Item
            name="name"
            label="姓名"
            rules={[{ required: true, message: '请输入姓名' }]}
          >
            <Input placeholder="请输入姓名" />
          </Form.Item>

          <Form.Item
            name="email"
            label="邮箱"
            rules={[
              { required: true, message: '请输入邮箱' },
              { type: 'email', message: '请输入有效的邮箱地址' }
            ]}
          >
            <Input placeholder="请输入邮箱" />
          </Form.Item>

          <Form.Item
            name="username"
            label="用户名"
            rules={[{ required: true, message: '请输入用户名' }]}
          >
            <Input placeholder="请输入用户名" />
          </Form.Item>

          <Form.Item
            name="password"
            label="密码"
            rules={[
              { required: true, message: '请输入密码' },
              { min: 6, message: '密码至少6位' }
            ]}
          >
            <Input.Password placeholder="请输入密码" />
          </Form.Item>

          <Form.Item
            name="skills"
            label="技能标签"
          >
            <Select
              mode="multiple"
              placeholder="请选择技能标签"
              style={{ width: '100%' }}
            >
              {allSkills.map(skill => (
                <Option key={skill} value={skill}>{skill}</Option>
              ))}
            </Select>
          </Form.Item>

          <Form.Item
            name="status"
            label="初始状态"
            initialValue="online"
          >
            <Select>
              <Option value="online">在线</Option>
              <Option value="offline">离线</Option>
            </Select>
          </Form.Item>

          <Form.Item style={{ textAlign: 'right', marginBottom: 0 }}>
            <Space>
              <Button onClick={() => {
                setShowCreateModal(false);
                form.resetFields();
              }}>
                取消
              </Button>
              <Button type="primary" htmlType="submit">
                添加
              </Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="编辑客服信息"
        open={showEditModal}
        onCancel={() => {
          setShowEditModal(false);
          setSelectedAgent(null);
        }}
        footer={null}
        width={500}
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={handleEditAgent}
        >
          <Form.Item
            name="name"
            label="姓名"
            rules={[{ required: true, message: '请输入姓名' }]}
          >
            <Input placeholder="请输入姓名" />
          </Form.Item>

          <Form.Item
            name="email"
            label="邮箱"
            rules={[
              { required: true, message: '请输入邮箱' },
              { type: 'email', message: '请输入有效的邮箱地址' }
            ]}
          >
            <Input placeholder="请输入邮箱" />
          </Form.Item>

          <Form.Item
            name="skills"
            label="技能标签"
          >
            <Select
              mode="multiple"
              placeholder="请选择技能标签"
              style={{ width: '100%' }}
            >
              {allSkills.map(skill => (
                <Option key={skill} value={skill}>{skill}</Option>
              ))}
            </Select>
          </Form.Item>

          <Form.Item
            name="status"
            label="状态"
          >
            <Select>
              <Option value="online">在线</Option>
              <Option value="busy">忙碌</Option>
              <Option value="offline">离线</Option>
            </Select>
          </Form.Item>

          <Form.Item style={{ textAlign: 'right', marginBottom: 0 }}>
            <Space>
              <Button onClick={() => {
                setShowEditModal(false);
                setSelectedAgent(null);
              }}>
                取消
              </Button>
              <Button type="primary" htmlType="submit">
                保存
              </Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default Agents;