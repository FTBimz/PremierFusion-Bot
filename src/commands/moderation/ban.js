const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');

module.exports = {
    cooldown: 10,
    data: new SlashCommandBuilder()
        .setName('ban')
        .setDescription('Ban a user from the server')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .addUserOption(opt => opt.setName('target').setDescription('User to ban').setRequired(true))
        .addStringOption(opt => opt.setName('reason').setDescription('Reason for ban')),

    async execute(interaction) {
        const user = interaction.options.getUser('target');
        const reason = interaction.options.getString('reason') || 'No reason provided';

        try {
            await interaction.guild.members.ban(user, { reason });
            const embed = new EmbedBuilder()
                .setColor('#FF3366')
                .setTitle('🔨 User Banned')
                .setDescription(`Banned **${user.tag}** from the server.\nReason: ${reason}`);

            await interaction.reply({ embeds: [embed] });
        } catch {
            const errorEmbed = new EmbedBuilder()
                .setColor('#FF3366')
                .setTitle('<:red_tick:1552640233164771338> Error')
                .setDescription('Unable to ban user.');

            await interaction.reply({ embeds: [errorEmbed], ephemeral: true });
        }
    }
};