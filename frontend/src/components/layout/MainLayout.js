import React, { useState, useEffect } from 'react';
import { Layout, Menu, Button, Avatar, Dropdown, Badge, notification } from 'antd';
import {
  DashboardOutlined,
  MessageOutlined,
  FileTextOutlined,
  BookOutlined,
  BarChartOutlined,
  TeamOutlined,
  UserOutlined,
  LogoutOutlined,
  SettingOutlined,
  BellOutlined
} from '@ant-design/icons';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useSocket } from '../../contexts/SocketContext';

const { Sider, Header, Content } = Layout;

const MainLayout = ({ children }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout, isAgent, isAdmin } = useAuth();
  const { connected } = useSocket();
  const [collapsed, setCollapsed] = useState(false);
  const [notifications, setNotifications] = useState(3);

  const getMenuItems = () => {
    const items = [];

    if (isAgent || isAdmin) {
      items.push({
        key: '/dashboard',
        icon: <DashboardOutlined />,
        label: '工作台'
      });
    }

    items.push({
      key: '/conversations',
      icon: <MessageOutlined />,
      label: '会话管理'
    });

    items.push({
      key: '/tickets',
      icon: <FileTextOutlined />,
      label: '工单管理'
    });

    items.push({
      key: '/knowledge',
      icon: <BookOutlined />,
      label: '知识库'
    });

    if (isAgent || isAdmin) {
      items.push({
        key: '/stats',
        icon: <BarChartOutlined />,
        label: '统计报表'
      });
    }

    if (isAdmin) {
      items.push({
        key: '/agents',
        icon: <TeamOutlined />,
        label: '客服管理'
      });
    }

    return items;
  };

  const handleMenuClick = ({ key }) => {
    navigate(key);
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
    notification.success({
      message: '退出成功',
      description: '您已成功退出登录'
    });
  };

  const userMenu = [
    {
      key: '1',
      icon: <UserOutlined />,
      label: '个人中心'
    },
    {
      key: '2',
      icon: <SettingOutlined />,
      label: '设置'
    },
    {
      type: 'divider'
    },
    {
      key: '3',
      icon: <LogoutOutlined />,
      label: '退出登录',
      onClick: handleLogout
    }
  ];

  const getSelectedKey = () => {
    const path = location.pathname;
    if (path.startsWith('/conversations/')) {
      return '/conversations';
    }
    if (path.startsWith('/tickets/')) {
      return '/tickets';
    }
    return path;
  };

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider
        collapsible
        collapsed={collapsed}
        onCollapse={setCollapsed}
        theme="dark"
        width={240}
      >
        <div style={{
          height: 64,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderBottom: '1px solid #303030'
        }}>
          <div style={{
            fontSize: collapsed ? 20 : 18,
            fontWeight: 'bold',
            color: '#fff'
          }}>
            {collapsed ? 'CS' : '智能客服平台'}
          </div>
        </div>

        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[getSelectedKey()]}
          items={getMenuItems()}
          onClick={handleMenuClick}
          style={{ borderRight: 0 }}
        />
      </Sider>

      <Layout>
        <Header
          style={{
            background: '#fff',
            padding: '0 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            boxShadow: '0 1px 4px rgba(0, 21, 41, 0.08)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <span style={{ fontSize: 16, fontWeight: 500 }}>
              {location.pathname === '/dashboard' && '工作台'}
              {location.pathname.startsWith('/conversations') && '会话管理'}
              {location.pathname.startsWith('/tickets') && '工单管理'}
              {location.pathname === '/knowledge' && '知识库'}
              {location.pathname === '/stats' && '统计报表'}
              {location.pathname === '/agents' && '客服管理'}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
              <div style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                backgroundColor: connected ? '#52c41a' : '#d9d9d9'
              }} />
              <span style={{ color: connected ? '#52c41a' : '#999' }}>
                {connected ? '已连接' : '未连接'}
              </span>
            </div>

            <Badge count={notifications} size="small">
              <Button
                type="text"
                icon={<BellOutlined style={{ fontSize: 18 }} />}
              />
            </Badge>

            <Dropdown menu={{ items: userMenu }} placement="bottomRight">
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                cursor: 'pointer'
              }}>
                <Avatar
                  size={32}
                  icon={<UserOutlined />}
                  style={{ backgroundColor: '#1890ff' }}
                >
                  {user?.name?.charAt(0)}
                </Avatar>
                <div style={{ fontSize: 14 }}>
                  <div>{user?.name}</div>
                  <div style={{ fontSize: 12, color: '#999' }}>
                    {user?.role === 'agent' ? '客服' : user?.role === 'admin' ? '管理员' : '客户'}
                  </div>
                </div>
              </div>
            </Dropdown>
          </div>
        </Header>

        <Content
          style={{
            margin: 24,
            padding: 24,
            background: '#fff',
            borderRadius: 8,
            minHeight: 280
          }}
        >
          {children}
        </Content>
      </Layout>
    </Layout>
  );
};

export default MainLayout;