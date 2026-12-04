const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');

module.exports = {
    cooldown: 10,
    data: new SlashCommandBuilder()
        .setName('kick')
        .setDescription('Kick a member from the server')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .addUserOption(opt => opt.setName('target').setDescription('Member to kick').setRequired(true))
        .addStringOption(opt => opt.setName('reason').setDescription('Reason for kick')),

    async execute(interaction) {
        const target = interaction.options.getMember('target');
        const reason = interaction.options.getString('reason') || 'No reason provided';

        if (!target) {
            const errorEmbed = new EmbedBuilder()
                .setColor('#FF3366')
                .setTitle('<:red_tick:1552640233164771338> Error')
                .setDescription('Member not found in this server.');

            return interaction.reply({ embeds: [errorEmbed], ephemeral: true });
        }

        if (!target.kickable) {
            const permEmbed = new EmbedBuilder()
                .setColor('#FF3366')
                .setTitle('<:red_tick:1552640233164771338> Permission Error')
                .setDescription('Cannot kick this user due to role hierarchy.');

            return interaction.reply({ embeds: [permEmbed], ephemeral: true });
        }

        await target.kick(reason);
        const embed = new EmbedBuilder()
            .setColor('#FFA600')
            .setTitle('🚪 Member Kicked')
            .setDescription(`Kicked **${target.user.tag}** from the server.\nReason: ${reason}`);

        await interaction.reply({ embeds: [embed] });
    }
};