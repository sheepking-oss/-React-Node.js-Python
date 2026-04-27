import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from './AuthContext';
import io from 'socket.io-client';

const SocketContext = createContext(null);

export const useSocket = () => {
  const context = useContext(SocketContext);
  if (!context) {
    throw new Error('useSocket must be used within a SocketProvider');
  }
  return context;
};

export const SocketProvider = ({ children }) => {
  const { user, isAuthenticated } = useAuth();
  const socketRef = useRef(null);
  const [connected, setConnected] = useState(false);
  const [activeConversations, setActiveConversations] = useState(new Set());
  const [typingUsers, setTypingUsers] = useState({});

  const connect = useCallback(() => {
    if (!isAuthenticated || !user) {
      return;
    }

    if (socketRef.current?.connected) {
      return;
    }

    const SOCKET_URL = process.env.REACT_APP_SOCKET_URL || 'http://localhost:3001';
    
    socketRef.current = io(SOCKET_URL, {
      transports: ['websocket', 'polling'],
      withCredentials: true
    });

    socketRef.current.on('connect', () => {
      console.log('Socket connected:', socketRef.current.id);
      setConnected(true);

      socketRef.current.emit('authenticate', {
        userId: user.id,
        role: user.role,
        name: user.name
      });
    });

    socketRef.current.on('disconnect', () => {
      console.log('Socket disconnected');
      setConnected(false);
    });

    socketRef.current.on('authenticated', (data) => {
      console.log('Socket authenticated:', data);
    });

    socketRef.current.on('authentication_error', (error) => {
      console.error('Socket authentication error:', error);
    });

    socketRef.current.on('new_message', (data) => {
      console.log('New message received:', data);
    });

    socketRef.current.on('ai_recommendations', (data) => {
      console.log('AI recommendations received:', data);
    });

    socketRef.current.on('user_typing', (data) => {
      setTypingUsers(prev => ({
        ...prev,
        [data.conversationId || 'global']: data
      }));
    });

    socketRef.current.on('user_joined', (data) => {
      console.log('User joined conversation:', data);
    });

    socketRef.current.on('user_left', (data) => {
      console.log('User left conversation:', data);
    });

    socketRef.current.on('messages_read', (data) => {
      console.log('Messages read:', data);
    });

    socketRef.current.on('agent_online', (data) => {
      console.log('Agent online:', data);
    });

    socketRef.current.on('agent_offline', (data) => {
      console.log('Agent offline:', data);
    });

    socketRef.current.on('agent_status_changed', (data) => {
      console.log('Agent status changed:', data);
    });

  }, [isAuthenticated, user]);

  const disconnect = useCallback(() => {
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
      setConnected(false);
    }
  }, []);

  const joinConversation = useCallback((conversationId) => {
    if (socketRef.current?.connected && conversationId) {
      socketRef.current.emit('join_conversation', { conversationId });
      setActiveConversations(prev => new Set([...prev, conversationId]));
    }
  }, []);

  const leaveConversation = useCallback((conversationId) => {
    if (socketRef.current?.connected && conversationId) {
      socketRef.current.emit('leave_conversation', { conversationId });
      setActiveConversations(prev => {
        const next = new Set(prev);
        next.delete(conversationId);
        return next;
      });
    }
  }, []);

  const sendMessage = useCallback((conversationId, content, messageType = 'text', metadata = {}) => {
    if (socketRef.current?.connected && conversationId && content) {
      socketRef.current.emit('send_message', {
        conversationId,
        content,
        messageType,
        metadata
      });
    }
  }, []);

  const sendTyping = useCallback((conversationId, isTyping) => {
    if (socketRef.current?.connected && conversationId) {
      socketRef.current.emit('typing', {
        conversationId,
        isTyping
      });
    }
  }, []);

  const markMessagesRead = useCallback((conversationId, messageIds) => {
    if (socketRef.current?.connected && conversationId) {
      socketRef.current.emit('read_messages', {
        conversationId,
        messageIds
      });
    }
  }, []);

  const linkKnowledge = useCallback((conversationId, knowledgeId) => {
    if (socketRef.current?.connected && conversationId && knowledgeId) {
      socketRef.current.emit('link_knowledge', {
        conversationId,
        knowledgeId
      });
    }
  }, []);

  const updateStatus = useCallback((status) => {
    if (socketRef.current?.connected) {
      socketRef.current.emit('status_update', { status });
    }
  }, []);

  const on = useCallback((event, callback) => {
    if (socketRef.current) {
      socketRef.current.on(event, callback);
    }
  }, []);

  const off = useCallback((event, callback) => {
    if (socketRef.current) {
      socketRef.current.off(event, callback);
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated && user) {
      connect();
    } else {
      disconnect();
    }

    return () => {
      disconnect();
    };
  }, [isAuthenticated, user, connect, disconnect]);

  const value = {
    socket: socketRef.current,
    connected,
    activeConversations,
    typingUsers,
    connect,
    disconnect,
    joinConversation,
    leaveConversation,
    sendMessage,
    sendTyping,
    markMessagesRead,
    linkKnowledge,
    updateStatus,
    on,
    off
  };

  return (
    <SocketContext.Provider value={value}>
      {children}
    </SocketContext.Provider>
  );
};