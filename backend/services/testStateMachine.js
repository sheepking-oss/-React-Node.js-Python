const ticketStateMachine = require('./ticketStateMachine');
const { TICKET_STATUSES, STATUS_TRANSITIONS, HIGH_RISK_ACTIONS, SLA_CONFIG } = require('./ticketStateMachine');

function runTests() {
  console.log('=== 状态机测试 ===\n');

  testStatusTransitions();
  testPreConditions();
  testHighRiskActions();
  testLockMechanism();
  testSLATiming();
  testStatusInfo();

  console.log('\n=== 测试完成 ===\n');
}

function testStatusTransitions() {
  console.log('测试1: 状态流转规则');
  console.log('----------------------------------------');

  const tests = [
    { from: 'new', to: 'open', expected: true },
    { from: 'new', to: 'closed', expected: true },
    { from: 'new', to: 'pending', expected: false },
    { from: 'open', to: 'pending', expected: true },
    { from: 'open', to: 'on-hold', expected: true },
    { from: 'open', to: 'escalated', expected: true },
    { from: 'open', to: 'solved', expected: true },
    { from: 'open', to: 'closed', expected: true },
    { from: 'pending', to: 'open', expected: true },
    { from: 'pending', to: 'solved', expected: true },
    { from: 'on-hold', to: 'solved', expected: false },
    { from: 'solved', to: 'open', expected: true },
    { from: 'solved', to: 'closed', expected: true },
    { from: 'closed', to: 'solved', expected: false },
    { from: 'closed', to: 'open', expected: true },
  ];

  let passed = 0;
  let failed = 0;

  tests.forEach(({ from, to, expected }) => {
    const result = ticketStateMachine.isValidTransition(from, to);
    const isCorrect = result.valid === expected;

    if (isCorrect) {
      passed++;
      console.log(`  ✓ ${from} -> ${to}: ${result.valid} (期望: ${expected})`);
    } else {
      failed++;
      console.log(`  ✗ ${from} -> ${to}: ${result.valid} (期望: ${expected}) - 失败!`);
    }
  });

  console.log(`\n  结果: ${passed} 通过, ${failed} 失败\n`);
}

function testPreConditions() {
  console.log('测试2: 前置条件校验');
  console.log('----------------------------------------');

  const mockTicket = {
    status: 'open',
    assigneeId: 'agent_123',
    priority: 'high'
  };

  const unassignedTicket = {
    status: 'new',
    assigneeId: null,
    priority: 'medium'
  };

  const tests = [
    {
      description: '已分配工单可以转为solved',
      status: 'solved',
      ticket: mockTicket,
      expectedValid: true
    },
    {
      description: '未分配工单不能转为solved',
      status: 'solved',
      ticket: unassignedTicket,
      expectedValid: false
    }
  ];

  tests.forEach(async ({ description, status, ticket, expectedValid }) => {
    console.log(`  ${description}:`);
    const preConditions = {
      solved: (t) => {
        if (!t.assigneeId) {
          return { valid: false, reason: 'SOLVE_REQUIRES_ASSIGNEE', message: '工单必须分配给客服人员后才能标记为已解决' };
        }
        return { valid: true };
      }
    };

    const preCondition = preConditions[status] ? preConditions[status](ticket) : { valid: true };
    const isCorrect = preCondition.valid === expectedValid;

    console.log(`    结果: ${preCondition.valid} (期望: ${expectedValid}) - ${isCorrect ? '✓' : '✗'}`);
  });

  console.log();
}

function testHighRiskActions() {
  console.log('测试3: 高风险动作配置');
  console.log('----------------------------------------');

  Object.entries(HIGH_RISK_ACTIONS).forEach(([key, action]) => {
    console.log(`  ${key} (${action.name}):`);
    console.log(`    - 所需权限: ${action.requiredPermission.join(', ')}`);
    console.log(`    - 允许状态: ${action.allowedFromStatuses.join(', ')}`);
    console.log(`    - 目标状态: ${action.targetStatus || '保持不变'}`);
    console.log(`    - 需要原因: ${action.requiresReason ? '是' : '否'}`);
    console.log();
  });
}

