const mongoose = require('mongoose');
const Ticket = require('../models/Ticket');
const User = require('../models/User');

const TICKET_STATUSES = {
  NEW: 'new',
  OPEN: 'open',
  PENDING: 'pending',
  ON_HOLD: 'on-hold',
  ESCALATED: 'escalated',
  SOLVED: 'solved',
  CLOSED: 'closed'
};

const STATUS_TRANSITIONS = {
  [TICKET_STATUSES.NEW]: {
    allowed: [TICKET_STATUSES.OPEN, TICKET_STATUSES.CLOSED],
    description: '新建工单可以被分配处理或直接关闭',
    forbiddenRollback: true
  },
  [TICKET_STATUSES.OPEN]: {
    allowed: [TICKET_STATUSES.PENDING, TICKET_STATUSES.ON_HOLD, TICKET_STATUSES.ESCALATED, TICKET_STATUSES.SOLVED, TICKET_STATUSES.CLOSED],
    description: '处理中工单可以转为待客户回复、暂停、升级、已解决或关闭',
    forbiddenRollback: true
  },
  [TICKET_STATUSES.PENDING]: {
    allowed: [TICKET_STATUSES.OPEN, TICKET_STATUSES.ON_HOLD, TICKET_STATUSES.ESCALATED, TICKET_STATUSES.SOLVED, TICKET_STATUSES.CLOSED],
    description: '待客户回复工单可以转为处理中、暂停、升级、已解决或关闭',
    forbiddenRollback: false
  },
  [TICKET_STATUSES.ON_HOLD]: {
    allowed: [TICKET_STATUSES.OPEN, TICKET_STATUSES.PENDING, TICKET_STATUSES.ESCALATED, TICKET_STATUSES.CLOSED],
    description: '暂停工单可以转为处理中、待客户回复、升级或关闭（不能直接设为已解决）',
    forbiddenRollback: false
  },
  [TICKET_STATUSES.ESCALATED]: {
    allowed: [TICKET_STATUSES.OPEN, TICKET_STATUSES.PENDING, TICKET_STATUSES.ON_HOLD, TICKET_STATUSES.SOLVED, TICKET_STATUSES.CLOSED],
    description: '已升级工单可以转为处理中、待客户回复、暂停、已解决或关闭',
    forbiddenRollback: true
  },
  [TICKET_STATUSES.SOLVED]: {
    allowed: [TICKET_STATUSES.OPEN, TICKET_STATUSES.CLOSED],
    description: '已解决工单可以被重开或最终关闭',
    forbiddenRollback: true
  },
  [TICKET_STATUSES.CLOSED]: {
    allowed: [TICKET_STATUSES.OPEN],
    description: '已关闭工单只能被重开',
    forbiddenRollback: true
  }
};

const PRE_CONDITIONS = {
  [TICKET_STATUSES.OPEN]: async (ticket, changedBy) => {
    if (ticket.status === TICKET_STATUSES.NEW && !ticket.assigneeId) {
      return {
        valid: false,
        reason: 'NEW_TO_OPEN_REQUIRES_ASSIGNEE',
        message: '新建工单转为处理中必须先分配给客服人员'
      };
    }
    return { valid: true };
  },

  [TICKET_STATUSES.PENDING]: async (ticket, changedBy) => {
    if (ticket.status === TICKET_STATUSES.NEW) {
      return {
        valid: false,
        reason: 'CANNOT_GO_FROM_NEW_TO_PENDING',
        message: '新建工单不能直接转为待客户回复状态'
      };
    }
    return { valid: true };
  },

  [TICKET_STATUSES.SOLVED]: async (ticket, changedBy) => {
    if (!ticket.assigneeId) {
      return {
        valid: false,
        reason: 'SOLVE_REQUIRES_ASSIGNEE',
        message: '工单必须分配给客服人员后才能标记为已解决'
      };
    }
    if (ticket.status === TICKET_STATUSES.NEW) {
      return {
        valid: false,
        reason: 'CANNOT_SOLVE_NEW_TICKET',
        message: '新建工单不能直接标记为已解决'
      };
    }
    if (ticket.status === TICKET_STATUSES.ON_HOLD) {
      return {
        valid: false,
        reason: 'CANNOT_SOLVE_ON_HOLD_TICKET',
        message: '暂停工单需要先恢复处理才能标记为已解决'
      };
    }
    return { valid: true };
  },

  [TICKET_STATUSES.CLOSED]: async (ticket, changedBy) => {
    if (ticket.status === TICKET_STATUSES.SOLVED) {
      return { valid: true };
    }
    if (ticket.status === TICKET_STATUSES.NEW) {
      if (!ticket.assigneeId) {
        return { valid: true, warning: 'Closing unassigned new ticket' };
      }
      return { valid: true };
    }
    return {
      valid: true,
      warning: 'Closing unsolved ticket - consider solving first',
      metadata: {
        requiresManagerApproval: ticket.priority === 'urgent' || ticket.priority === 'high'
      }
    };
  }
};

