import React, { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ArrowLeft, Send } from 'lucide-react';
import { Avatar, Button, Card, EmptyState, Input, Skeleton } from '../components/ui/primitives.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import {
  markConversationRead,
  sendChatMessage,
  subscribeConversationMessages,
  subscribeConversations,
  subscribeReadReceipt,
} from '../services/firestoreService.ts';
import { formatTimestamp } from '../lib/utils.ts';
import type { ChatMessageItem, ConversationSummary } from '@shared/types.ts';

export function MessagesPage({
  initialConversationId,
  onNavigate,
}: {
  initialConversationId?: string | null;
  onNavigate: (path: string) => void;
}) {
  const { user, profile, authReady } = useAuth();
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(initialConversationId || null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [draft, setDraft] = useState('');
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [sending, setSending] = useState(false);
  // Mobile is master-detail: show either the list or the thread, never both stacked.
  const [mobileView, setMobileView] = useState<'list' | 'chat'>(initialConversationId ? 'chat' : 'list');
  const [otherRead, setOtherRead] = useState<{ conversationId: string; at: string | null } | null>(null);

  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!authReady || !user) return;
    setLoadingList(true);
    const unsub = subscribeConversations(user.id, (list) => {
      setConversations(list);
      setActiveId((curr) => {
        if (curr && list.some((c) => c.id === curr)) return curr;
        return list[0]?.id || null;
      });
      setLoadingList(false);
    });
    return unsub;
  }, [authReady, user]);

  useEffect(() => {
    if (initialConversationId) {
      setActiveId(initialConversationId);
      setMobileView('chat');
    }
  }, [initialConversationId]);

  useEffect(() => {
    if (!authReady || !user || !activeId) {
      setMessages([]);
      setLoadingMsgs(false);
      return;
    }
    setLoadingMsgs(true);
    const unsub = subscribeConversationMessages(activeId, (items) => {
      setMessages(items);
      setLoadingMsgs(false);
    });
    return unsub;
  }, [authReady, user, activeId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const activeConv = conversations.find((c) => c.id === activeId) || null;
  const otherUserId = activeConv?.otherUser.userId || '';

  useEffect(() => {
    if (!authReady || !user || !activeId || !otherUserId) return;
    return subscribeReadReceipt(activeId, otherUserId, (at) =>
      setOtherRead({ conversationId: activeId, at })
    );
  }, [authReady, user, activeId, otherUserId]);

  // Mark the chat as seen when a new incoming message is on screen in a visible tab.
  const latestIncomingId = [...messages]
    .reverse()
    .find((m) => m.conversationId === activeId && m.senderId !== user?.id)?.id;

  useEffect(() => {
    if (!user || !activeId || !latestIncomingId) return;
    const markIfVisible = () => {
      if (document.visibilityState !== 'visible') return false;
      void markConversationRead(activeId, user.id);
      return true;
    };
    if (markIfVisible()) return;
    const onVisible = () => {
      if (markIfVisible()) document.removeEventListener('visibilitychange', onVisible);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [user, activeId, latestIncomingId]);

  const otherReadAt = otherRead?.conversationId === activeId ? otherRead.at : null;
  const ownMessages = messages.filter((m) => m.senderId === user?.id);
  const lastOwnId = ownMessages[ownMessages.length - 1]?.id;
  const lastSeenId = ownMessages
    .filter((m) => !m.pending && otherReadAt && m.createdAt <= otherReadAt)
    .pop()?.id;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeId || !user || !draft.trim()) return;
    setSending(true);
    try {
      await sendChatMessage(
        activeId,
        user.id,
        profile?.displayName || 'Member',
        activeConv?.otherUser.userId || '',
        draft.trim()
      );
      setDraft('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to send message');
    } finally {
      setSending(false);
    }
  };

  if (loadingList) {
    return <Skeleton className="h-[520px] w-full" />;
  }

  if (conversations.length === 0) {
    return (
      <EmptyState
        title="No private conversations yet"
        description="Once you and a compatible roommate accept a connection request, a private real-time conversation will open here."
        action={
          <div className="flex items-center gap-3">
            <Button onClick={() => onNavigate('/discover')}>Discover Roommates</Button>
            <Button variant="outline" onClick={() => onNavigate('/connections')}>
              View Requests
            </Button>
          </div>
        }
      />
    );
  }

  return (
    <Card className="grid h-[calc(100dvh-13rem)] min-h-[440px] lg:h-[calc(100vh-160px)] lg:min-h-[520px] grid-cols-1 grid-rows-[minmax(0,1fr)] overflow-hidden md:grid-cols-12">
      {/* Conversations List */}
      <div className={`min-h-0 flex-col border-rose-200/70 dark:border-border-dark md:col-span-4 md:flex md:border-r ${mobileView === 'chat' ? 'hidden' : 'flex'}`}>
        <div className="border-b border-rose-100 px-4 py-3.5 dark:border-border-dark">
          <h2 className="font-display text-sm font-semibold text-stone-950 dark:text-rose-50">
            Conversations ({conversations.length})
          </h2>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-rose-100/80 dark:divide-border-dark">
          {conversations.map((conv) => {
            const selected = conv.id === activeId;
            return (
              <button
                key={conv.id}
                type="button"
                onClick={() => {
                  setActiveId(conv.id);
                  setMobileView('chat');
                }}
                className={`flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors cursor-pointer ${
                  selected
                    ? 'bg-rose-500/10 dark:bg-rose-500/15'
                    : 'hover:bg-rose-50/60 dark:hover:bg-hover-dark'
                }`}
              >
                <Avatar
                  src={conv.otherUser.avatarUrl}
                  name={conv.otherUser.displayName}
                  size="sm"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="truncate text-sm font-semibold text-stone-900 dark:text-rose-50">
                      {conv.otherUser.displayName}
                    </p>
                    {conv.unreadCount > 0 && (
                      <span className="font-mono text-xs font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                        New
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-stone-500 dark:text-rose-200/60">
                    {conv.lastMessage ? conv.lastMessage.content : 'Connection accepted — say hello!'}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Chat Thread */}
      <div className={`min-h-0 flex-col md:col-span-8 md:flex ${mobileView === 'list' ? 'hidden' : 'flex'}`}>
        {activeConv ? (
          <>
            <div className="flex items-center justify-between gap-2 border-b border-rose-100 px-3 py-3 dark:border-border-dark sm:px-5">
              <div className="flex items-center gap-2 min-w-0 sm:gap-3">
                <button
                  type="button"
                  onClick={() => setMobileView('list')}
                  aria-label="Back to conversations"
                  className="shrink-0 rounded-full p-1.5 text-stone-600 hover:bg-rose-50 dark:text-rose-200 dark:hover:bg-hover-dark md:hidden cursor-pointer"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <Avatar
                  src={activeConv.otherUser.avatarUrl}
                  name={activeConv.otherUser.displayName}
                  size="sm"
                />
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onNavigate(`/matches/${activeConv.otherUser.userId}`)}
                    className="truncate text-left font-display text-sm font-semibold text-stone-950 hover:text-rose-600 dark:text-rose-50 dark:hover:text-rose-300 cursor-pointer"
                  >
                    {activeConv.otherUser.displayName}
                  </button>
                  <p className="truncate text-xs text-stone-500 dark:text-rose-200/60">
                    {activeConv.otherUser.preferredLocation}
                  </p>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="shrink-0"
                onClick={() => onNavigate(`/matches/${activeConv.otherUser.userId}`)}
              >
                Compatibility
              </Button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 p-3 sm:p-5">
              {loadingMsgs ? (
                <Skeleton className="h-32 w-full" />
              ) : messages.length === 0 ? (
                <p className="py-12 text-center text-sm text-stone-500 dark:text-rose-200/60">
                  Start the conversation! Ask about move-in dates, favorite neighborhoods, or
                  schedule a quick intro call.
                </p>
              ) : (
                messages.map((msg, index) => {
                  const mine = msg.senderId === user?.id;
                  // One avatar per run of messages from the same person, on the last one.
                  const endsRun = messages[index + 1]?.senderId !== msg.senderId;
                  const status =
                    msg.id === lastSeenId
                      ? 'Seen'
                      : msg.id === lastOwnId
                        ? msg.pending
                          ? 'Sending…'
                          : 'Sent'
                        : null;
                  return (
                    <div
                      key={msg.id}
                      className={`flex items-start gap-2 ${mine ? 'flex-row-reverse' : ''}`}
                    >
                      {endsRun ? (
                        <Avatar
                          src={mine ? profile?.avatarUrl : activeConv.otherUser.avatarUrl}
                          name={
                            mine
                              ? profile?.displayName || 'You'
                              : activeConv.otherUser.displayName
                          }
                          size="sm"
                          className="h-7 w-7 text-[10px]"
                        />
                      ) : (
                        <div className="w-7 shrink-0" />
                      )}
                      <div
                        className={`flex min-w-0 max-w-[78%] flex-col ${mine ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-full rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                            mine
                              ? 'bg-rose-600 text-white dark:bg-rose-500 dark:text-white'
                              : 'bg-rose-50 text-stone-900 dark:bg-hover-dark dark:text-rose-50'
                          }`}
                        >
                          <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                        </div>
                        <span className="mt-1 font-mono text-[11px] tabular-nums text-stone-400 dark:text-rose-200/50">
                          {formatTimestamp(msg.createdAt)}
                          {status && ` · ${status}`}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={endRef} />
            </div>

            <form
              onSubmit={handleSend}
              className="flex items-center gap-2 border-t border-rose-100 p-4 dark:border-border-dark"
            >
              <Input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Write a message..."
                maxLength={2000}
              />
              <Button type="submit" disabled={sending || !draft.trim()}>
                <Send className="h-4 w-4" />
                Send
              </Button>
            </form>
          </>
        ) : (
          <div className="flex flex-1 items-center justify-center p-8 text-sm text-stone-500 dark:text-rose-200/60">
            Select a conversation to view messages.
          </div>
        )}
      </div>
    </Card>
  );
}
