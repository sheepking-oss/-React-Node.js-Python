const Message = require('../models/Message');
const Conversation = require('../models/Conversation');
const Ticket = require('../models/Ticket');
const User = require('../models/User');
const messageService = require('../services/messageService');
const aiService = require('../services/aiService');
const ticketAccessControlService = require('../services/ticketAccessControlService');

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
          joinedAt: new Date(),
          contextId: conversation.contextId,
          ticketId: conversation.ticketId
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
        const { conversationId, content, messageType = 'text', metadata = {}, replyToMessageId } = data;

        if (!conversationId || !content) {
          socket.emit('message_error', { message: 'Conversation ID and content required' });
          return;
        }

        const conversation = await Conversation.findById(conversationId);
        if (!conversation) {
          socket.emit('message_error', { message: 'Conversation not found' });
          return;
        }

        if (conversation.status === 'closed') {
          socket.emit('message_error', {
            type: 'CONVERSATION_CLOSED',
          message: 'This conversation has been closed',
          conversationId
        });
        return;
      }

      let ticket = null;
      let ticketStatusCheck = null;

      if (conversation.ticketId) {
        ticket = await Ticket.findById(conversation.ticketId);

        if (ticket) {
          ticketStatusCheck = ticket.canWriteMessage(
            socket.userRole === 'agent' ? 'agent' : 'customer'
          );

          if (!ticketStatusCheck.allowed) {
            if (ticketStatusCheck.requiresReopen && socket.userRole === 'customer') {
              socket.emit('message_blocked_reopen_available', {
                type: 'TICKET_REQUIRES_REOPEN',
                message: ticketStatusCheck.message,
                ticketId: ticket._id,
                ticketNumber: ticket.ticketNumber,
                ticketStatus: ticket.status,
                reopenAllowed: ticket.messageWritePolicy?.reopenOnCustomerReply,
                details: {
                  allowWriteAfterClose: ticket.messageWritePolicy?.allowWriteAfterClose
                }
              });
              return;
            }

            socket.emit('message_blocked', {
              type: 'TICKET_CLOSED',
              message: ticketStatusCheck.message,
              ticketId: ticket._id,
              ticketNumber: ticket.ticketNumber,
              ticketStatus: ticket.status,
              closedAt: ticket.closedAt,
              details: ticketAccessControlService.generateBlockedResponse({
                reason: 'TICKET_CLOSED',
                details: {
                  ticketStatus: ticket.status,
                  closedAt: ticket.closedAt
                }
              })
            });
            return;
          }
        }
      }

      try {
        const result = await messageService.sendMessageWithAI(
          conversation,
          {
            content,
            messageType,
            metadata: {
              ...metadata,
              replyToMessageId
            }
          },
          {
            userId: socket.userId,
            role: socket.userRole
          }
        );

        const { message, ticketWriteCheck, contextId, aiRecommendations } = result;

        io.to(`conversation:${conversationId}`).emit('new_message', {
          message,
          conversationId,
          contextId,
          ticketId: conversation.ticketId,
          ticketWriteCheck,
          timestamp: new Date()
        });

        if (aiRecommendations) {
          socket.emit('ai_recommendations', {
            conversationId,
            recommendations: aiRecommendations,
            timestamp: new Date()
          });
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
      } catch (sendError) {
        let errorData = { message: 'Failed to send message' };

        try {
          errorData = JSON.parse(sendError.message);
        } catch (e) {
          errorData = { message: sendError.message };
        }

        if (errorData.type === 'TICKET_REQUIRES_REOPEN') {
          socket.emit('message_blocked_reopen_available', errorData);
        } else if (errorData.type === 'TICKET_CLOSED') {
          socket.emit('message_blocked', errorData);
        } else {
          socket.emit('message_error', errorData);
        }

        console.error('Send message error:', sendError);
      }
    } catch (error) {
      console.error('Send message error:', error);
      socket.emit('message_error', { message: 'Failed to send message' });
    }
  });

  socket.on('reopen_ticket_and_send', async (data) => {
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

      if (!conversation.ticketId) {
        socket.emit('message_error', { message: 'Conversation not linked to a ticket' });
        return;
      }

      const ticket = await Ticket.findById(conversation.ticketId);
      if (!ticket) {
        socket.emit('message_error', { message: 'Ticket not found' });
        return;
      }

      if (!ticket.isClosedOrSolved()) {
        socket.emit('message_error', { message: 'Ticket is not closed or solved' });
        return;
      }

      const result = await messageService.createMessageWithReopenOption(
        conversationId,
        socket.userId,
        socket.userRole === 'agent' ? 'agent' : 'customer',
        content,
        messageType,
        metadata
      );

      const { message, ticketWriteCheck, contextId } = result;

      io.to(`conversation:${conversationId}`).emit('new_message', {
        message,
        conversationId,
        contextId,
        ticketId: conversation.ticketId,
        ticketWriteCheck,
        ticketReopened: true,
        timestamp: new Date()
      });

      io.to(`conversation:${conversationId}`).emit('ticket_reopened', {
        ticketId: ticket._id,
        ticketNumber: ticket.ticketNumber,
        oldStatus: ticket.previousStatus || 'solved',
        newStatus: 'open',
        reopenedBy: socket.userId,
        reopenedByName: socket.userName,
        reopenedAt: new Date()
      });

      socket.emit('ticket_reopened_success', {
        ticketId: ticket._id,
        messageId: message._id
      });

      console.log(`Ticket ${ticket._id} reopened by ${socket.userName} with message`);
    } catch (error) {
      console.error('Reopen ticket and send error:', error);
      socket.emit('message_error', { message: 'Failed to reopen ticket and send message' });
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

      const conversation = await Conversation.findById(conversationId);
      if (!conversation) {
        socket.emit('error', { message: 'Conversation not found' });
        return;
      }

      if (conversation.ticketId) {
        const ticket = await Ticket.findById(conversation.ticketId);
        if (ticket) {
          const writeCheck = ticket.canWriteMessage(
            socket.userRole === 'agent' ? 'agent' : 'customer'
          );
          if (!writeCheck.allowed) {
            socket.emit('error', { message: 'Cannot send message to closed ticket' });
            return;
          }
        }
      }

      const message = await messageService.createKnowledgeCardMessage(
        conversationId,
        knowledgeId,
        socket.userId,
        socket.userRole === 'agent' ? 'agent' : 'customer'
      );

      io.to(`conversation:${conversationId}`).emit('new_message', {
        message,
        conversationId,
        contextId: conversation.contextId,
        ticketId: conversation.ticketId,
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
  },
  notifyTicketStatusChange: async (ticketId, oldStatus, newStatus, changedBy, changedByName) => {
    const ticket = await Ticket.findById(ticketId);
    if (!ticket || !ticket.conversationId) return;

    const conversation = await Conversation.findById(ticket.conversationId);
    if (!conversation) return;

    io.to(`conversation:${conversation._id}`).emit('ticket_status_changed', {
      ticketId: ticket._id,
      ticketNumber: ticket.ticketNumber,
      oldStatus,
      newStatus,
      changedBy,
      changedByName,
      changedAt: new Date(),
      contextId: conversation.contextId
    });

    if (newStatus === 'closed' || newStatus === 'solved') {
      io.to(`conversation:${conversation._id}`).emit('ticket_closed_warning', {
        type: 'TICKET_STATUS_UPDATE',
        message: `Ticket status changed to ${newStatus}. No more messages will be accepted after this point.`,
        ticketId: ticket._id,
        ticketStatus: newStatus,
        canReopen: ticket.messageWritePolicy?.reopenOnCustomerReply,
        details: {
          allowWriteAfterClose: ticket.messageWritePolicy?.allowWriteAfterClose,
          autoCloseDelayHours: ticket.messageWritePolicy?.autoCloseDelayHours
        }
      });
    }
  }
};
};