const HIGH_RISK_ACTIONS = {
  REOPEN: {
    name: '重开工单',
    requiredPermission: ['agent', 'admin'],
    allowedFromStatuses: [TICKET_STATUSES.SOLVED, TICKET_STATUSES.CLOSED],
    targetStatus: TICKET_STATUSES.OPEN,
    requiresReason: true
  },
  ESCALATE: {
    name: '升级工单',
    requiredPermission: ['agent', 'admin'],
    allowedFromStatuses: [TICKET_STATUSES.NEW, TICKET_STATUSES.OPEN, TICKET_STATUSES.PENDING, TICKET_STATUSES.ON_HOLD],
    targetStatus: TICKET_STATUSES.ESCALATED,
    requiresReason: true
  },
  REASSIGN: {
    name: '转派工单',
    requiredPermission: ['agent', 'admin'],
    allowedFromStatuses: [TICKET_STATUSES.NEW, TICKET_STATUSES.OPEN, TICKET_STATUSES.PENDING, TICKET_STATUSES.ON_HOLD, TICKET_STATUSES.ESCALATED],
    targetStatus: null,
    requiresReason: true,
    requiresNewAssignee: true
  },
  CLOSE: {
    name: '关闭工单',
    requiredPermission: ['agent', 'admin'],
    allowedFromStatuses: [TICKET_STATUSES.NEW, TICKET_STATUSES.OPEN, TICKET_STATUSES.PENDING, TICKET_STATUSES.ON_HOLD, TICKET_STATUSES.ESCALATED, TICKET_STATUSES.SOLVED],
    targetStatus: TICKET_STATUSES.CLOSED,
    requiresReason: true
  },
  PUT_ON_HOLD: {
    name: '暂停工单',
    requiredPermission: ['agent', 'admin'],
    allowedFromStatuses: [TICKET_STATUSES.OPEN, TICKET_STATUSES.PENDING],
    targetStatus: TICKET_STATUSES.ON_HOLD,
    requiresReason: true
  }
};

const SLA_CONFIG = {
  low: { firstResponseMinutes: 1440, resolutionMinutes: 10080, slaLevel: 'standard' },
  medium: { firstResponseMinutes: 480, resolutionMinutes: 4320, slaLevel: 'standard' },
  high: { firstResponseMinutes: 240, resolutionMinutes: 1440, slaLevel: 'premium' },
  urgent: { firstResponseMinutes: 60, resolutionMinutes: 480, slaLevel: 'urgent' }
};

const activeLocks = new Map();

class TicketStateMachine {
  constructor() {
    this.lockTimeout = 30000;
    this.maxLockRetries = 3;
  }

  async acquireLock(ticketId, userId, operation) {
    const lockKey = `ticket:${ticketId}`;
    const now = Date.now();

    const existingLock = activeLocks.get(lockKey);
    if (existingLock) {
      if (now - existingLock.acquiredAt < this.lockTimeout) {
        if (existingLock.userId === userId) {
          return { acquired: true, isOwner: true };
        }
        return {
          acquired: false,
          reason: 'LOCK_HELD_BY_ANOTHER',
          heldBy: existingLock.userId,
          heldSince: existingLock.acquiredAt,
          operation: existingLock.operation
        };
      }
    }

    activeLocks.set(lockKey, {
      ticketId,
      userId,
      operation,
      acquiredAt: now
    });

    setTimeout(() => {
      const currentLock = activeLocks.get(lockKey);
      if (currentLock && currentLock.acquiredAt === now) {
        activeLocks.delete(lockKey);
      }
    }, this.lockTimeout);

    return { acquired: true, isOwner: true };
  }

