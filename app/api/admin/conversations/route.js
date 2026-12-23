// GET /api/admin/conversations — paginated chat list + optional message inspection.
import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/middleware/adminAuth';
import { ChatRepository, MessageRepository } from '@/lib/repositories/chatRepository';

export const GET = withAdmin(async (request, { collections, url }) => {
  const page = Math.max(parseInt(url.searchParams.get('page') || '1', 10) || 1, 1);
  const perPage = Math.min(Math.max(parseInt(url.searchParams.get('perPage') || '20', 10) || 20, 1), 100);
  const ownerId = (url.searchParams.get('ownerId') || '').slice(0, 20);
  const chatId = url.searchParams.get('chatId');

  const chatsRepo = new ChatRepository(collections.chats);
  const msgsRepo = new MessageRepository(collections.messages);

  if (chatId) {
    // Inspect a single conversation (admin access is logged by middleware).
    const chat = await chatsRepo.getChat(chatId);
    if (!chat) return NextResponse.json({ error: 'Chat not found' }, { status: 404 });
    const msgs = await msgsRepo.listForChat(chat._id, 100);
    return NextResponse.json({
      chat: { id: chat._id, ownerId: chat.ownerId, title: chat.title, createdAt: chat.createdAt, updatedAt: chat.updatedAt },
      messages: msgs.map((m) => ({
        role: m.role, content: m.content.slice(0, 2000), model: m.model, status: m.status, createdAt: m.createdAt,
      })),
    });
  }

  const result = await chatsRepo.listAll({ page, perPage, ownerId });
  return NextResponse.json({
    ...result,
    items: result.items.map((c) => ({
      id: c._id, ownerId: c.ownerId, title: c.title,
      messageCount: c.messageCount, updatedAt: c.updatedAt,
    })),
  });
}, { mutating: false });
