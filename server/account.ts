import { Router } from 'express';
import type { Server } from 'socket.io';
import { z } from 'zod';
import { db, publicUser } from './db';
import { defaultSettings } from '../shared/settings';

const settingsSchema = z.object({
  theme: z.enum(['dark', 'light', 'ocean']),
  compact: z.boolean(),
  enterToSend: z.boolean(),
  showPresence: z.boolean(),
  fontSize: z.enum(['small', 'medium', 'large']),
}).partial().strict().refine(value => Object.keys(value).length > 0);

const settingsSelect = {
  theme: true,
  compact: true,
  enterToSend: true,
  showPresence: true,
  fontSize: true,
} as const;

const profileSchema = z.object({
  displayName: z.string().trim().min(1).max(60),
  bio: z.string().trim().max(160),
}).strict();

export function createAccountRouter(io: Server) {
  const router = Router();

  router.get('/settings', async (_request, response) => {
    const userId = response.locals.session.userId;
    const settings = await db.userSettings.findUnique({
      where: { userId },
      select: settingsSelect,
    });
    response.json(settings ?? defaultSettings);
  });

  router.post('/settings', async (request, response) => {
    const userId = response.locals.session.userId;
    const changes = settingsSchema.parse(request.body);
    const settings = await db.userSettings.upsert({
      where: { userId },
      create: { userId, ...defaultSettings, ...changes },
      update: changes,
      select: settingsSelect,
    });
    io.to(`user:${userId}`).emit('settings:update', settings);
    response.json(settings);
  });

  router.post('/profile', async (request, response) => {
    const userId = response.locals.session.userId;
    const changes = profileSchema.parse(request.body);
    const profile = await db.user.update({
      where: { id: userId },
      data: changes,
      select: publicUser,
    });
    await broadcastProfile(io,profile);
    response.json(profile);
  });

  return router;
}

export async function broadcastProfile(io:Server,profile:{id:string}) {
    const userId=profile.id;
    const peers = await db.conversationMember.findMany({
      where: { conversation: { members: { some: { userId } } } },
      select: { userId: true },
      distinct: ['userId'],
    });
    const rooms = [...new Set([userId, ...peers.map(peer => peer.userId)])]
      .map(id => `user:${id}`);
    io.to(rooms).emit('profile:update', profile);
}