  async releaseLock(ticketId, userId) {
    const lockKey = `ticket:${ticketId}`;
    const existingLock = activeLocks.get(lockKey);

    if (existingLock && existingLock.userId === userId) {
      activeLocks.delete(lockKey);
      return { released: true };
    }

    return { released: false, reason: 'NOT_LOCK_OWNER' };
  }

  getLockStatus(ticketId) {
    const lockKey = `ticket:${ticketId}`;
    const lock = activeLocks.get(lockKey);
    if (!lock) return { locked: false };
    return {
      locked: true,
      userId: lock.userId,
      operation: lock.operation,
      acquiredAt: lock.acquiredAt,
      remainingTime: this.lockTimeout - (Date.now() - lock.acquiredAt)
    };
  }

  isValidTransition(currentStatus, nextStatus) {
    if (!STATUS_TRANSITIONS[currentStatus]) {
      return { valid: false, reason: 'INVALID_SOURCE_STATUS' };
    }
    if (!STATUS_TRANSITIONS[currentStatus].allowed.includes(nextStatus)) {
      return {
        valid: false,
        reason: 'INVALID_TRANSITION',
        allowedTransitions: STATUS_TRANSITIONS[currentStatus].allowed,
        description: STATUS_TRANSITIONS[currentStatus].description
      };
    }
    return { valid: true };
  }

  getValidTransitions(currentStatus) {
    if (!STATUS_TRANSITIONS[currentStatus]) {
      return { transitions: [], description: 'Unknown status' };
    }
    return {
      transitions: STATUS_TRANSITIONS[currentStatus].allowed,
      description: STATUS_TRANSITIONS[currentStatus].description
    };
  }

  isStatusTerminal(status) {
    return status === TICKET_STATUSES.CLOSED;
  }

  isStatusCompleted(status) {
    return [TICKET_STATUSES.SOLVED, TICKET_STATUSES.CLOSED].includes(status);
  }

  isStatusActive(status) {
    return [TICKET_STATUSES.NEW, TICKET_STATUSES.OPEN, TICKET_STATUSES.ESCALATED].includes(status);
  }

  isStatusWaiting(status) {
    return [TICKET_STATUSES.PENDING, TICKET_STATUSES.ON_HOLD].includes(status);
  }

  async validateHighRiskAction(action, ticket, userId, userRole, options = {}) {
    const actionConfig = HIGH_RISK_ACTIONS[action];
    if (!actionConfig) {
      return { valid: false, reason: 'UNKNOWN_ACTION' };
    }

    if (!actionConfig.requiredPermission.includes(userRole)) {
      return {
        valid: false,
        reason: 'INSUFFICIENT_PERMISSION',
        message: `${actionConfig.name}需要 ${actionConfig.requiredPermission.join(' 或 ')} 权限`
      };
    }

    if (!actionConfig.allowedFromStatuses.includes(ticket.status)) {
      return {
        valid: false,
        reason: 'INVALID_STATUS_FOR_ACTION',
        message: `当前状态(${ticket.status})不允许执行${actionConfig.name}`,
        allowedStatuses: actionConfig.allowedFromStatuses
      };
    }

    if (actionConfig.requiresReason && !options.reason) {
      return {
        valid: false,
        reason: 'REASON_REQUIRED',
        message: `${actionConfig.name}必须提供原因`
      };
    }

    if (actionConfig.requiresNewAssignee && !options.newAssigneeId) {
      return {
        valid: false,
        reason: 'NEW_ASSIGNEE_REQUIRED',
        message: '转派工单必须指定新的接收人'
      };
    }

    return { valid: true };
  }

  calculateSLA(priority, baseTime = null) {
    const config = SLA_CONFIG[priority] || SLA_CONFIG.medium;
    const now = baseTime || new Date();

    return {
      firstResponseDeadline: new Date(now.getTime() + config.firstResponseMinutes * 60 * 1000),
      resolutionDeadline: new Date(now.getTime() + config.resolutionMinutes * 60 * 1000),
      firstResponseMinutes: config.firstResponseMinutes,
      resolutionMinutes: config.resolutionMinutes,
      slaLevel: config.slaLevel,
      isBreached: false
    };
  }

