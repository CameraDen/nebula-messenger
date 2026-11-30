import { expect, it } from 'vitest';
import { mergeMessages } from '../src/message-state';
import type { Message } from '../src/types';

const original:Message={id:1,conversationId:'chat',senderId:'alice',body:'first',createdAt:'2026-11-30T10:00:00Z',clientMessageId:'uuid',attachment:null,editedAt:null,deletedAt:null};
it('does not resurrect deleted text from delayed history',()=>{
  const deleted={...original,body:'',deletedAt:'2026-11-30T10:01:00Z'};
  expect(mergeMessages([deleted,original])).toEqual([deleted]);
  expect(mergeMessages([original,deleted])).toEqual([deleted]);
});
it('keeps the newest edit and orders recovered messages without duplicates',()=>{
  const edited={...original,body:'new',editedAt:'2026-11-30T10:01:00Z'};
  const next={...original,id:2};
  expect(mergeMessages([next,edited,original,next])).toEqual([edited,next]);
});
