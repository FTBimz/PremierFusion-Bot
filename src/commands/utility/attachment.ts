import type { ChatInputCommandInteraction } from 'discord.js';
const {
  SlashCommandBuilder,
  EmbedBuilder,
  PermissionFlagsBits,
  MessageFlags,
  ChannelType,
} = require('discord.js');
const { setChatAttachmentEnabled } = require('../../services/aiService');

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
            .setDescription('Enable file and image attachment processing in a channel (max 2 per server)')
            .addChannelOption((option) =>
              option
                .setName('channel')
                .setDescription('Target channel (defaults to current channel)')
                .addChannelTypes(
                  ChannelType.GuildText,
                  ChannelType.GuildAnnouncement,
                  ChannelType.PublicThread,
                  ChannelType.PrivateThread
                )
                .setRequired(false)
            )
        )
        .addSubcommand((sub) =>
          sub
            .setName('disable')
            .setDescription('Disable file and image attachment processing in a channel')
            .addChannelOption((option) =>
              option
                .setName('channel')
                .setDescription('Target channel (defaults to current channel)')
                .addChannelTypes(
                  ChannelType.GuildText,
                  ChannelType.GuildAnnouncement,
                  ChannelType.PublicThread,
                  ChannelType.PrivateThread
                )
                .setRequired(false)
            )
        )
    ),

  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guildId) {
      await interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor('#ED4245')
            .setTitle('<:red_tick:1552640233164771338> Access Denied')
            .setDescription('This command can only be used inside a server.'),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const sub = interaction.options.getSubcommand();
    const enable = sub === 'enable';
    const targetChannel = interaction.options.getChannel('channel') ?? interaction.channel;

    if (!targetChannel) {
      await interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor('#ED4245')
            .setTitle('<:red_tick:1552640233164771338> Invalid Channel')
            .setDescription('Could not resolve the target channel.'),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const result = setChatAttachmentEnabled(interaction.guildId, targetChannel.id, enable);
    const channelListText =
      result.activeChannels.length > 0
        ? result.activeChannels.map((id) => `<#${id}>`).join(', ')
        : 'None';

    if (!result.success) {
      await interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor('#FEE75C')
            .setTitle('⚠️ Server Channel Limit Reached')
            .setDescription(
              `This server has reached the maximum limit of **${result.maxLimit} active channels** for AI chat attachments.\n\n**Active Channels (${result.activeChannels.length}/${result.maxLimit}):** ${channelListText}\n\nDisable one of those channels first using \`/attachment chat disable\`, or use \`/ask\` instead.`
            ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const embed = new EmbedBuilder()
      .setColor(enable ? '#57F287' : '#ED4245')
      .setTitle(
        enable
          ? '<:green_tick:1552640231239323668> Chat Attachments Enabled'
          : '🔒 Chat Attachments Disabled'
      )
      .setDescription(
        enable
          ? `Users can now send images and supported files (max 8 MB) when mentioning or replying to the bot in <#${targetChannel.id}>.\n\n**Active Channels (${result.activeChannels.length}/${result.maxLimit}):** ${channelListText}`
          : `Attachments in mention/reply AI chats are now disabled in <#${targetChannel.id}>. Users can still use \`/ask\` to analyze files and images.\n\n**Active Channels (${result.activeChannels.length}/${result.maxLimit}):** ${channelListText}`
      );

    await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  },
};