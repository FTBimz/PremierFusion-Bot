const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');

module.exports = {
    cooldown: 10,
    data: new SlashCommandBuilder()
        .setName('unmute')
        .setDescription('Remove timeout from a member')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .addUserOption(opt => opt.setName('target').setDescription('Member to unmute').setRequired(true)),

    async execute(interaction) {
        const member = interaction.options.getMember('target');

        if (!member || !member.isCommunicationDisabled()) {
            const errorEmbed = new EmbedBuilder()
                .setColor('#FF3366')
                .setTitle('<:red_tick:1552640233164771338> Error')
                .setDescription('Member is not currently timed out.');

            return interaction.reply({ embeds: [errorEmbed], ephemeral: true });
        }

        await member.timeout(null);
        const embed = new EmbedBuilder()
            .setColor('#00CC88')
            .setTitle('<:green_tick:1552640231239323668> Timeout Removed')
            .setDescription(`Successfully removed timeout from **${member.user.tag}**.`);

        await interaction.reply({ embeds: [embed] });
    }
};