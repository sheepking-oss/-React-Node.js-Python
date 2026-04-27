const Ticket = require('../models/Ticket');
const Conversation = require('../models/Conversation');
const User = require('../models/User');
const { v4: uuidv4 } = require('uuid');
const stateMachine = require('./stateMachine');
const assignmentService = require('./assignmentService');

class TicketService {
  async generateTicketNumber() {
    const date = new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const random = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
    return `TK-${year}${month}-${random}`;
  }

  async createTicket(ticketData, requesterId) {
    const ticketNumber = await this.generateTicketNumber();

    const ticket = new Ticket({
      ticketNumber,
      title: ticketData.title,
      description: ticketData.description,
      customerId: ticketData.customerId || requesterId,
      assigneeId: ticketData.assigneeId,
      priority: ticketData.priority || 'medium',
      status: 'new',
      tags: ticketData.tags || [],
      category: ticketData.category || '',
      subCategory: ticketData.subCategory || '',
      dueDate: ticketData.dueDate,
      customFields: ticketData.customFields || {}
    });

    const slaConfig = this.getSLAConfig(ticket.priority);
    ticket.sla = {
      firstResponseDeadline: new Date(Date.now() + slaConfig.firstResponseHours * 60 * 60 * 1000),
      resolutionDeadline: new Date(Date.now() + slaConfig.resolutionHours * 60 * 60 * 1000),
      isBreached: false
    };

    ticket.statusHistory.push({
      status: 'new',
      changedBy: requesterId,
      changedAt: new Date(),
      reason: 'Ticket created'
    });

    await ticket.save();

    if (!ticket.assigneeId) {
      try {
        const assignedAgent = await assignmentService.findBestAgent(ticket);
        if (assignedAgent) {
          ticket.assigneeId = assignedAgent._id;
          ticket.assignmentHistory.push({
            assigneeId: assignedAgent._id,
            assignedBy: null,
            assignedAt: new Date(),
            reason: 'Auto-assigned by system'
          });

          if (ticket.status === 'new') {
            ticket.status = 'open';
            ticket.statusHistory.push({
              status: 'open',
              changedBy: null,
              changedAt: new Date(),
              reason: 'Auto-assigned to agent'
            });
          }

          assignedAgent.currentLoad = (assignedAgent.currentLoad || 0) + 1;
          await assignedAgent.save();
          await ticket.save();
        }
      } catch (error) {
        console.error('Auto-assignment error:', error);
      }
    }

    return ticket;
  }

  getSLAConfig(priority) {
    const configs = {
      low: { firstResponseHours: 24, resolutionHours: 168 },
      medium: { firstResponseHours: 8, resolutionHours: 72 },
      high: { firstResponseHours: 4, resolutionHours: 24 },
      urgent: { firstResponseHours: 1, resolutionHours: 8 }
    };
    return configs[priority] || configs.medium;
  }

  async createFromConversation(conversation, ticketData, agentId) {
    const ticket = await this.createTicket({
      title: ticketData.title || conversation.subject,
      description: ticketData.description || conversation.subject,
      customerId: conversation.customerId,
      priority: ticketData.priority || conversation.priority,
      tags: ticketData.tags || conversation.tags,
      category: ticketData.category || ''
    }, agentId);

    ticket.conversationId = conversation._id;
    await ticket.save();

    return ticket;
  }

  async updatePriority(ticketId, newPriority, changedById) {
    const ticket = await Ticket.findById(ticketId);
    if (!ticket) {
      throw new Error('Ticket not found');
    }

    if (ticket.priority === newPriority) {
      return ticket;
    }

    const oldPriority = ticket.priority;
    ticket.priority = newPriority;

    const slaConfig = this.getSLAConfig(newPriority);
    if (!ticket.sla.firstResponseAt) {
      ticket.sla.firstResponseDeadline = new Date(Date.now() + slaConfig.firstResponseHours * 60 * 60 * 1000);
    }
    if (!ticket.sla.resolvedAt) {
      ticket.sla.resolutionDeadline = new Date(Date.now() + slaConfig.resolutionHours * 60 * 60 * 1000);
    }

    ticket.statusHistory.push({
      status: ticket.status,
      changedBy: changedById,
      changedAt: new Date(),
      reason: `Priority changed from ${oldPriority} to ${newPriority}`,
      metadata: { oldPriority, newPriority }
    });

    await ticket.save();
    return ticket;
  }