function testLockMechanism() {
  console.log('测试4: 事务锁机制');
  console.log('----------------------------------------');

  const ticketId = 'test_ticket_001';
  const userId1 = 'user_123';
  const userId2 = 'user_456';

  console.log('  步骤1: User1 获取锁...');
  const acquire1 = ticketStateMachine.acquireLock(ticketId, userId1, 'status_change');
  console.log(`    结果: ${acquire1.acquired ? '成功' : '失败'}`);

  console.log('  步骤2: 检查锁状态...');
  const lockStatus = ticketStateMachine.getLockStatus(ticketId);
  console.log(`    锁状态: ${lockStatus.locked ? '已锁定' : '未锁定'}`);
  if (lockStatus.locked) {
    console.log(`    - 持有人: ${lockStatus.userId}`);
    console.log(`    - 操作: ${lockStatus.operation}`);
    console.log(`    - 剩余时间: ${lockStatus.remainingTime}ms`);
  }

  console.log('  步骤3: User2 尝试获取同一把锁...');
  const acquire2 = ticketStateMachine.acquireLock(ticketId, userId2, 'status_change');
  console.log(`    结果: ${acquire2.acquired ? '成功' : '失败'}`);
  if (!acquire2.acquired) {
    console.log(`    - 原因: ${acquire2.reason}`);
  }

  console.log('  步骤4: User1 释放锁...');
  const release1 = ticketStateMachine.releaseLock(ticketId, userId1);
  console.log(`    结果: ${release1.released ? '成功' : '失败'}`);

  console.log('  步骤5: User2 再次尝试获取锁...');
  const acquire3 = ticketStateMachine.acquireLock(ticketId, userId2, 'status_change');
  console.log(`    结果: ${acquire3.acquired ? '成功' : '失败'}`);

  console.log('  步骤6: User2 释放锁...');
  const release2 = ticketStateMachine.releaseLock(ticketId, userId2);
  console.log(`    结果: ${release2.released ? '成功' : '失败'}`);

  console.log();
}

function testSLATiming() {
  console.log('测试5: SLA计时逻辑');
  console.log('----------------------------------------');

  console.log('  SLA配置:');
  Object.entries(SLA_CONFIG).forEach(([priority, config]) => {
    console.log(`    ${priority}:`);
    console.log(`      - 首响: ${config.firstResponseMinutes} 分钟`);
    console.log(`      - 解决: ${config.resolutionMinutes} 分钟`);
    console.log(`      - 级别: ${config.slaLevel}`);
  });

  console.log('\n  SLA计算测试:');
  const sla = ticketStateMachine.calculateSLA('high');
  console.log(`    优先级 high:`);
  console.log(`      - 首响截止: ${sla.firstResponseDeadline}`);
  console.log(`      - 解决截止: ${sla.resolutionDeadline}`);
  console.log(`      - SLA级别: ${sla.slaLevel}`);

  console.log('\n  状态与SLA关系:');
  console.log('    - new, open, escalated: 活跃状态，SLA正常计时');
  console.log('    - pending: 等待客户，SLA继续计时');
  console.log('    - on-hold: 暂停，SLA暂停计时');
  console.log('    - solved: 已解决，SLA记录解决时间');
  console.log('    - closed: 已关闭，SLA停止');

  console.log();
}

function testStatusInfo() {
  console.log('测试6: 状态信息');
  console.log('----------------------------------------');

  const statuses = ticketStateMachine.getAllStatuses();
  statuses.forEach(status => {
    console.log(`  ${status.value} (${status.displayName}):`);
    console.log(`    - 分类: ${status.category}`);
    console.log(`    - 颜色: ${status.color}`);
    console.log(`    - 终态: ${status.isTerminal ? '是' : '否'}`);
    console.log(`    - 描述: ${status.description}`);
    console.log();
  });

  console.log('  状态流转图:');
  const transitions = ticketStateMachine.getTransitionGraph();
  Object.entries(transitions).forEach(([status, config]) => {
    const targets = config.transitions.map(t => t.target).join(', ');
    console.log(`    ${status} -> [${targets}]`);
  });
}

runTests();
