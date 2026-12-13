import type { ChatInputCommandInteraction } from 'discord.js';
const {
  SlashCommandBuilder,
  EmbedBuilder,
  MessageFlags,
} = require('discord.js');
const { clearUserSession } = require('../../services/aiService');

module.exports = {
  cooldown: 3,
  data: new SlashCommandBuilder()
    .setName('reset')
    .setDescription('Reset and clear your active AI conversation memory'),

  async execute(interaction: ChatInputCommandInteraction) {
    const hadSession = clearUserSession(interaction.user.id);

    const embed = new EmbedBuilder()
      .setColor(hadSession ? '#57F287' : '#FEE75C')
      .setDescription(
        hadSession
          ? '<:green_tick:1552640231239323668> Your AI conversation memory has been cleared.'
          : 'You do not have any active AI conversation memory right now.'
      );

    await interaction.reply({
      embeds: [embed],
      flags: MessageFlags.Ephemeral,
    });
  },
};