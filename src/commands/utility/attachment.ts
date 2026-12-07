import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  EmbedBuilder,
  PermissionFlagsBits,
  MessageFlags,
} from 'discord.js';
import { setChatAttachmentEnabled } from '../../services/aiService';

module.exports = {
  cooldown: 5,
  data: new SlashCommandBuilder()
    .setName('attachment')
    .setDescription('Configure attachment analysis settings for AI mention and reply chats')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommandGroup((group) =>
      group
        .setName('chat')
        .setDescription('Enable or disable file and image attachments in mention/reply AI chat')
        .addSubcommand((sub) =>
          sub
            .setName('enable')
            .setDescription('Enable file and image attachment processing for mention/reply AI chats')
        )
        .addSubcommand((sub) =>
          sub
            .setName('disable')
            .setDescription('Disable file and image attachment processing for mention/reply AI chats')
        )
    ),

  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guildId) {
      await interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor('#ED4245')
            .setTitle('❌ Access Denied')
            .setDescription('This command can only be used inside a server.'),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const sub = interaction.options.getSubcommand();
    const enable = sub === 'enable';
    setChatAttachmentEnabled(interaction.guildId, enable);

    const embed = new EmbedBuilder()
      .setColor(enable ? '#57F287' : '#ED4245')
      .setTitle(enable ? '<:green_tick:1552640231239323668> Chat Attachments Enabled' : '🔒 Chat Attachments Disabled')
      .setDescription(
        enable
          ? 'Users can now send images and supported files (max 8 MB) when mentioning or replying to the bot.'
          : 'Attachments in mention/reply AI chats are now disabled. Users can still use `/ask` to analyze files and images.'
      );

    await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  },
};