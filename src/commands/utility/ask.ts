import type { ChatInputCommandInteraction, Attachment, EmbedBuilder as EmbedBuilderType } from 'discord.js';
const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const {
  askGroqAI,
  fetchUrlContext,
  formatDiscordOutput,
  processAttachments,
} = require('../../services/aiService');

function buildRejectEmbed(reason: string): EmbedBuilderType {
  return new EmbedBuilder()
    .setColor('#FF3366')
    .setTitle('<:red_tick:1552640233164771338> Access Denied')
    .setDescription(reason);
}

module.exports = {
  cooldown: 5,
  data: new SlashCommandBuilder()
    .setName('ask')
    .setDescription('Ask AI a question, analyze links, images, documents, spreadsheets, slides, or MP3 audio')
    .addStringOption((opt) =>
      opt
        .setName('prompt')
        .setDescription('Your question or links in any language')
        .setRequired(true)
    )
    .addBooleanOption((opt) =>
      opt
        .setName('web_search')
        .setDescription('Enable real-time Web Search for specs, news, and current info (default: False)')
        .setRequired(false)
    )
    .addAttachmentOption((opt) =>
      opt
        .setName('attachment1')
        .setDescription('Optional image, document, spreadsheet, presentation, or MP3 (max 8 MB)')
        .setRequired(false)
    )
    .addAttachmentOption((opt) =>
      opt
        .setName('attachment2')
        .setDescription('Optional second file or image (max 8 MB)')
        .setRequired(false)
    )
    .addAttachmentOption((opt) =>
      opt
        .setName('attachment3')
        .setDescription('Optional third file or image (max 8 MB)')
        .setRequired(false)
    ),

  async execute(interaction: ChatInputCommandInteraction) {
    const prompt = interaction.options.getString('prompt', true);
    const webSearch = interaction.options.getBoolean('web_search') ?? false;
    const attachments = [
      interaction.options.getAttachment('attachment1'),
      interaction.options.getAttachment('attachment2'),
      interaction.options.getAttachment('attachment3'),
    ].filter((att): att is Attachment => att !== null);

    await interaction.deferReply();

    try {
      const urlMatches = prompt.match(/https?:\/\/[^\s<>()]+/gi) || [];
      const extraContexts: string[] = [];

      for (const link of urlMatches.slice(0, 3)) {
        extraContexts.push(await fetchUrlContext(link));
      }

      if (attachments.length > 0) {
        const attachmentContext = await processAttachments(
          attachments.map((att) => ({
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

      const finalPrompt =
        extraContexts.length > 0 ? `${prompt}\n\n${extraContexts.join('\n\n')}` : prompt;

      const answer = await askGroqAI(interaction.user.id, finalPrompt, false, webSearch);
      const modeBadge = webSearch ? '🌐 *Web Search enabled* • ' : '';
      const footer = `\n\n${modeBadge}*Tip: Mention or reply to me to chat with 15-minute memory (use \`/reset\` to clear).*`;
      const content = formatDiscordOutput(answer, footer, 2000);

      await interaction.editReply({ content });
    } catch (error: any) {
      console.error('Error on /ask:', error);
      await interaction.editReply({
        embeds: [
          buildRejectEmbed(
            error?.message || 'Failed to process the AI request, link, or attachment. Please try again.'
          ),
        ],
      });
    }
  },
};