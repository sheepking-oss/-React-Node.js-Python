const mongoose = require('mongoose');
require('dotenv').config();

const Conversation = require('./models/Conversation');
const Ticket = require('./models/Ticket');
const Message = require('./models/Message');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/customer_service';

function generateContextId(prefix = 'CTX') {
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `${prefix}-${timestamp}-${random}`;
}

async function migrateConversations() {
  console.log('\n=== Migrating Conversations ===');

  const conversations = await Conversation.find({
    $or: [
      { contextId: { $exists: false } },
      { contextId: null },
      { contextId: '' }
    ]
  });

  console.log(`Found ${conversations.length} conversations without contextId`);

  let updated = 0;
  for (const conv of conversations) {
    conv.contextId = generateContextId('CTX');
    conv.contextState = conv.contextState || { isActive: conv.status !== 'closed' };

    if (conv.ticketId && !conv.ticketBinding?.isBound) {
      conv.ticketBinding = {
        isBound: true,
        boundAt: conv.updatedAt || conv.createdAt
      };
    }

    await conv.save();
    updated++;

    if (updated % 100 === 0) {
      console.log(`Processed ${updated}/${conversations.length} conversations...`);
    }
  }

  console.log(`Updated ${updated} conversations with contextId`);
  return updated;
}

async function migrateTickets() {
  console.log('\n=== Migrating Tickets ===');

  const tickets = await Ticket.find({
    $or: [
      { contextId: { $exists: false } },
      { contextId: null },
      { contextId: '' }
    ]
  });

  console.log(`Found ${tickets.length} tickets without contextId`);

  let updated = 0;
  let linkedWithConversation = 0;

  for (const ticket of tickets) {
    let contextId = null;

    if (ticket.conversationId) {
      const conversation = await Conversation.findById(ticket.conversationId);
      if (conversation && conversation.contextId) {
        contextId = conversation.contextId;
        linkedWithConversation++;

        if (!ticket.conversationBinding?.isBound) {
          ticket.conversationBinding = {
            isBound: true,
            boundAt: ticket.updatedAt || ticket.createdAt
          };
        }
      }
    }

    ticket.contextId = contextId || generateContextId('TKT');

    if (!ticket.messageWritePolicy) {
      ticket.messageWritePolicy = {
        allowWriteAfterClose: false,
        maxMessagesAfterClose: 0,
        reopenOnCustomerReply: true,
        autoCloseAfterResolve: true,
        autoCloseDelayHours: 72
      };
    }

    await ticket.save();
    updated++;

    if (updated % 100 === 0) {
      console.log(`Processed ${updated}/${tickets.length} tickets...`);
    }
  }

  console.log(`Updated ${updated} tickets with contextId`);
  console.log(`Linked ${linkedWithConversation} tickets with existing conversation context`);
  return { updated, linkedWithConversation };
}

