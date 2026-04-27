const User = require('../models/User');
const Conversation = require('../models/Conversation');
const Ticket = require('../models/Ticket');

class AssignmentService {
  async findBestAgent(ticketOrConversation, context = {}) {
    const targetType = ticketOrConversation instanceof Ticket ? 'ticket' : 'conversation';
    
    let requiredSkills = [];
    let priority = 'medium';

    if (targetType === 'ticket') {
      requiredSkills = ticketOrConversation.tags || [];
      priority = ticketOrConversation.priority || 'medium';
    } else {
      requiredSkills = ticketOrConversation.tags || [];
      priority = ticketOrConversation.priority || 'medium';
    }

    const onlineAgents = await User.find({
      role: 'agent',
      status: 'online'
    }).sort({ currentLoad: 1 });

    if (onlineAgents.length === 0) {
      return null;
    }

    const scoredAgents = onlineAgents.map(agent => {
      let score = 0;
      let skillMatchCount = 0;
      let reasons = [];

      const skillMatch = this.calculateSkillMatch(agent.skills || [], requiredSkills);
      skillMatchCount = skillMatch.matchCount;
      score += skillMatch.score;
      if (skillMatch.score > 0) {
        reasons.push(`Skill match: ${skillMatch.score}`);
      }

      const loadScore = this.calculateLoadScore(agent.currentLoad || 0, priority);
      score += loadScore;
      if (loadScore > 0) {
        reasons.push(`Load score: ${loadScore}`);
      }

      if (agent.skills && agent.skills.length > 0) {
        score += 5;
        reasons.push('Has skills defined');
      }

      return {
        agent,
        score,
        skillMatchCount,
        reasons,
        currentLoad: agent.currentLoad || 0
      };
    });

    scoredAgents.sort((a, b) => {
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      return a.currentLoad - b.currentLoad;
    });

    const topAgent = scoredAgents[0];
    
    if (topAgent) {
      console.log(`Assigned agent ${topAgent.agent.name} with score ${topAgent.score}, reasons: ${topAgent.reasons.join(', ')}`);
    }

    return topAgent ? topAgent.agent : null;
  }

  calculateSkillMatch(agentSkills, requiredSkills) {
    if (!requiredSkills || requiredSkills.length === 0) {
      return { score: 10, matchCount: 0 };
    }

    if (!agentSkills || agentSkills.length === 0) {
      return { score: 0, matchCount: 0 };
    }

    const agentSkillSet = new Set(agentSkills.map(s => s.toLowerCase()));
    let matchCount = 0;

    for (const skill of requiredSkills) {
      if (agentSkillSet.has(skill.toLowerCase())) {
        matchCount++;
      }
    }

    const matchRatio = matchCount / requiredSkills.length;
    const score = matchRatio * 50 + (matchCount > 0 ? 10 : 0);

    return {
      score: Math.round(score * 10) / 10,
      matchCount
    };
  }

  calculateLoadScore(currentLoad, priority) {
    const priorityMultipliers = {
      low: 1,
      medium: 1.5,
      high: 2,
      urgent: 3
    };

    const multiplier = priorityMultipliers[priority] || 1;
    const baseScore = Math.max(0, 30 - currentLoad * 5);
    
    return Math.round(baseScore * multiplier);
  }

  async autoAssignConversation(conversation) {
    const agent = await this.findBestAgent(conversation);
    
    if (agent) {
      conversation.agentId = agent._id;
      conversation.status = 'active';
      
      conversation.sla = {
        ...conversation.sla,
        firstResponseDeadline: new Date(Date.now() + 30 * 60 * 1000),
        resolutionDeadline: new Date(Date.now() + 24 * 60 * 60 * 1000)
      };

      agent.currentLoad = (agent.currentLoad || 0) + 1;
      await agent.save();
      await conversation.save();

      return {
        success: true,
        agent,
        conversation
      };
    }

    return {
      success: false,
      reason: 'No available agents found'
    };
  }

