const { SlashCommandBuilder } = require('discord.js');

module.exports = {
    cooldown: 5,
    data: new SlashCommandBuilder()
        .setName('edit')
        .setDescription('Edit a message sent by PremierFusion using Message ID')
        .addStringOption(opt =>
            opt.setName('message_id')
               .setDescription('The Message ID of the bot message in this channel')
               .setRequired(true)
        )
        .addStringOption(opt =>
            opt.setName('message')
               .setDescription('The new text content for the message')
               .setRequired(true)
        ),

    async execute(interaction) {
        await interaction.deferReply({ ephemeral: true });

        const messageId = interaction.options.getString('message_id').trim();
        const newContent = interaction.options.getString('message');

        try {
            const targetMessage = await interaction.channel.messages.fetch(messageId);

            if (targetMessage.author.id !== interaction.client.user.id) {
                return await interaction.editReply({
                    content: '<:red_tick:1552640233164771338> **Failed to edit message**: I can only edit messages sent by PremierFusion.'
                });
            }

            // Tolak jika pesan memiliki embed, komponen tombol, atau lampiran file (seperti /announcement, /giveaway, /ticket)
            if (targetMessage.embeds.length > 0 || targetMessage.components.length > 0 || targetMessage.attachments.size > 0) {
                return await interaction.editReply({
                    content: '<:red_tick:1552640233164771338> **Failed to edit message**: System embeds, announcements, and interactive panels cannot be edited with `/edit`.'
                });
            }

            await targetMessage.edit({
                content: newContent,
                allowedMentions: { parse: [] }
            });

            await interaction.editReply({
                content: `<:green_tick:1552640231239323668> **Message edited successfully in ${interaction.channel}.**`
            });
        } catch (error) {
            console.error('Edit Error:', error.message);
            await interaction.editReply({
                content: '<:red_tick:1552640233164771338> **Failed to edit message**: Message not found in this channel or invalid Message ID.'
            });
        }
    }
};