async function migrateMessages() {
  console.log('\n=== Migrating Messages ===');

  const conversationsWithTicket = await Conversation.find({
    ticketId: { $exists: true, $ne: null }
  });

  const convToTicketMap = new Map();
  const convToContextMap = new Map();

  for (const conv of conversationsWithTicket) {
    convToTicketMap.set(conv._id.toString(), conv.ticketId);
    if (conv.contextId) {
      convToContextMap.set(conv._id.toString(), conv.contextId);
    }
  }

  const ticketsWithConv = await Ticket.find({
    conversationId: { $exists: true, $ne: null }
  });

  for (const ticket of ticketsWithConv) {
    const convId = ticket.conversationId.toString();
    if (!convToContextMap.has(convId) && ticket.contextId) {
      convToContextMap.set(convId, ticket.contextId);
    }
    if (!convToTicketMap.has(convId)) {
      convToTicketMap.set(convId, ticket._id);
    }
  }

  const messagesWithoutTicketId = await Message.find({
    $or: [
      { ticketId: { $exists: false } },
      { ticketId: null }
    ],
    conversationId: { $in: Array.from(convToTicketMap.keys()).map(id => new mongoose.Types.ObjectId(id)) }
  });

  console.log(`Found ${messagesWithoutTicketId.length} messages to update with ticketId/contextId`);

  let updated = 0;
  const batchSize = 100;

  for (let i = 0; i < messagesWithoutTicketId.length; i += batchSize) {
    const batch = messagesWithoutTicketId.slice(i, i + batchSize);
    const bulkOps = [];

    for (const msg of batch) {
      const convId = msg.conversationId.toString();
      const ticketId = convToTicketMap.get(convId);
      const contextId = convToContextMap.get(convId);

      const updateOps = {};
      if (ticketId) {
        updateOps.ticketId = ticketId;
      }
      if (contextId) {
        updateOps.contextId = contextId;
      }

      if (Object.keys(updateOps).length > 0) {
        bulkOps.push({
          updateOne: {
            filter: { _id: msg._id },
            update: { $set: updateOps }
          }
        });
      }
    }

    if (bulkOps.length > 0) {
      await Message.bulkWrite(bulkOps);
      updated += bulkOps.length;
    }

    console.log(`Processed batch ${Math.floor(i / batchSize) + 1}, updated ${updated}/${messagesWithoutTicketId.length} messages...`);
  }

  console.log(`Updated ${updated} messages with ticketId/contextId`);
  return updated;
}

async function validateMigration() {
  console.log('\n=== Validating Migration ===');

  const convWithoutContext = await Conversation.countDocuments({
    $or: [
      { contextId: { $exists: false } },
      { contextId: null },
      { contextId: '' }
    ]
  });

  const ticketWithoutContext = await Ticket.countDocuments({
    $or: [
      { contextId: { $exists: false } },
      { contextId: null },
      { contextId: '' }
    ]
  });

  const messagesWithTicket = await Message.countDocuments({
    ticketId: { $exists: true, $ne: null }
  });

  const totalMessages = await Message.countDocuments({});

  console.log('Validation Results:');
  console.log(`  Conversations without contextId: ${convWithoutContext}`);
  console.log(`  Tickets without contextId: ${ticketWithoutContext}`);
  console.log(`  Messages with ticketId: ${messagesWithTicket} / ${totalMessages}`);

  if (convWithoutContext === 0 && ticketWithoutContext === 0) {
    console.log('\n✓ Migration validation passed!');
    return true;
  } else {
    console.log('\n⚠ Some records may still need attention');
    return false;
  }
}

async function runMigration() {
  console.log('========================================');
  console.log('  Customer Service Platform Migration');
  console.log('  Context ID & Ticket Binding');
  console.log('========================================');
  console.log(`\nConnecting to MongoDB: ${MONGODB_URI}`);

  try {
    await mongoose.connect(MONGODB_URI);
    console.log('✓ Connected to MongoDB');

    const convCount = await Conversation.countDocuments({});
    const ticketCount = await Ticket.countDocuments({});
    const msgCount = await Message.countDocuments({});

    console.log('\nCurrent Data:');
    console.log(`  Conversations: ${convCount}`);
    console.log(`  Tickets: ${ticketCount}`);
    console.log(`  Messages: ${msgCount}`);

    const convUpdated = await migrateConversations();
    const ticketResult = await migrateTickets();
    const msgUpdated = await migrateMessages();

    const valid = await validateMigration();

    console.log('\n========================================');
    console.log('  Migration Summary');
    console.log('========================================');
    console.log(`  Conversations updated: ${convUpdated}`);
    console.log(`  Tickets updated: ${ticketResult.updated}`);
    console.log(`  Tickets linked with conversation: ${ticketResult.linkedWithConversation}`);
    console.log(`  Messages updated: ${msgUpdated}`);
    console.log(`  Validation: ${valid ? 'PASSED' : 'WITH WARNINGS'}`);

    await mongoose.disconnect();
    console.log('\n✓ Migration completed successfully');

  } catch (error) {
    console.error('\n✗ Migration failed:', error.message);
    console.error(error.stack);

    try {
      await mongoose.disconnect();
    } catch (e) {
      console.error('Error disconnecting:', e.message);
    }

    process.exit(1);
  }
}

runMigration();