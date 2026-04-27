const Ticket = require('../models/Ticket');

const STATUS_TRANSITIONS = {
  new: {
    allowed: ['open', 'closed'],
    description: 'New ticket can be opened or closed'
  },
  open: {
    allowed: ['pending', 'solved', 'closed', 'on-hold', 'escalated'],
    description: 'Open ticket can be put pending, solved, closed, on-hold, or escalated'
  },
  pending: {
    allowed: ['open', 'solved', 'closed', 'escalated'],
    description: 'Pending ticket can be reopened, solved, closed, or escalated'
  },
  'on-hold': {
    allowed: ['open', 'pending', 'closed', 'escalated'],
    description: 'On-hold ticket can be reopened, pending, closed, or escalated'
  },
  escalated: {
    allowed: ['open', 'pending', 'solved', 'closed'],
    description: 'Escalated ticket can be moved to open, pending, solved, or closed'
  },
  solved: {
    allowed: ['open', 'closed'],
    description: 'Solved ticket can be reopened or closed'
  },
  closed: {
    allowed: ['open'],
    description: 'Closed ticket can only be reopened'
  }
};

const PRE_CONDITIONS = {
  solved: (ticket) => {
    if (!ticket.assigneeId) {
      return { valid: false, reason: 'Ticket must be assigned to an agent before solving' };
    }
    return { valid: true };
  },
  closed: (ticket) => {
    if (ticket.status === 'new' && !ticket.assigneeId) {
      return { valid: true };
    }
    if (ticket.status === 'solved') {
      return { valid: true };
    }
    if (ticket.status === 'open' || ticket.status === 'pending') {
      return { valid: true, warning: 'Closing an unsolved ticket may require customer confirmation' };
    }
    return { valid: true };
  }
};

const POST_ACTIONS = {
  solved: async (ticket, changedBy, reason) => {
    ticket.sla.resolvedAt = new Date();
    if (ticket.sla.resolutionDeadline) {
      const resolutionTime = ticket.sla.resolvedAt - ticket.createdAt;
      ticket.sla.actualResolutionTime = Math.round(resolutionTime / 1000 / 60);
    }
  },
  closed: async (ticket, changedBy, reason) => {
    ticket.closedAt = new Date();
    if (ticket.sla.isBreached === undefined) {
      ticket.sla.isBreached = false;
    }
  }
};

class StateMachine {
  isValidTransition(currentStatus, nextStatus) {
    if (!STATUS_TRANSITIONS[currentStatus]) {
      return false;
    }
    return STATUS_TRANSITIONS[currentStatus].allowed.includes(nextStatus);
  }

  getValidTransitions(currentStatus) {
    if (!STATUS_TRANSITIONS[currentStatus]) {
      return [];
    }
    return STATUS_TRANSITIONS[currentStatus].allowed;
  }

  getTransitionDescription(currentStatus) {
    if (!STATUS_TRANSITIONS[currentStatus]) {
      return 'Unknown status';
    }
    return STATUS_TRANSITIONS[currentStatus].description;
  }

  checkPreCondition(status, ticket) {
    if (!PRE_CONDITIONS[status]) {
      return { valid: true };
    }
    return PRE_CONDITIONS[status](ticket);
  }

  async executePostAction(status, ticket, changedBy, reason) {
    if (POST_ACTIONS[status]) {
      await POST_ACTIONS[status](ticket, changedBy, reason);
    }
  }

  async transitionState(ticket, newStatus, changedBy, reason) {
    const currentStatus = ticket.status;

    if (currentStatus === newStatus) {
      return {
        success: true,
        ticket,
        warning: 'Status unchanged - already in target state'
      };
    }

    if (!this.isValidTransition(currentStatus, newStatus)) {
      return {
        success: false,
        ticket,
        error: `Invalid transition: ${currentStatus} -> ${newStatus}`,
        validTransitions: this.getValidTransitions(currentStatus)
      };
    }

    const preCondition = this.checkPreCondition(newStatus, ticket);
    if (!preCondition.valid) {
      return {
        success: false,
        ticket,
        error: preCondition.reason
      };
    }

    const oldStatus = ticket.status;
    ticket.status = newStatus;

    ticket.statusHistory.push({
      status: newStatus,
      changedBy,
      changedAt: new Date(),
      reason: reason || `Status changed from ${oldStatus} to ${newStatus}`,
      metadata: {
        from: oldStatus,
        to: newStatus
      }
    });

    await this.executePostAction(newStatus, ticket, changedBy, reason);

    await ticket.save();

    return {
      success: true,
      ticket,
      oldStatus,
      newStatus,
      warning: preCondition.warning
    };
  }

  canAssign(ticket) {
    return ['new', 'open', 'pending', 'on-hold'].includes(ticket.status);
  }

  canReopen(ticket) {
    return ['solved', 'closed'].includes(ticket.status);
  }

  canEscalate(ticket) {
    return ['new', 'open', 'pending', 'on-hold'].includes(ticket.status);
  }

  canClose(ticket) {
    return ['new', 'open', 'pending', 'solved', 'on-hold', 'escalated'].includes(ticket.status);
  }

  getStatusCategory(status) {
    const categories = {
      active: ['new', 'open', 'escalated'],
      waiting: ['pending', 'on-hold'],
      completed: ['solved', 'closed']
    };

    for (const [category, statuses] of Object.entries(categories)) {
      if (statuses.includes(status)) {
        return category;
      }
    }
    return 'unknown';
  }

  getStatusPriority(status) {
    const priorities = {
      'new': 1,
      'open': 2,
      'escalated': 3,
      'pending': 4,
      'on-hold': 5,
      'solved': 6,
      'closed': 7
    };
    return priorities[status] || 99;
  }

  getStatusDisplayName(status) {
    const names = {
      'new': '新建',
      'open': '处理中',
      'pending': '待客户回复',
      'on-hold': '暂停',
      'escalated': '已升级',
      'solved': '已解决',
      'closed': '已关闭'
    };
    return names[status] || status;
  }

  getStatusColor(status) {
    const colors = {
      'new': '#1890ff',
      'open': '#52c41a',
      'pending': '#faad14',
      'on-hold': '#8c8c8c',
      'escalated': '#ff4d4f',
      'solved': '#722ed1',
      'closed': '#bfbfbf'
    };
    return colors[status] || '#bfbfbf';
  }
}

module.exports = new StateMachine();