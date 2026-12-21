import { Events, Message, EmbedBuilder } from 'discord.js';
import {
  askGroqAI,
  fetchUrlContext,
  formatDiscordOutput,
  isChatAttachmentEnabled,
  processAttachments,
} from '../services/aiService';

function buildRejectEmbed(reason: string): EmbedBuilder {
  return new EmbedBuilder()
    .setColor('#FF3366')
    .setTitle('<:red_tick:1552640233164771338> Access Denied')
    .setDescription(reason);
}

module.exports = {
  name: Events.MessageCreate,
  async execute(message: Message) {
    if (message.author.bot || !message.client.user) return;

    const botId = message.client.user.id;
    const isMentioned = message.mentions.has(botId, {
   ignoreEveryone: true,
   ignoreRoles: true,
 });

    let repliedMsg: Message | null = null;
    let isReplyToBot = false;

    if (message.reference?.messageId) {
      try {
        repliedMsg = await message.fetchReference();
        isReplyToBot = repliedMsg.author.id === botId;
      } catch {
        isReplyToBot = false;
      }
    }

    if (!isMentioned && !isReplyToBot) return;

    const rawPrompt = message.content
      .replace(new RegExp(`<@!?${botId}>`, 'g'), '')
      .trim();

    const chatAttachmentsAllowed = isChatAttachmentEnabled(message.guildId, message.channelId);

    const directAttachments = chatAttachmentsAllowed
      ? Array.from(message.attachments.values())
      : [];
    const repliedAttachments =
      chatAttachmentsAllowed &&
      directAttachments.length === 0 &&
      repliedMsg &&
      repliedMsg.author.id !== botId
        ? Array.from(repliedMsg.attachments.values())
        : [];

    const activeAttachments =
      directAttachments.length > 0 ? directAttachments : repliedAttachments;

    if (activeAttachments.length > 3) {
      await message.reply({
        embeds: [
          buildRejectEmbed('You can upload a maximum of **3 attachments** per message.'),
        ],
      });
      return;
    }

    if (!rawPrompt && activeAttachments.length === 0) {
      if (message.attachments.size > 0 && !chatAttachmentsAllowed) return;

      await message.reply('Hello! Type your question or paste a link to chat with me.');
      return;
    }

    try {
      if ('sendTyping' in message.channel) {
        await message.channel.sendTyping();
      }

      const urlMatches = rawPrompt.match(/https?:\/\/[^\s<>()]+/gi) || [];
      const extraContexts: string[] = [];

      // Sertakan ringkasan teks pesan yang di-reply agar konteks tidak terputus
      if (repliedMsg && repliedMsg.content?.trim()) {
        const replyAuthor = isReplyToBot ? 'Bot (previous reply)' : repliedMsg.author.username;
        const snippet = repliedMsg.content.trim().slice(0, 800);
        extraContexts.push(`[Replied Message from ${replyAuthor}]:\n${snippet}`);
      }

      for (const link of urlMatches.slice(0, 3)) {
        extraContexts.push(await fetchUrlContext(link));
      }

      if (activeAttachments.length > 0) {
        const attachmentContext = await processAttachments(
          activeAttachments.map((att) => ({
            url: att.url,
            name: att.name,
            size: att.size,
            contentType: att.contentType,
          }))
        );
        if (attachmentContext) {
          extraContexts.push(attachmentContext);
        }
      }

      const forceWebSearch = /([search]|!search\b)/i.test(rawPrompt);
      const basePrompt = rawPrompt || 'Analyze the attached file(s) or image(s).';
      const finalPrompt =
        extraContexts.length > 0
          ? `${basePrompt}\n\n${extraContexts.join('\n\n')}`
          : basePrompt;

      const replyText = await askGroqAI(
        message.author.id,
        finalPrompt,
        true,
        forceWebSearch ? true : 'auto'
      );
      const output = formatDiscordOutput(replyText, '', 2000);

      await message.reply(output);
    } catch (error: any) {
      console.error('Error on AI messageCreate:', error);
      await message.reply({
        embeds: [
          buildRejectEmbed(
            error?.message || 'An error occurred while processing your message, link, or attachment.'
          ),
        ],
      });
    }
  },
};