  updateSLATiming(ticket, statusFrom, statusTo, changedAt) {
    const sla = ticket.sla || {};
    const updates = {};

    if (!sla.firstResponseDeadline) {
      Object.assign(updates, this.calculateSLA(ticket.priority, ticket.createdAt));
    }

    if ([TICKET_STATUSES.ON_HOLD].includes(statusFrom) &&
        [TICKET_STATUSES.OPEN, TICKET_STATUSES.PENDING, TICKET_STATUSES.ESCALATED].includes(statusTo)) {
      const pausedTime = sla.pausedTotalMinutes || 0;
      const lastPausedAt = sla.lastPausedAt || ticket.updatedAt;
      const additionalPauseMinutes = Math.round((changedAt - lastPausedAt) / 60000);

      updates.pausedTotalMinutes = pausedTime + additionalPauseMinutes;
      updates.lastPausedAt = null;

      if (sla.firstResponseDeadline && !sla.firstResponseAt) {
        const originalDeadline = new Date(sla.firstResponseDeadline);
        updates.firstResponseDeadline = new Date(originalDeadline.getTime() + additionalPauseMinutes * 60 * 1000);
      }
      if (sla.resolutionDeadline && !sla.resolvedAt) {
        const originalDeadline = new Date(sla.resolutionDeadline);
        updates.resolutionDeadline = new Date(originalDeadline.getTime() + additionalPauseMinutes * 60 * 1000);
      }
    }

    if ([TICKET_STATUSES.OPEN, TICKET_STATUSES.PENDING, TICKET_STATUSES.ESCALATED].includes(statusFrom) &&
        statusTo === TICKET_STATUSES.ON_HOLD) {
      updates.lastPausedAt = changedAt;
    }

    if (statusTo === TICKET_STATUSES.SOLVED) {
      updates.resolvedAt = changedAt;
      if (ticket.createdAt) {
        updates.actualResolutionTime = Math.round((changedAt - ticket.createdAt) / 60000);
      }
    }

    if (statusTo === TICKET_STATUSES.CLOSED) {
      updates.closedAt = changedAt;
      if (sla.isBreached === undefined) {
        updates.isBreached = false;
      }
    }

    return updates;
  }

  checkSLABreach(ticket) {
    const sla = ticket.sla || {};
    const now = new Date();
    const breaches = [];

    if (!sla.firstResponseAt && sla.firstResponseDeadline && now > sla.firstResponseDeadline) {
      breaches.push({
        type: 'FIRST_RESPONSE',
        deadline: sla.firstResponseDeadline,
        currentTime: now,
        lateMinutes: Math.round((now - sla.firstResponseDeadline) / 60000)
      });
    }

    if (!sla.resolvedAt && sla.resolutionDeadline && now > sla.resolutionDeadline) {
      breaches.push({
        type: 'RESOLUTION',
        deadline: sla.resolutionDeadline,
        currentTime: now,
        lateMinutes: Math.round((now - sla.resolutionDeadline) / 60000)
      });
    }

    return {
      isBreached: breaches.length > 0,
      breaches,
      currentSLA: sla
    };
  }

  recordFirstResponse(ticket, responderId, respondedAt) {
    if (ticket.sla.firstResponseAt) {
      return { alreadyRecorded: true, firstResponseAt: ticket.sla.firstResponseAt };
    }

    const updates = {};
    updates.firstResponseAt = respondedAt;

    if (ticket.createdAt) {
      updates.actualFirstResponseTime = Math.round((respondedAt - ticket.createdAt) / 60000);
    }

    return { alreadyRecorded: false, updates };
  }

  async executeTransitionWithLock(ticketId, targetStatus, changedBy, options = {}) {
    const { reason = '', metadata = {}, useLock = true } = options;

    let lockResult = null;
    if (useLock) {
      lockResult = await this.acquireLock(ticketId, changedBy, `TRANSITION_TO_${targetStatus}`);
      if (!lockResult.acquired) {
        return {
          success: false,
          error: 'CONCURRENT_LOCK',
          details: lockResult
        };
      }
    }

    try {
      const result = await this.executeTransition(ticketId, targetStatus, changedBy, reason, metadata);

      if (useLock) {
        await this.releaseLock(ticketId, changedBy);
      }

      return result;
    } catch (error) {
      if (useLock) {
        await this.releaseLock(ticketId, changedBy);
      }
      throw error;
    }
  }

