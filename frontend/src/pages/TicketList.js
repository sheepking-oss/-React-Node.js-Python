import React, { useState, useEffect } from 'react';
import {
  Table,
  Button,
  Input,
  Select,
  Card,
  Tag,
  Modal,
  Form,
  Space,
  Popconfirm,
  DatePicker,
  Badge,
  Avatar,
  message,
  Drawer,
  Descriptions,
  Timeline,
  Typography,
  Empty,
  Spin,
  Tabs,
  Divider
} from 'antd';
import {
  PlusOutlined,
  SearchOutlined,
  FilterOutlined,
  EyeOutlined,
  EditOutlined,
  DeleteOutlined,
  ReloadOutlined,
  FileTextOutlined,
  UserOutlined,
  ClockCircleOutlined,
  TagOutlined,
  MessageOutlined,
  BookOutlined
} from '@ant-design/icons';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { ticketApi, agentApi, conversationApi, knowledgeApi } from '../utils/api';
import dayjs from 'dayjs';

const { Text, Title } = Typography;
const { Option } = Select;
const { RangePicker } = DatePicker;

const TicketList = () => {
  const navigate = useNavigate();
  const { user, isAgent, isAdmin } = useAuth();
  const [loading, setLoading] = useState(false);
  const [tickets, setTickets] = useState([]);
  const [pagination, setPagination] = useState({
    current: 1,
    pageSize: 10,
    total: 0
  });
  const [filters, setFilters] = useState({
    status: undefined,
    priority: undefined,
    search: '',
    assigneeId: undefined,
    dateRange: undefined
  });
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showFilterDrawer, setShowFilterDrawer] = useState(false);
  const [agents, setAgents] = useState([]);
  const [form] = Form.useForm();
  const [selectedRowKeys, setSelectedRowKeys] = useState([]);

  useEffect(() => {
    fetchTickets();
    if (isAgent || isAdmin) {
      fetchAgents();
    }
  }, [pagination.current, pagination.pageSize, filters]);

  const fetchTickets = async () => {
    try {
      setLoading(true);
      const params = {
        page: pagination.current,
        limit: pagination.pageSize,
        ...filters
      };

      if (filters.dateRange && filters.dateRange.length === 2) {
        params.startDate = filters.dateRange[0].toISOString();
        params.endDate = filters.dateRange[1].toISOString();
      }

      if (params.search) {
        delete params.search;
      }

      const response = await ticketApi.getAll(params);
      setTickets(response.data.tickets || []);
      setPagination(prev => ({
        ...prev,
        total: response.data.pagination?.total || 0
      }));
    } catch (error) {
      console.error('Failed to fetch tickets:', error);
      message.error('获取工单列表失败');
    } finally {
      setLoading(false);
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

  const handleCreateTicket = async (values) => {
    try {
      const response = await ticketApi.create({
        title: values.title,
        description: values.description,
        priority: values.priority,
        tags: values.tags || [],
        category: values.category || ''
      });
      message.success('工单创建成功');
      setShowCreateModal(false);
      form.resetFields();
      fetchTickets();
      navigate(`/tickets/${response.data.ticket._id}`);
    } catch (error) {
      console.error('Failed to create ticket:', error);
      message.error('创建工单失败');
    }
  };

  const handleDeleteTicket = async (id) => {
    try {
      message.success('工单已删除');
      fetchTickets();
    } catch (error) {
      message.error('删除工单失败');
    }
  };

  const handleSearch = (value) => {
    setFilters(prev => ({ ...prev, search: value }));
    setPagination(prev => ({ ...prev, current: 1 }));
  };

  const handleStatusFilter = (status) => {
    setFilters(prev => ({ ...prev, status }));
    setPagination(prev => ({ ...prev, current: 1 }));
  };

  const handlePriorityFilter = (priority) => {
    setFilters(prev => ({ ...prev, priority }));
    setPagination(prev => ({ ...prev, current: 1 }));
  };

  const handleDateRangeChange = (dates) => {
    setFilters(prev => ({ ...prev, dateRange: dates }));
    setPagination(prev => ({ ...prev, current: 1 }));
  };

  const handleTableChange = (pagination) => {
    setPagination(prev => ({
      ...prev,
      current: pagination.current,
      pageSize: pagination.pageSize
    }));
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

  const columns = [
    {
      title: '工单编号',
      dataIndex: 'ticketNumber',
      key: 'ticketNumber',
      fixed: 'left',
      width: 140,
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
      width: 250,
      render: (text) => (
        <span className="truncate" title={text}>
          {text}
        </span>
      )
    },
    {
      title: '客户',
      dataIndex: ['customerId', 'name'],
      key: 'customer',
      width: 100,
      render: (name, record) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Avatar size={24} style={{ backgroundColor: '#52c41a' }}>
            {name?.charAt(0) || 'C'}
          </Avatar>
          <span>{name || '未知'}</span>
        </div>
      )
    },
    {
      title: '负责人',
      dataIndex: ['assigneeId', 'name'],
      key: 'assignee',
      width: 100,
      render: (name, record) => (
        name ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Avatar size={24} style={{ backgroundColor: '#1890ff' }}>
              {name?.charAt(0) || 'A'}
            </Avatar>
            <span>{name}</span>
          </div>
        ) : (
          <Tag color="default">未分配</Tag>
        )
      )
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      filters: [
        { text: '新建', value: 'new' },
        { text: '处理中', value: 'open' },
        { text: '待客户回复', value: 'pending' },
        { text: '暂停', value: 'on-hold' },
        { text: '已升级', value: 'escalated' },
        { text: '已解决', value: 'solved' },
        { text: '已关闭', value: 'closed' }
      ],
      filterMultiple: false,
      onFilter: (value, record) => record.status === value,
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
      width: 80,
      filters: [
        { text: '低', value: 'low' },
        { text: '中', value: 'medium' },
        { text: '高', value: 'high' },
        { text: '紧急', value: 'urgent' }
      ],
      filterMultiple: false,
      onFilter: (value, record) => record.priority === value,
      render: (priority) => (
        <Tag color={getPriorityColor(priority)}>
          {getPriorityText(priority)}
        </Tag>
      )
    },
    {
      title: 'SLA',
      key: 'sla',
      width: 100,
      render: (_, record) => {
        const isBreached = record.sla?.isBreached;
        const hasDeadline = record.sla?.resolutionDeadline;
        
        if (isBreached) {
          return <Tag color="red">已超时</Tag>;
        }
        
        if (hasDeadline) {
          const deadline = dayjs(record.sla.resolutionDeadline);
          const now = dayjs();
          const diffHours = deadline.diff(now, 'hour');
          
          if (diffHours < 4) {
            return <Tag color="orange">即将超时</Tag>;
          }
          return <Tag color="green">正常</Tag>;
        }
        
        return <Tag color="default">-</Tag>;
      }
    },
    {
      title: '创建时间',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 160,
      render: (time) => dayjs(time).format('YYYY-MM-DD HH:mm')
    },
    {
      title: '操作',
      key: 'action',
      width: 150,
      fixed: 'right',
      render: (_, record) => (
        <Space>
          <Button
            type="link"
            size="small"
            icon={<EyeOutlined />}
            onClick={() => navigate(`/tickets/${record._id}`)}
          >
            查看
          </Button>
          {isAgent && (
            <Button
              type="link"
              size="small"
              icon={<EditOutlined />}
              onClick={() => navigate(`/tickets/${record._id}`)}
            >
              编辑
            </Button>
          )}
          {isAdmin && (
            <Popconfirm
              title="确定要删除这个工单吗？"
              onConfirm={() => handleDeleteTicket(record._id)}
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
          )}
        </Space>
      )
    }
  ];

  const rowSelection = {
    selectedRowKeys,
    onChange: (newSelectedRowKeys) => {
      setSelectedRowKeys(newSelectedRowKeys);
    }
  };

  const statusTabs = [
    { key: 'all', label: '全部' },
    { key: 'new', label: '新建' },
    { key: 'open', label: '处理中' },
    { key: 'pending', label: '待回复' },
    { key: 'solved', label: '已解决' },
    { key: 'closed', label: '已关闭' }
  ];

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <Title level={4} style={{ margin: 0 }}>工单管理</Title>
        <Space>
          <Button
            icon={<ReloadOutlined />}
            onClick={fetchTickets}
          >
            刷新
          </Button>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => setShowCreateModal(true)}
          >
            新建工单
          </Button>
        </Space>
      </div>

      <Card style={{ marginBottom: 16 }}>
        <Tabs
          items={statusTabs}
          activeKey={filters.status || 'all'}
          onChange={(key) => handleStatusFilter(key === 'all' ? undefined : key)}
        />

        <div style={{ display: 'flex', gap: 12, marginTop: 16, flexWrap: 'wrap' }}>
          <Input.Search
            placeholder="搜索工单编号、标题..."
            style={{ width: 300 }}
            onSearch={handleSearch}
            enterButton={<SearchOutlined />}
            allowClear
          />

          <Select
            placeholder="优先级"
            style={{ width: 120 }}
            allowClear
            value={filters.priority}
            onChange={handlePriorityFilter}
          >
            <Option value="low">低</Option>
            <Option value="medium">中</Option>
            <Option value="high">高</Option>
            <Option value="urgent">紧急</Option>
          </Select>

          {isAgent && (
            <Select
              placeholder="负责人"
              style={{ width: 150 }}
              allowClear
              value={filters.assigneeId}
              onChange={(value) => setFilters(prev => ({ ...prev, assigneeId: value }))}
            >
              {agents.map(agent => (
                <Option key={agent._id} value={agent._id}>
                  {agent.name}
                </Option>
              ))}
            </Select>
          )}

          <RangePicker
            placeholder={['开始日期', '结束日期']}
            onChange={handleDateRangeChange}
            value={filters.dateRange}
          />

          <Button
            icon={<FilterOutlined />}
            onClick={() => setShowFilterDrawer(true)}
          >
            高级筛选
          </Button>
        </div>
      </Card>

      <Card>
        <Table
          columns={columns}
          dataSource={tickets}
          rowKey="_id"
          loading={loading}
          pagination={{
            ...pagination,
            showSizeChanger: true,
            showQuickJumper: true,
            showTotal: (total) => `共 ${total} 条`
          }}
          onChange={handleTableChange}
          rowSelection={rowSelection}
          scroll={{ x: 1400 }}
        />
      </Card>

      <Modal
        title="新建工单"
        open={showCreateModal}
        onCancel={() => {
          setShowCreateModal(false);
          form.resetFields();
        }}
        footer={null}
        width={600}
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={handleCreateTicket}
          initialValues={{
            priority: 'medium'
          }}
        >
          <Form.Item
            name="title"
            label="工单标题"
            rules={[{ required: true, message: '请输入工单标题' }]}
          >
            <Input placeholder="请简要描述问题" />
          </Form.Item>

          <Form.Item
            name="description"
            label="问题描述"
            rules={[{ required: true, message: '请输入问题描述' }]}
          >
            <Input.TextArea
              rows={6}
              placeholder="请详细描述您遇到的问题，包括：问题现象、操作步骤、期望结果等"
            />
          </Form.Item>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            <Form.Item
              name="priority"
              label="优先级"
              rules={[{ required: true, message: '请选择优先级' }]}
            >
              <Select>
                <Option value="low">低</Option>
                <Option value="medium">中</Option>
                <Option value="high">高</Option>
                <Option value="urgent">紧急</Option>
              </Select>
            </Form.Item>

            <Form.Item
              name="category"
              label="分类"
            >
              <Select placeholder="请选择分类" allowClear>
                <Option value="technical">技术问题</Option>
                <Option value="billing">账单问题</Option>
                <Option value="account">账户问题</Option>
                <Option value="product">产品问题</Option>
                <Option value="general">一般咨询</Option>
              </Select>
            </Form.Item>
          </div>

          <Form.Item
            name="tags"
            label="标签"
          >
            <Select
              mode="tags"
              placeholder="输入标签后按回车"
              style={{ width: '100%' }}
              tokenSeparators={[',']}
            />
          </Form.Item>

          <Form.Item style={{ textAlign: 'right', marginBottom: 0 }}>
            <Space>
              <Button onClick={() => {
                setShowCreateModal(false);
                form.resetFields();
              }}>
                取消
              </Button>
              <Button type="primary" htmlType="submit" loading={loading}>
                创建工单
              </Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      <Drawer
        title="高级筛选"
        placement="right"
        onClose={() => setShowFilterDrawer(false)}
        open={showFilterDrawer}
        width={360}
      >
        <Form layout="vertical">
          <Form.Item label="工单状态">
            <Select
              mode="multiple"
              placeholder="选择状态"
              value={filters.status ? [filters.status] : []}
              onChange={(values) => {
                setFilters(prev => ({
                  ...prev,
                  status: values.length > 0 ? values[0] : undefined
                }));
              }}
              style={{ width: '100%' }}
            >
              <Option value="new">新建</Option>
              <Option value="open">处理中</Option>
              <Option value="pending">待客户回复</Option>
              <Option value="on-hold">暂停</Option>
              <Option value="escalated">已升级</Option>
              <Option value="solved">已解决</Option>
              <Option value="closed">已关闭</Option>
            </Select>
          </Form.Item>

          <Form.Item label="优先级">
            <Select
              mode="multiple"
              placeholder="选择优先级"
              value={filters.priority ? [filters.priority] : []}
              onChange={(values) => {
                setFilters(prev => ({
                  ...prev,
                  priority: values.length > 0 ? values[0] : undefined
                }));
              }}
              style={{ width: '100%' }}
            >
              <Option value="low">低</Option>
              <Option value="medium">中</Option>
              <Option value="high">高</Option>
              <Option value="urgent">紧急</Option>
            </Select>
          </Form.Item>

          <Form.Item label="SLA状态">
            <Select placeholder="选择SLA状态" allowClear style={{ width: '100%' }}>
              <Option value="normal">正常</Option>
              <Option value="warning">即将超时</Option>
              <Option value="breached">已超时</Option>
            </Select>
          </Form.Item>

          <Form.Item label="创建时间">
            <RangePicker
              style={{ width: '100%' }}
              value={filters.dateRange}
              onChange={handleDateRangeChange}
            />
          </Form.Item>

          <Form.Item>
            <Space>
              <Button
                type="primary"
                onClick={() => {
                  setShowFilterDrawer(false);
                  setPagination(prev => ({ ...prev, current: 1 }));
                }}
              >
                应用筛选
              </Button>
              <Button
                onClick={() => {
                  setFilters({
                    status: undefined,
                    priority: undefined,
                    search: '',
                    assigneeId: undefined,
                    dateRange: undefined
                  });
                  setPagination(prev => ({ ...prev, current: 1 }));
                }}
              >
                重置
              </Button>
            </Space>
          </Form.Item>
        </Form>
      </Drawer>
    </div>
  );
};

export default TicketList;