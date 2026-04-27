import React, { useState, useEffect } from 'react';
import {
  Card,
  Input,
  Select,
  Button,
  Tag,
  List,
  Avatar,
  Empty,
  Spin,
  Typography,
  Tabs,
  Modal,
  Form,
  message,
  Divider,
  Rate,
  Space
} from 'antd';
import {
  SearchOutlined,
  BookOutlined,
  EyeOutlined,
  LikeOutlined,
  DislikeOutlined,
  PlusOutlined,
  FilterOutlined,
  ReloadOutlined,
  TagOutlined,
  FolderOutlined
} from '@ant-design/icons';
import { useAuth } from '../contexts/AuthContext';
import { knowledgeApi } from '../utils/api';
import dayjs from 'dayjs';

const { Title, Text, Paragraph } = Typography;
const { Option } = Select;
const { Search } = Input;
const { TabPane } = Tabs;

const KnowledgeBase = () => {
  const { isAgent, isAdmin } = useAuth();
  const [loading, setLoading] = useState(false);
  const [articles, setArticles] = useState([]);
  const [pagination, setPagination] = useState({
    current: 1,
    pageSize: 10,
    total: 0
  });
  const [searchValue, setSearchValue] = useState('');
  const [categoryFilter, setCategoryFilter] = useState(undefined);
  const [statusFilter, setStatusFilter] = useState(undefined);
  const [categories, setCategories] = useState([]);
  const [popularTags, setPopularTags] = useState([]);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [selectedArticle, setSelectedArticle] = useState(null);
  const [form] = Form.useForm();

  useEffect(() => {
    fetchArticles();
    fetchCategories();
    fetchPopularTags();
  }, [pagination.current, pagination.pageSize, categoryFilter, statusFilter]);

  const fetchArticles = async () => {
    try {
      setLoading(true);
      const params = {
        page: pagination.current,
        limit: pagination.pageSize,
        category: categoryFilter,
        status: statusFilter
      };

      const response = await knowledgeApi.getAll(params);
      setArticles(response.data.articles || []);
      setPagination(prev => ({
        ...prev,
        total: response.data.pagination?.total || 0
      }));
    } catch (error) {
      console.error('Failed to fetch articles:', error);
      message.error('获取知识库列表失败');
    } finally {
      setLoading(false);
    }
  };

  const fetchCategories = async () => {
    try {
      const response = await knowledgeApi.getCategories();
      setCategories(response.data.categories || []);
    } catch (error) {
      console.error('Failed to fetch categories:', error);
    }
  };

  const fetchPopularTags = async () => {
    try {
      const response = await knowledgeApi.getPopularTags({ limit: 20 });
      setPopularTags(response.data.tags || []);
    } catch (error) {
      console.error('Failed to fetch popular tags:', error);
    }
  };

  const handleSearch = async (value) => {
    if (!value.trim()) {
      fetchArticles();
      return;
    }

    try {
      setLoading(true);
      const response = await knowledgeApi.search(value, { limit: 20 });
      setArticles(response.data.results || []);
      setPagination(prev => ({
        ...prev,
        total: response.data.total || 0
      }));
    } catch (error) {
      console.error('Failed to search:', error);
      message.error('搜索失败');
    } finally {
      setLoading(false);
    }
  };

  const handleViewArticle = async (article) => {
    try {
      const response = await knowledgeApi.getById(article._id);
      setSelectedArticle(response.data.article);
      setShowDetailModal(true);
    } catch (error) {
      console.error('Failed to fetch article:', error);
      message.error('获取文章详情失败');
    }
  };

  const handleSubmitFeedback = async (articleId, helpful) => {
    try {
      await knowledgeApi.submitFeedback(articleId, { helpful });
      message.success(helpful ? '感谢您的反馈，已标记为有帮助' : '感谢您的反馈');
      fetchArticles();
    } catch (error) {
      message.error('提交反馈失败');
    }
  };

  const handleCreateArticle = async (values) => {
    try {
      await knowledgeApi.create({
        title: values.title,
        content: values.content,
        summary: values.summary,
        category: values.category,
        tags: values.tags || [],
        keywords: values.keywords ? values.keywords.split(',').map(k => k.trim()) : [],
        difficulty: values.difficulty || 'beginner',
        status: values.status || 'draft'
      });
      message.success('文章创建成功');
      setShowCreateModal(false);
      form.resetFields();
      fetchArticles();
    } catch (error) {
      message.error('创建文章失败');
    }
  };

  const getDifficultyColor = (difficulty) => {
    const colors = {
      beginner: 'green',
      intermediate: 'orange',
      advanced: 'red'
    };
    return colors[difficulty] || 'default';
  };

  const getDifficultyText = (difficulty) => {
    const texts = {
      beginner: '入门',
      intermediate: '中级',
      advanced: '高级'
    };
    return texts[difficulty] || difficulty;
  };

  const getStatusText = (status) => {
    const texts = {
      draft: '草稿',
      published: '已发布',
      archived: '已归档'
    };
    return texts[status] || status;
  };

  const getStatusColor = (status) => {
    const colors = {
      draft: 'default',
      published: 'green',
      archived: 'orange'
    };
    return colors[status] || 'default';
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <Title level={4} style={{ margin: 0 }}>知识库</Title>
        {(isAgent || isAdmin) && (
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => setShowCreateModal(true)}
          >
            新建文章
          </Button>
        )}
      </div>

      <Card style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
          <Search
            placeholder="搜索知识库..."
            style={{ width: 400 }}
            onSearch={handleSearch}
            enterButton={<SearchOutlined />}
            allowClear
            value={searchValue}
            onChange={(e) => setSearchValue(e.target.value)}
          />

          <Select
            placeholder="分类筛选"
            style={{ width: 150 }}
            allowClear
            value={categoryFilter}
            onChange={(value) => {
              setCategoryFilter(value);
              setPagination(prev => ({ ...prev, current: 1 }));
            }}
          >
            {categories.map((cat) => (
              <Option key={cat.category} value={cat.category}>
                {cat.category} ({cat.count})
              </Option>
            ))}
          </Select>

          {(isAgent || isAdmin) && (
            <Select
              placeholder="状态筛选"
              style={{ width: 120 }}
              allowClear
              value={statusFilter}
              onChange={(value) => {
                setStatusFilter(value);
                setPagination(prev => ({ ...prev, current: 1 }));
              }}
            >
              <Option value="draft">草稿</Option>
              <Option value="published">已发布</Option>
              <Option value="archived">已归档</Option>
            </Select>
          )}

          <Button
            icon={<ReloadOutlined />}
            onClick={fetchArticles}
          >
            刷新
          </Button>
        </div>
      </Card>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 280px', gap: 16 }}>
        <div>
          <Card>
            {loading ? (
              <div style={{ textAlign: 'center', padding: 50 }}>
                <Spin size="large" />
              </div>
            ) : articles.length > 0 ? (
              <List
                dataSource={articles}
                pagination={{
                  ...pagination,
                  showSizeChanger: true,
                  showQuickJumper: true,
                  showTotal: (total) => `共 ${total} 篇文章`
                }}
                renderItem={(article) => (
                  <List.Item
                    actions={[
                      <Button
                        type="link"
                        size="small"
                        icon={<EyeOutlined />}
                        onClick={() => handleViewArticle(article)}
                      >
                        查看
                      </Button>,
                      <Button
                        type="text"
                        size="small"
                        icon={<LikeOutlined />}
                        onClick={() => handleSubmitFeedback(article._id, true)}
                      >
                        {article.helpfulCount || 0}
                      </Button>
                    ]}
                  >
                    <List.Item.Meta
                      avatar={
                        <Avatar
                          size={48}
                          style={{ backgroundColor: '#1890ff' }}
                          icon={<BookOutlined />}
                        />
                      }
                      title={
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Text strong style={{ fontSize: 16 }}>
                            {article.title}
                          </Text>
                          <Tag color={getStatusColor(article.status)}>
                            {getStatusText(article.status)}
                          </Tag>
                          <Tag color={getDifficultyColor(article.difficulty)}>
                            {getDifficultyText(article.difficulty)}
                          </Tag>
                        </div>
                      }
                      description={
                        <div>
                          <Text type="secondary" className="truncate-2" style={{ display: 'block', marginBottom: 8 }}>
                            {article.summary || article.content?.substring(0, 200)}
                          </Text>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                            {article.tags?.slice(0, 5).map((tag, i) => (
                              <Tag key={i} size="small">{tag}</Tag>
                            ))}
                          </div>
                          <div style={{ display: 'flex', gap: 16, fontSize: 12, color: '#999' }}>
                            <span><EyeOutlined /> {article.views || 0} 次浏览</span>
                            <span><LikeOutlined /> {article.helpfulCount || 0} 人觉得有帮助</span>
                            <span>
                              分类: {article.category || '未分类'}
                            </span>
                            <span>
                              更新于 {dayjs(article.updatedAt || article.createdAt).fromNow()}
                            </span>
                          </div>
                        </div>
                      }
                    />
                  </List.Item>
                )}
              />
            ) : (
              <Empty description="暂无知识库文章" />
            )}
          </Card>
        </div>

        <div>
          <Card title={<span><TagOutlined /> 热门标签</span>} style={{ marginBottom: 16 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {popularTags.map((tag, i) => (
                <Tag
                  key={i}
                  color="blue"
                  style={{ cursor: 'pointer' }}
                  onClick={() => {
                    setSearchValue(tag.tag);
                    handleSearch(tag.tag);
                  }}
                >
                  {tag.tag} ({tag.count})
                </Tag>
              ))}
            </div>
          </Card>

          <Card title={<span><FolderOutlined /> 文章分类</span>}>
            <List
              dataSource={categories}
              renderItem={(cat) => (
                <List.Item
                  style={{ cursor: 'pointer' }}
                  onClick={() => {
                    setCategoryFilter(cat.category);
                    setPagination(prev => ({ ...prev, current: 1 }));
                  }}
                >
                  <List.Item.Meta
                    title={cat.category}
                    description={`${cat.count} 篇文章`}
                  />
                </List.Item>
              )}
            />
          </Card>
        </div>
      </div>

      <Modal
        title="文章详情"
        open={showDetailModal}
        onCancel={() => {
          setShowDetailModal(false);
          setSelectedArticle(null);
        }}
        footer={null}
        width={700}
      >
        {selectedArticle && (
          <div>
            <div style={{ marginBottom: 16 }}>
              <Title level={4} style={{ margin: 0, marginBottom: 8 }}>
                {selectedArticle.title}
              </Title>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
                <Tag color={getStatusColor(selectedArticle.status)}>
                  {getStatusText(selectedArticle.status)}
                </Tag>
                <Tag color={getDifficultyColor(selectedArticle.difficulty)}>
                  {getDifficultyText(selectedArticle.difficulty)}
                </Tag>
                {selectedArticle.tags?.map((tag, i) => (
                  <Tag key={i}>{tag}</Tag>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 16, fontSize: 12, color: '#999' }}>
                <span><EyeOutlined /> {selectedArticle.views || 0} 次浏览</span>
                <span><LikeOutlined /> {selectedArticle.helpfulCount || 0} 人觉得有帮助</span>
                <span>分类: {selectedArticle.category || '未分类'}</span>
                <span>创建于 {dayjs(selectedArticle.createdAt).format('YYYY-MM-DD')}</span>
              </div>
            </div>

            <Divider />

            {selectedArticle.summary && (
              <div style={{ marginBottom: 16 }}>
                <Text strong>摘要:</Text>
                <Paragraph style={{ marginTop: 8, color: '#666' }}>
                  {selectedArticle.summary}
                </Paragraph>
              </div>
            )}

            <div style={{ marginBottom: 24 }}>
              <Text strong>正文:</Text>
              <Paragraph style={{ marginTop: 8, whiteSpace: 'pre-wrap' }}>
                {selectedArticle.content}
              </Paragraph>
            </div>

            <Divider />

            <div style={{ textAlign: 'center' }}>
              <Text type="secondary" style={{ marginBottom: 16, display: 'block' }}>
                这篇文章对您有帮助吗？
              </Text>
              <Space size="large">
                <Button
                  type="primary"
                  icon={<LikeOutlined />}
                  onClick={() => handleSubmitFeedback(selectedArticle._id, true)}
                >
                  有帮助 ({selectedArticle.helpfulCount || 0})
                </Button>
                <Button
                  icon={<DislikeOutlined />}
                  onClick={() => handleSubmitFeedback(selectedArticle._id, false)}
                >
                  没帮助 ({selectedArticle.notHelpfulCount || 0})
                </Button>
              </Space>
            </div>
          </div>
        )}
      </Modal>

      {(isAgent || isAdmin) && (
        <Modal
          title="新建知识库文章"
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
            onFinish={handleCreateArticle}
            initialValues={{
              difficulty: 'beginner',
              status: 'draft'
            }}
          >
            <Form.Item
              name="title"
              label="文章标题"
              rules={[{ required: true, message: '请输入文章标题' }]}
            >
              <Input placeholder="请输入文章标题" />
            </Form.Item>

            <Form.Item
              name="summary"
              label="文章摘要"
            >
              <TextArea rows={2} placeholder="请输入文章摘要（选填）" />
            </Form.Item>

            <Form.Item
              name="content"
              label="文章内容"
              rules={[{ required: true, message: '请输入文章内容' }]}
            >
              <TextArea rows={8} placeholder="请输入文章内容" />
            </Form.Item>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              <Form.Item
                name="category"
                label="分类"
                rules={[{ required: true, message: '请选择分类' }]}
              >
                <Select placeholder="请选择分类" allowClear>
                  {categories.map((cat) => (
                    <Option key={cat.category} value={cat.category}>
                      {cat.category}
                    </Option>
                  ))}
                </Select>
              </Form.Item>

              <Form.Item
                name="difficulty"
                label="难度"
              >
                <Select>
                  <Option value="beginner">入门</Option>
                  <Option value="intermediate">中级</Option>
                  <Option value="advanced">高级</Option>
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

            <Form.Item
              name="keywords"
              label="关键词"
              help="多个关键词用逗号分隔"
            >
              <Input placeholder="请输入关键词，多个用逗号分隔" />
            </Form.Item>

            <Form.Item
              name="status"
              label="状态"
            >
              <Select>
                <Option value="draft">草稿</Option>
                <Option value="published">发布</Option>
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
                  创建文章
                </Button>
              </Space>
            </Form.Item>
          </Form>
        </Modal>
      )}
    </div>
  );
};

export default KnowledgeBase;