  async executeTransition(ticketId, targetStatus, changedBy, reason = '', metadata = {}) {
    const ticket = await Ticket.findById(ticketId);
    if (!ticket) {
      return {
        success: false,
        error: 'TICKET_NOT_FOUND',
        message: '工单不存在'
      };
    }

    const currentStatus = ticket.status;

    if (currentStatus === targetStatus) {
      return {
        success: true,
        ticket,
        warning: 'NO_CHANGE',
        message: '工单已处于目标状态'
      };
    }

    const transitionValidation = this.isValidTransition(currentStatus, targetStatus);
    if (!transitionValidation.valid) {
      return {
        success: false,
        error: transitionValidation.reason,
        details: transitionValidation
      };
    }

    if (PRE_CONDITIONS[targetStatus]) {
      const preCondition = await PRE_CONDITIONS[targetStatus](ticket, changedBy);
      if (!preCondition.valid) {
        return {
          success: false,
          error: preCondition.reason,
          message: preCondition.message
        };
      }
    }

    const changedAt = new Date();
    const slaUpdates = this.updateSLATiming(ticket, currentStatus, targetStatus, changedAt);

    ticket.status = targetStatus;
    ticket.previousStatus = currentStatus;

    if (Object.keys(slaUpdates).length > 0) {
      ticket.sla = { ...ticket.sla, ...slaUpdates };
    }

    const transitionMetadata = {
      from: currentStatus,
      to: targetStatus,
      ...metadata
    };

    if (!ticket.statusHistory) {
      ticket.statusHistory = [];
    }
    ticket.statusHistory.push({
      status: targetStatus,
      changedBy,
      changedAt,
      reason: reason || `状态变更: ${currentStatus} -> ${targetStatus}`,
      metadata: transitionMetadata
    });

    if (!ticket.activityLog) {
      ticket.activityLog = [];
    }
    ticket.activityLog.push({
      action: 'status_change',
      description: `工单状态从 ${currentStatus} 变更为 ${targetStatus}`,
      actor: changedBy,
      actorType: 'user',
      performedAt: changedAt,
      metadata: transitionMetadata
    });

    await ticket.save();

    const breachCheck = this.checkSLABreach(ticket);

    return {
      success: true,
      ticket,
      oldStatus: currentStatus,
      newStatus: targetStatus,
      changedBy,
      changedAt,
      slaUpdates,
      isSLABreached: breachCheck.isBreached,
      breachDetails: breachCheck.breaches
    };
  }

  async reopenTicket(ticketId, userId, userRole, reason) {
    const ticket = await Ticket.findById(ticketId);
    if (!ticket) {
      return { success: false, error: 'TICKET_NOT_FOUND' };
    }

    const actionValidation = await this.validateHighRiskAction('REOPEN', ticket, userId, userRole, { reason });
    if (!actionValidation.valid) {
      return { success: false, ...actionValidation };
    }

    const lockResult = await this.acquireLock(ticketId, userId, 'REOPEN');
    if (!lockResult.acquired) {
      return { success: false, error: 'CONCURRENT_LOCK', details: lockResult };
    }

    try {
      const now = new Date();
      const oldStatus = ticket.status;

      ticket.status = TICKET_STATUSES.OPEN;
      ticket.previousStatus = oldStatus;
      ticket.reopenedAt = now;
      ticket.reopenedBy = userId;
      ticket.reopenCount = (ticket.reopenCount || 0) + 1;

      if (ticket.sla) {
        const priority = ticket.priority;
        const newSLA = this.calculateSLA(priority, now);
        ticket.sla = {
          ...ticket.sla,
          ...newSLA,
          resolvedAt: undefined,
          closedAt: undefined,
          reopenInfo: {
            reopenedFrom: oldStatus,
            reopenedAt: now
          }
        };
      }

      ticket.statusHistory.push({
        status: TICKET_STATUSES.OPEN,
        changedBy: userId,
        changedAt: now,
        reason: reason || '工单被重新打开',
        metadata: {
          from: oldStatus,
          to: TICKET_STATUSES.OPEN,
          action: 'reopen'
        }
      });

      ticket.activityLog.push({
        action: 'reopen',
        description: `工单从 ${oldStatus} 被重新打开`,
        actor: userId,
        actorType: 'user',
        performedAt: now,
        metadata: { oldStatus, reason }
      });

      await ticket.save();
      await this.releaseLock(ticketId, userId);

      return {
        success: true,
        ticket,
        oldStatus,
        newStatus: TICKET_STATUSES.OPEN,
        reopenedBy: userId,
        reopenedAt: now,
        reason
      };
    } catch (error) {
      await this.releaseLock(ticketId, userId);
      throw error;
    }
  }

