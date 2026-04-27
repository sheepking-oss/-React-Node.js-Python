const Message = require('../models/Message');
const Conversation = require('../models/Conversation');
const User = require('../models/User');
const messageService = require('../services/messageService');
const aiService = require('../services/aiService');

const activeSessions = new Map();

module.exports = (io) => {
  io.on('connection', (socket) => {
    console.log('Client connected:', socket.id);

    socket.on('authenticate', async (data) => {
      try {
        const { userId, role, name } = data;

        if (!userId) {
          socket.emit('authentication_error', { message: 'User ID required' });
          return;
        }

        socket.userId = userId;
        socket.userRole = role;
        socket.userName = name;

        activeSessions.set(userId, {
          socketId: socket.id,
          userId,
          role,
          name,
          connectedAt: new Date()
        });

        const user = await User.findById(userId);
        if (user) {
          user.status = 'online';
          await user.save();
        }

        if (role === 'agent') {
          socket.join('agents');
          io.to('agents').emit('agent_online', {
            userId,
            name,
            onlineAt: new Date()
          });
        }

        socket.emit('authenticated', {
          userId,
          role,
          name,
          connectedAt: new Date()
        });

        console.log(`User ${name} (${role}) authenticated: ${userId}`);
      } catch (error) {
        console.error('Authentication error:', error);
        socket.emit('authentication_error', { message: 'Authentication failed' });
      }
    });

    socket.on('join_conversation', async (data) => {
      try {
        const { conversationId } = data;

        if (!conversationId) {
          socket.emit('error', { message: 'Conversation ID required' });
          return;
        }

        const conversation = await Conversation.findById(conversationId);
        if (!conversation) {
          socket.emit('error', { message: 'Conversation not found' });
          return;
        }

        if (socket.userRole === 'customer' && 
            conversation.customerId.toString() !== socket.userId) {
          socket.emit('error', { message: 'Access denied' });
          return;
        }

        if (socket.userRole === 'agent' && 
            conversation.agentId && 
            conversation.agentId.toString() !== socket.userId) {
          socket.emit('error', { message: 'Access denied' });
          return;
        }

        socket.join(`conversation:${conversationId}`);

        await messageService.markAsRead(conversationId, socket.userId, socket.userRole);

        socket.emit('conversation_joined', {
          conversationId,
          joinedAt: new Date()
        });

        io.to(`conversation:${conversationId}`).emit('user_joined', {
          userId: socket.userId,
          name: socket.userName,
          role: socket.userRole,
          joinedAt: new Date()
        });

        console.log(`User ${socket.userName} joined conversation: ${conversationId}`);
      } catch (error) {
        console.error('Join conversation error:', error);
        socket.emit('error', { message: 'Failed to join conversation' });
      }
    });

    socket.on('leave_conversation', (data) => {
      const { conversationId } = data;
      socket.leave(`conversation:${conversationId}`);

      io.to(`conversation:${conversationId}`).emit('user_left', {
        userId: socket.userId,
        name: socket.userName,
        role: socket.userRole
      });

      socket.emit('conversation_left', { conversationId });
      console.log(`User ${socket.userName} left conversation: ${conversationId}`);
    });

    socket.on('send_message', async (data) => {
      try {
        const { conversationId, content, messageType = 'text', metadata = {} } = data;

        if (!conversationId || !content) {
          socket.emit('message_error', { message: 'Conversation ID and content required' });
          return;
        }

        const conversation = await Conversation.findById(conversationId);
        if (!conversation) {
          socket.emit('message_error', { message: 'Conversation not found' });
          return;
        }

        const message = await messageService.createMessage(
          conversationId,
          socket.userId,
          socket.userRole === 'agent' ? 'agent' : 'customer',
          content,
          messageType,
          metadata
        );

        const populatedMessage = await Message.findById(message._id)
          .populate('senderId', 'name email role');

        io.to(`conversation:${conversationId}`).emit('new_message', {
          message: populatedMessage,
          conversationId,
          timestamp: new Date()
        });

        let aiRecommendations = null;
        if (socket.userRole === 'agent' && content.length > 10) {
          try {
            aiRecommendations = await aiService.getRecommendations({
              conversationId,
              message: content,
              conversationHistory: []
            });

            if (aiRecommendations) {
              socket.emit('ai_recommendations', {
                conversationId,
                recommendations: aiRecommendations,
                timestamp: new Date()
              });
            }
          } catch (aiError) {
            console.error('AI recommendation error:', aiError);
          }
        }

        if (socket.userRole === 'agent') {
          const room = `conversation:${conversationId}`;
          const socketsInRoom = await io.in(room).allSockets();
          
          for (const sId of socketsInRoom) {
            const s = io.sockets.sockets.get(sId);
            if (s && s.userRole === 'customer') {
              s.emit('agent_typing', {
                isTyping: false,
                userId: socket.userId,
                name: socket.userName
              });
            }
          }
        }

        console.log(`Message sent to conversation ${conversationId} by ${socket.userName}`);
      } catch (error) {
        console.error('Send message error:', error);
        socket.emit('message_error', { message: 'Failed to send message' });
      }
    });

    socket.on('typing', (data) => {
      const { conversationId, isTyping } = data;

      io.to(`conversation:${conversationId}`).emit('user_typing', {
        userId: socket.userId,
        name: socket.userName,
        role: socket.userRole,
        isTyping
      });
    });

    socket.on('read_messages', async (data) => {
      try {
        const { conversationId, messageIds } = data;

        if (!conversationId) return;

        if (messageIds && messageIds.length > 0) {
          await Message.updateMany(
            { _id: { $in: messageIds } },
            { readAt: new Date() }
          );
        } else {
          await messageService.markAsRead(conversationId, socket.userId, socket.userRole);
        }

        io.to(`conversation:${conversationId}`).emit('messages_read', {
          userId: socket.userId,
          name: socket.userName,
          conversationId,
          timestamp: new Date()
        });
      } catch (error) {
        console.error('Read messages error:', error);
      }
    });

    socket.on('link_knowledge', async (data) => {
      try {
        const { conversationId, knowledgeId } = data;

        if (!conversationId || !knowledgeId) {
          socket.emit('error', { message: 'Conversation ID and Knowledge ID required' });
          return;
        }

        const message = await messageService.createKnowledgeCardMessage(
          conversationId,
          knowledgeId,
          socket.userId,
          socket.userRole === 'agent' ? 'agent' : 'customer'
        );

        const populatedMessage = await Message.findById(message._id)
          .populate('senderId', 'name email role');

        io.to(`conversation:${conversationId}`).emit('new_message', {
          message: populatedMessage,
          conversationId,
          timestamp: new Date()
        });

        socket.emit('knowledge_linked', {
          conversationId,
          knowledgeId,
          messageId: message._id
        });
      } catch (error) {
        console.error('Link knowledge error:', error);
        socket.emit('error', { message: 'Failed to link knowledge' });
      }
    });

    socket.on('status_update', async (data) => {
      try {
        const { status } = data;

        if (!['online', 'offline', 'busy'].includes(status)) {
          socket.emit('error', { message: 'Invalid status' });
          return;
        }

        const user = await User.findById(socket.userId);
        if (user) {
          user.status = status;
          await user.save();
        }

        if (socket.userRole === 'agent') {
          io.to('agents').emit('agent_status_changed', {
            userId: socket.userId,
            name: socket.userName,
            status,
            changedAt: new Date()
          });
        }

        socket.emit('status_updated', { status });
      } catch (error) {
        console.error('Status update error:', error);
        socket.emit('error', { message: 'Failed to update status' });
      }
    });

    socket.on('disconnect', async () => {
      console.log('Client disconnected:', socket.id);

      if (socket.userId) {
        activeSessions.delete(socket.userId);

        const user = await User.findById(socket.userId);
        if (user) {
          user.status = 'offline';
          await user.save();
        }

        if (socket.userRole === 'agent') {
          io.to('agents').emit('agent_offline', {
            userId: socket.userId,
            name: socket.userName,
            offlineAt: new Date()
          });
        }

        console.log(`User ${socket.userName} disconnected`);
      }
    });
  });

  return {
    getActiveSessions: () => Array.from(activeSessions.values()),
    sendToConversation: (conversationId, event, data) => {
      io.to(`conversation:${conversationId}`).emit(event, data);
    },
    sendToAgents: (event, data) => {
      io.to('agents').emit(event, data);
    },
    sendToUser: (userId, event, data) => {
      const session = activeSessions.get(userId);
      if (session) {
        io.to(session.socketId).emit(event, data);
      }
    },
    broadcast: (event, data) => {
      io.emit(event, data);
    }
  };
};