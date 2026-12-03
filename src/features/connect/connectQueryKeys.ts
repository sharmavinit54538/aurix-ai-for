export const connectQueryKeys = {
  all: ["connect"] as const,
  conversations: () => [...connectQueryKeys.all, "conversations"] as const,
  channels: () => [...connectQueryKeys.all, "channels"] as const,
  channelDetail: (channelId: string) =>
    [...connectQueryKeys.all, "channel", channelId, "detail"] as const,
  dmMessages: (conversationId: string) =>
    [...connectQueryKeys.all, "dm", conversationId, "messages"] as const,
  channelMessages: (channelId: string) =>
    [...connectQueryKeys.all, "channel", channelId, "messages"] as const,
  threadMessages: (parentMessageId: string) =>
    [...connectQueryKeys.all, "thread", parentMessageId] as const,
};