  async reassignTicket(ticketId, newAssigneeId, userId, userRole, reason) {
    const ticket = await Ticket.findById(ticketId);
    if (!ticket) {
      return { success: false, error: 'TICKET_NOT_FOUND' };
    }

    const actionValidation = await this.validateHighRiskAction('REASSIGN', ticket, userId, userRole, {
      reason,
      newAssigneeId
    });
    if (!actionValidation.valid) {
      return { success: false, ...actionValidation };
    }

    const newAssignee = await User.findById(newAssigneeId);
    if (!newAssignee || newAssignee.role !== 'agent') {
      return {
        success: false,
        error: 'INVALID_ASSIGNEE',
        message: '新的接收人必须是客服人员'
      };
    }

    const lockResult = await this.acquireLock(ticketId, userId, 'REASSIGN');
    if (!lockResult.acquired) {
      return { success: false, error: 'CONCURRENT_LOCK', details: lockResult };
    }

    try {
      const now = new Date();
      const oldAssigneeId = ticket.assigneeId;

      ticket.assigneeId = newAssigneeId;

      ticket.assignmentHistory.push({
        assigneeId: newAssigneeId,
        assignedBy: userId,
        assignedAt: now,
        reason: reason || '工单转派',
        previousAssigneeId: oldAssigneeId
      });

      if (ticket.status === TICKET_STATUSES.NEW) {
        ticket.status = TICKET_STATUSES.OPEN;
        ticket.previousStatus = TICKET_STATUSES.NEW;
        ticket.statusHistory.push({
          status: TICKET_STATUSES.OPEN,
          changedBy: userId,
          changedAt: now,
          reason: '分配给客服人员，自动转为处理中',
          metadata: {
            from: TICKET_STATUSES.NEW,
            to: TICKET_STATUSES.OPEN,
            action: 'assign'
          }
        });
      }

      ticket.activityLog.push({
        action: 'reassign',
        description: `工单从 ${oldAssigneeId || '未分配'} 转派给 ${newAssigneeId}`,
        actor: userId,
        actorType: 'user',
        performedAt: now,
        metadata: { oldAssigneeId, newAssigneeId, reason }
      });

      await ticket.save();
      await this.releaseLock(ticketId, userId);

      return {
        success: true,
        ticket,
        oldAssigneeId,
        newAssigneeId,
        assignedBy: userId,
        assignedAt: now,
        reason
      };
    } catch (error) {
      await this.releaseLock(ticketId, userId);
      throw error;
    }
  }

  async escalateTicket(ticketId, userId, userRole, reason, targetGroup = null) {
    const ticket = await Ticket.findById(ticketId);
    if (!ticket) {
      return { success: false, error: 'TICKET_NOT_FOUND' };
    }

    const actionValidation = await this.validateHighRiskAction('ESCALATE', ticket, userId, userRole, { reason });
    if (!actionValidation.valid) {
      return { success: false, ...actionValidation };
    }

    const lockResult = await this.acquireLock(ticketId, userId, 'ESCALATE');
    if (!lockResult.acquired) {
      return { success: false, error: 'CONCURRENT_LOCK', details: lockResult };
    }

    try {
      const result = await this.executeTransition(
        ticketId,
        TICKET_STATUSES.ESCALATED,
        userId,
        reason,
        { targetGroup, action: 'escalate' }
      );

      await this.releaseLock(ticketId, userId);

      if (result.success && targetGroup) {
        ticket.groupId = targetGroup;
        await ticket.save();
      }

      return result;
    } catch (error) {
      await this.releaseLock(ticketId, userId);
      throw error;
    }
  }

