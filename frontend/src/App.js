import React, { useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import MainLayout from './components/layout/MainLayout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import ConversationPage from './pages/ConversationPage';
import TicketList from './pages/TicketList';
import TicketDetail from './pages/TicketDetail';
import KnowledgeBase from './pages/KnowledgeBase';
import Stats from './pages/Stats';
import Agents from './pages/Agents';

const ProtectedRoute = ({ children, requiredRole = null }) => {
  const { isAuthenticated, isAgent, isAdmin, isCustomer, loading } = useAuth();

  if (loading) {
    return (
      <div className="loading-overlay">
        <div>Loading...</div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (requiredRole) {
    const hasRequiredRole = 
      requiredRole === 'agent' && (isAgent || isAdmin) ||
      requiredRole === 'admin' && isAdmin ||
      requiredRole === 'customer' && isCustomer;
    
    if (!hasRequiredRole) {
      return <Navigate to="/" replace />;
    }
  }

  return children;
};

const App = () => {
  const { isAuthenticated, isAgent, isAdmin } = useAuth();

  const getDefaultRoute = () => {
    if (isAgent || isAdmin) {
      return '/dashboard';
    }
    return '/conversations';
  };

  return (
    <Router>
      <Routes>
        <Route
          path="/login"
          element={
            isAuthenticated ? <Navigate to={getDefaultRoute()} replace /> : <Login />
          }
        />

        <Route
          path="/"
          element={
            <ProtectedRoute>
              <Navigate to={getDefaultRoute()} replace />
            </ProtectedRoute>
          }
        />

        <Route
          path="/dashboard"
          element={
            <ProtectedRoute requiredRole="agent">
              <MainLayout>
                <Dashboard />
              </MainLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/conversations"
          element={
            <ProtectedRoute>
              <MainLayout>
                <ConversationPage />
              </MainLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/conversations/:id"
          element={
            <ProtectedRoute>
              <MainLayout>
                <ConversationPage />
              </MainLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/tickets"
          element={
            <ProtectedRoute>
              <MainLayout>
                <TicketList />
              </MainLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/tickets/:id"
          element={
            <ProtectedRoute>
              <MainLayout>
                <TicketDetail />
              </MainLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/knowledge"
          element={
            <ProtectedRoute>
              <MainLayout>
                <KnowledgeBase />
              </MainLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/stats"
          element={
            <ProtectedRoute requiredRole="agent">
              <MainLayout>
                <Stats />
              </MainLayout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/agents"
          element={
            <ProtectedRoute requiredRole="admin">
              <MainLayout>
                <Agents />
              </MainLayout>
            </ProtectedRoute>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Router>
  );
};

export default App;