const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');

module.exports = {
    cooldown: 5,
    hidden: true,
    data: new SlashCommandBuilder()
        .setName('experimental-features')
        .setDescription('Hidden sandbox for upcoming experimental features')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

    async execute(interaction) {
        // Mengakui interaksi secara privat lalu langsung menghapusnya agar output benar-benar kosong
        await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
        await interaction.deleteReply();
    }
};