  async putOnHold(ticketId, userId, userRole, reason) {
    const ticket = await Ticket.findById(ticketId);
    if (!ticket) {
      return { success: false, error: 'TICKET_NOT_FOUND' };
    }

    const actionValidation = await this.validateHighRiskAction('PUT_ON_HOLD', ticket, userId, userRole, { reason });
    if (!actionValidation.valid) {
      return { success: false, ...actionValidation };
    }

    return this.executeTransitionWithLock(
      ticketId,
      TICKET_STATUSES.ON_HOLD,
      userId,
      { reason, metadata: { action: 'put_on_hold' } }
    );
  }

  async closeTicket(ticketId, userId, userRole, reason, options = {}) {
    const { sendSurvey = true, notifyCustomer = true } = options;
    const ticket = await Ticket.findById(ticketId);

    if (!ticket) {
      return { success: false, error: 'TICKET_NOT_FOUND' };
    }

    const actionValidation = await this.validateHighRiskAction('CLOSE', ticket, userId, userRole, { reason });
    if (!actionValidation.valid) {
      return { success: false, ...actionValidation };
    }

    return this.executeTransitionWithLock(
      ticketId,
      TICKET_STATUSES.CLOSED,
      userId,
      {
        reason,
        metadata: {
          action: 'close',
          sendSurvey,
          notifyCustomer
        }
      }
    );
  }

  getStatusInfo(status) {
    const info = {
      [TICKET_STATUSES.NEW]: {
        displayName: '新建',
        color: '#1890ff',
        category: 'active',
        isTerminal: false,
        description: '工单已创建，等待分配'
      },
      [TICKET_STATUSES.OPEN]: {
        displayName: '处理中',
        color: '#52c41a',
        category: 'active',
        isTerminal: false,
        description: '客服正在处理'
      },
      [TICKET_STATUSES.PENDING]: {
        displayName: '待客户回复',
        color: '#faad14',
        category: 'waiting',
        isTerminal: false,
        description: '等待客户回复'
      },
      [TICKET_STATUSES.ON_HOLD]: {
        displayName: '暂停',
        color: '#8c8c8c',
        category: 'waiting',
        isTerminal: false,
        description: '工单暂停处理（SLA计时暂停）'
      },
      [TICKET_STATUSES.ESCALATED]: {
        displayName: '已升级',
        color: '#ff4d4f',
        category: 'active',
        isTerminal: false,
        description: '工单已升级处理'
      },
      [TICKET_STATUSES.SOLVED]: {
        displayName: '已解决',
        color: '#722ed1',
        category: 'completed',
        isTerminal: false,
        description: '问题已解决，等待确认或关闭'
      },
      [TICKET_STATUSES.CLOSED]: {
        displayName: '已关闭',
        color: '#bfbfbf',
        category: 'completed',
        isTerminal: true,
        description: '工单已最终关闭'
      }
    };

    return info[status] || {
      displayName: status,
      color: '#bfbfbf',
      category: 'unknown',
      isTerminal: false,
      description: '未知状态'
    };
  }

  getAllStatuses() {
    return Object.entries(TICKET_STATUSES).map(([key, value]) => ({
      key,
      value,
      ...this.getStatusInfo(value)
    }));
  }

  getTransitionGraph() {
    const graph = {};
    for (const [status, config] of Object.entries(STATUS_TRANSITIONS)) {
      graph[status] = {
        ...this.getStatusInfo(status),
        transitions: config.allowed.map(target => ({
          target,
          targetInfo: this.getStatusInfo(target)
        })),
        description: config.description
      };
    }
    return graph;
  }
}

module.exports = new TicketStateMachine();
module.exports.STATUS_TRANSITIONS = STATUS_TRANSITIONS;
module.exports.PRE_CONDITIONS = PRE_CONDITIONS;
module.exports.HIGH_RISK_ACTIONS = HIGH_RISK_ACTIONS;
module.exports.SLA_CONFIG = SLA_CONFIG;
module.exports.TICKET_STATUSES = TICKET_STATUSES;