  async autoAssignTicket(ticket) {
    const agent = await this.findBestAgent(ticket);
    
    if (agent) {
      ticket.assigneeId = agent._id;
      ticket.status = 'open';

      ticket.assignmentHistory.push({
        assigneeId: agent._id,
        assignedBy: null,
        assignedAt: new Date(),
        reason: 'Auto-assigned by system'
      });

      ticket.statusHistory.push({
        status: 'open',
        changedBy: null,
        changedAt: new Date(),
        reason: 'Auto-assigned to agent'
      });

      agent.currentLoad = (agent.currentLoad || 0) + 1;
      await agent.save();
      await ticket.save();

      return {
        success: true,
        agent,
        ticket
      };
    }

    return {
      success: false,
      reason: 'No available agents found'
    };
  }

  async reassignTicket(ticket, newAgentId, reason, reassignedById) {
    const oldAgentId = ticket.assigneeId;
    const newAgent = await User.findById(newAgentId);

    if (!newAgent || newAgent.role !== 'agent') {
      throw new Error('Invalid agent');
    }

    if (oldAgentId && oldAgentId.toString() === newAgentId) {
      return {
        success: false,
        reason: 'Ticket is already assigned to this agent'
      };
    }

    ticket.assigneeId = newAgentId;
    ticket.assignmentHistory.push({
      assigneeId: newAgentId,
      assignedBy: reassignedById,
      assignedAt: new Date(),
      reason: reason || 'Manual reassignment'
    });

    if (ticket.status === 'solved') {
      ticket.status = 'open';
      ticket.statusHistory.push({
        status: 'open',
        changedBy: reassignedById,
        changedAt: new Date(),
        reason: 'Reassigned to another agent'
      });
    }

    if (oldAgentId) {
      const oldAgent = await User.findById(oldAgentId);
      if (oldAgent) {
        oldAgent.currentLoad = Math.max(0, (oldAgent.currentLoad || 0) - 1);
        await oldAgent.save();
      }
    }

    newAgent.currentLoad = (newAgent.currentLoad || 0) + 1;
    await newAgent.save();
    await ticket.save();

    return {
      success: true,
      ticket,
      oldAgentId,
      newAgentId
    };
  }

  async getAgentWorkload(agentId) {
    const [tickets, conversations] = await Promise.all([
      Ticket.countDocuments({
        assigneeId: agentId,
        status: { $in: ['new', 'open', 'pending', 'on-hold', 'escalated'] }
      }),
      Conversation.countDocuments({
        agentId: agentId,
        status: { $in: ['pending', 'active'] }
      })
    ]);

    return {
      agentId,
      activeTickets: tickets,
      activeConversations: conversations,
      totalLoad: tickets + conversations
    };
  }

  async getTeamWorkload() {
    const agents = await User.find({ role: 'agent' }).select('name email status skills currentLoad');

    const workloads = [];
    for (const agent of agents) {
      const workload = await this.getAgentWorkload(agent._id);
      workloads.push({
        ...agent.toObject(),
        ...workload,
        calculatedLoad: workload.totalLoad
      });
    }

    const onlineAgents = workloads.filter(a => a.status === 'online');
    const averageLoad = onlineAgents.length > 0
      ? onlineAgents.reduce((sum, a) => sum + a.calculatedLoad, 0) / onlineAgents.length
      : 0;

    return {
      agents: workloads,
      summary: {
        totalAgents: agents.length,
        onlineAgents: onlineAgents.length,
        averageLoad: Math.round(averageLoad * 10) / 10,
        maxLoad: Math.max(...workloads.map(a => a.calculatedLoad), 0)
      }
    };
  }

  async findAgentForSkill(skill) {
    const agents = await User.find({
      role: 'agent',
      status: 'online',
      skills: skill
    }).sort({ currentLoad: 1 });

    return agents;
  }

  async suggestReassignment(ticket) {
    if (!ticket.assigneeId) {
      return null;
    }

    const currentAgent = await User.findById(ticket.assigneeId);
    const alternativeAgents = await this.findBestAgent(ticket);

    if (!alternativeAgents) {
      return null;
    }

    if (alternativeAgents._id.toString() === ticket.assigneeId.toString()) {
      return null;
    }

    return {
      currentAgent: {
        id: currentAgent._id,
        name: currentAgent.name,
        currentLoad: currentAgent.currentLoad
      },
      suggestedAgent: {
        id: alternativeAgents._id,
        name: alternativeAgents.name,
        currentLoad: alternativeAgents.currentLoad || 0
      },
      reason: 'Suggested reassignment based on skill match and workload'
    };
  }
}

module.exports = new AssignmentService();