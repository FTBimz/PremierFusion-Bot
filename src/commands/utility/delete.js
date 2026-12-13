const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags, InteractionContextType } = require('discord.js');

module.exports = {
    cooldown: 5,
    data: new SlashCommandBuilder()
        .setName('delete')
        .setDescription('Delete a message manually using Message ID or Message Link')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
        .setContexts(InteractionContextType.Guild, InteractionContextType.BotDM)
        .addStringOption(opt =>
            opt.setName('message_id')
               .setDescription('The Message ID or Message Link to delete')
               .setRequired(true)
        ),

    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const rawInput = interaction.options.getString('message_id').trim();
        // Mendukung input berupa angka Message ID langsung maupun full Message Link
        const messageId = rawInput.includes('/') ? rawInput.split('/').pop() : rawInput;

        try {
            // Di DM, pastikan channel ter-fetch terlebih dahulu jika belum ada di cache
            const channel = interaction.channel ?? await interaction.client.channels.fetch(interaction.channelId);
            const targetMessage = await channel.messages.fetch(messageId);

            const isBotMessage = targetMessage.author.id === interaction.client.user.id;

            // 1. Jika di dalam DM: bot hanya boleh menghapus pesannya sendiri
            if (!interaction.guild && !isBotMessage) {
                return await interaction.editReply({
                    content: '<:red_tick:1552640233164771338> **Failed to delete message**: In Direct Messages, I can only delete messages sent by PremierFusion.'
                });
            }

            // 2. Jika di dalam Server: wajib Moderator (ManageMessages) untuk SEMUA pesan (termasuk pesan bot)
            if (interaction.guild) {
                const userHasPerm = interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages);
                const botHasPerm = interaction.guild.members.me?.permissionsIn(channel).has(PermissionFlagsBits.ManageMessages);

                if (!userHasPerm || !botHasPerm) {
                    return await interaction.editReply({
                        content: '<:red_tick:1552640233164771338> **Failed to delete message**: In a server, only moderators with the **Manage Messages** permission can use this command.'
                    });
                }
            }

            await targetMessage.delete();

            const locationText = interaction.guild ? `in ${channel}` : 'in this Direct Message';
            await interaction.editReply({
                content: `<:green_tick:1552640231239323668> **Message deleted successfully ${locationText}.**`
            });
        } catch (error) {
            console.error('Delete Error:', error.message);
            await interaction.editReply({
                content: '<:red_tick:1552640233164771338> **Failed to delete message**: Message not found in this channel, invalid Message ID, or missing permissions.'
            });
        }
    }
};