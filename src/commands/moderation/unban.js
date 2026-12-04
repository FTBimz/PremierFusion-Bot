const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');

module.exports = {
    cooldown: 10,
    data: new SlashCommandBuilder()
        .setName('unban')
        .setDescription('Unban a user by User ID')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .addStringOption(opt => opt.setName('user_id').setDescription('User ID to unban').setRequired(true)),

    async execute(interaction) {
        const userId = interaction.options.getString('user_id');

        try {
            await interaction.guild.members.unban(userId);
            const embed = new EmbedBuilder()
                .setColor('#00CC88')
                .setTitle('<:green_tick:1552640231239323668> User Unbanned')
                .setDescription(`Successfully unbanned User ID: **${userId}**`);

            await interaction.reply({ embeds: [embed] });
        } catch {
            const errorEmbed = new EmbedBuilder()
                .setColor('#FF3366')
                .setTitle('<:red_tick:1552640233164771338> Error')
                .setDescription('User ID is not banned or invalid.');

            await interaction.reply({ embeds: [errorEmbed], ephemeral: true });
        }
    }
};