  async checkSLABreach(ticketId) {
    const ticket = await Ticket.findById(ticketId);
    if (!ticket) {
      return null;
    }

    const now = new Date();
    let isBreached = false;
    let breachReason = '';

    if (!ticket.sla.firstResponseAt && ticket.sla.firstResponseDeadline && now > ticket.sla.firstResponseDeadline) {
      isBreached = true;
      breachReason = 'First response SLA breached';
    }

    if (!ticket.sla.resolvedAt && ticket.sla.resolutionDeadline && now > ticket.sla.resolutionDeadline) {
      isBreached = true;
      breachReason = breachReason ? `${breachReason}, Resolution SLA breached` : 'Resolution SLA breached';
    }

    if (isBreached && !ticket.sla.isBreached) {
      ticket.sla.isBreached = true;
      ticket.sla.breachReason = breachReason;
      await ticket.save();
    }

    return {
      isBreached,
      breachReason,
      ticket
    };
  }

  async addNote(ticketId, noteData, authorId) {
    const ticket = await Ticket.findById(ticketId);
    if (!ticket) {
      throw new Error('Ticket not found');
    }

    if (!ticket.notes) {
      ticket.notes = [];
    }

    ticket.notes.push({
      content: noteData.content,
      authorId,
      isInternal: noteData.isInternal !== false,
      createdAt: new Date()
    });

    await ticket.save();
    return ticket;
  }

  async batchUpdate(ticketIds, updateData, updatedById) {
    const tickets = await Ticket.find({ _id: { $in: ticketIds } });

    const updates = [];
    for (const ticket of tickets) {
      let hasChanges = false;

      if (updateData.status && updateData.status !== ticket.status) {
        const isValidTransition = stateMachine.isValidTransition(ticket.status, updateData.status);
        if (isValidTransition) {
          ticket.status = updateData.status;
          ticket.statusHistory.push({
            status: updateData.status,
            changedBy: updatedById,
            changedAt: new Date(),
            reason: 'Batch update'
          });
          hasChanges = true;
        }
      }

      if (updateData.priority && updateData.priority !== ticket.priority) {
        ticket.priority = updateData.priority;
        hasChanges = true;
      }

      if (updateData.assigneeId && updateData.assigneeId !== ticket.assigneeId?.toString()) {
        ticket.assigneeId = updateData.assigneeId;
        ticket.assignmentHistory.push({
          assigneeId: updateData.assigneeId,
          assignedBy: updatedById,
          assignedAt: new Date(),
          reason: 'Batch assignment'
        });
        hasChanges = true;
      }

      if (hasChanges) {
        updates.push(ticket.save());
      }
    }

    return Promise.all(updates);
  }

  async getTicketMetrics(ticketId) {
    const ticket = await Ticket.findById(ticketId);
    if (!ticket) {
      throw new Error('Ticket not found');
    }

    const metrics = {
      ticketId: ticket._id,
      ticketNumber: ticket.ticketNumber,
      status: ticket.status,
      priority: ticket.priority
    };

    if (ticket.sla.firstResponseAt && ticket.createdAt) {
      metrics.firstResponseTime = (ticket.sla.firstResponseAt - ticket.createdAt) / 1000 / 60;
    }

    if (ticket.sla.resolvedAt && ticket.createdAt) {
      metrics.resolutionTime = (ticket.sla.resolvedAt - ticket.createdAt) / 1000 / 60;
    }

    if (ticket.assignmentHistory && ticket.assignmentHistory.length > 1) {
      metrics.reassignmentCount = ticket.assignmentHistory.length - 1;
    }

    if (ticket.statusHistory) {
      metrics.statusChanges = ticket.statusHistory.length;
      
      const pendingTransitions = ticket.statusHistory.filter(h => h.status === 'pending');
      metrics.pendingCount = pendingTransitions.length;
    }

    return metrics;
  }
}

module.exports = new TicketService();