const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');

const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB Limit

module.exports = {
    cooldown: 120, // 2 Minutes Cooldown
    data: new SlashCommandBuilder()
        .setName('announcement')
        .setDescription('Send or edit an official announcement')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        // Subcommand 1: /announcement send
        .addSubcommand(sub =>
            sub.setName('send')
               .setDescription('Send an announcement to a specific channel')
               .addChannelOption(opt =>
                   opt.setName('channel')
                      .setDescription('Target channel for the announcement')
                      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
                      .setRequired(true)
               )
               .addStringOption(opt =>
                   opt.setName('message')
                      .setDescription('Announcement message content')
                      .setRequired(true)
               )
               .addStringOption(opt =>
                   opt.setName('ping')
                      .setDescription('Ping option (@everyone, @here, or role)')
                      .setRequired(false)
                      .addChoices(
                          { name: '@everyone', value: 'everyone' },
                          { name: '@here', value: 'here' },
                          { name: 'Role Mention', value: 'role' }
                      )
               )
               .addRoleOption(opt =>
                   opt.setName('mention_role')
                      .setDescription('Role to ping (if ping is set to Role Mention)')
                      .setRequired(false)
               )
               .addAttachmentOption(opt =>
                   opt.setName('attachment_1')
                      .setDescription('File 1 (Image/Video/Document)')
                      .setRequired(false)
               )
               .addAttachmentOption(opt =>
                   opt.setName('attachment_2')
                      .setDescription('File 2 (Image/Video/Document)')
                      .setRequired(false)
               )
               .addAttachmentOption(opt =>
                   opt.setName('attachment_3')
                      .setDescription('File 3 (Image/Video/Document)')
                      .setRequired(false)
               )
               .addAttachmentOption(opt =>
                   opt.setName('attachment_4')
                      .setDescription('File 4 (Image/Video/Document)')
                      .setRequired(false)
               )
               .addAttachmentOption(opt =>
                   opt.setName('attachment_5')
                      .setDescription('File 5 (Image/Video/Document)')
                      .setRequired(false)
               )
        )
        // Subcommand 2: /announcement edit
        .addSubcommand(sub =>
            sub.setName('edit')
               .setDescription('Edit an existing announcement message using Message ID')
               .addStringOption(opt =>
                   opt.setName('message_id')
                      .setDescription('The Message ID of the announcement to edit')
                      .setRequired(true)
               )
               .addStringOption(opt =>
                   opt.setName('message')
                      .setDescription('Updated announcement message content')
                      .setRequired(true)
               )
               .addChannelOption(opt =>
                   opt.setName('channel')
                      .setDescription('Channel where the announcement is located (defaults to current channel)')
                      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
                      .setRequired(false)
               )
               .addStringOption(opt =>
                   opt.setName('ping')
                      .setDescription('Ping option (@everyone, @here, or role)')
                      .setRequired(false)
                      .addChoices(
                          { name: '@everyone', value: 'everyone' },
                          { name: '@here', value: 'here' },
                          { name: 'Role Mention', value: 'role' }
                      )
               )
               .addRoleOption(opt =>
                   opt.setName('mention_role')
                      .setDescription('Role to ping (if ping is set to Role Mention)')
                      .setRequired(false)
               )
        ),

    async execute(interaction) {
        await interaction.deferReply({ ephemeral: true });

        const subcommand = interaction.options.getSubcommand();
        const messageContent = interaction.options.getString('message');
        const pingType = interaction.options.getString('ping');
        const mentionRole = interaction.options.getRole('mention_role');

        // Build Ping Mention
        let pingText = '';
        if (pingType === 'everyone') {
            pingText = '@everyone';
        } else if (pingType === 'here') {
            pingText = '@here';
        } else if (pingType === 'role' && mentionRole) {
            pingText = `<@&${mentionRole.id}>`;
        } else if (mentionRole) {
            pingText = `<@&${mentionRole.id}>`;
        }

        // Assemble Plain Text Payload (No Embed Container)
        let finalContent = '';
        if (pingText) finalContent += `${pingText}\n`;
        finalContent += messageContent;

        if (subcommand === 'send') {
            const targetChannel = interaction.options.getChannel('channel');

            // Collect all uploaded attachments (Up to 5 files)
            const attachments = [
                interaction.options.getAttachment('attachment_1'),
                interaction.options.getAttachment('attachment_2'),
                interaction.options.getAttachment('attachment_3'),
                interaction.options.getAttachment('attachment_4'),
                interaction.options.getAttachment('attachment_5')
            ].filter(Boolean);

            // Validate 50MB file size limit per attachment
            for (const attachment of attachments) {
                if (attachment.size > MAX_FILE_SIZE) {
                    return interaction.editReply({
                        content: `<:red_tick:1552640233164771338> **File Size Limit Exceeded**: File \`${attachment.name}\` exceeds the maximum allowed limit of 50MB.`
                    });
                }
            }

            const payload = {
                content: finalContent
            };

            if (attachments.length > 0) {
                payload.files = attachments.map(att => att.url);
            }

            try {
                await targetChannel.send(payload);
                await interaction.editReply({
                    content: `<:green_tick:1552640231239323668> **Announcement published to ${targetChannel}.**`
                });
            } catch (error) {
                console.error('Announcement Send Error:', error.message);
                await interaction.editReply({
                    content: `<:red_tick:1552640233164771338> **Publish Failed**: Unable to send announcement to ${targetChannel}. Please check bot permissions.`
                });
            }
        } else if (subcommand === 'edit') {
            const messageId = interaction.options.getString('message_id').trim();
            const targetChannel = interaction.options.getChannel('channel') || interaction.channel;

            try {
                const targetMessage = await targetChannel.messages.fetch(messageId);

                if (targetMessage.author.id !== interaction.client.user.id) {
                    return interaction.editReply({
                        content: '<:red_tick:1552640233164771338> **Edit Failed**: I can only edit announcements sent by PremierFusion.'
                    });
                }

                await targetMessage.edit({
                    content: finalContent
                });

                await interaction.editReply({
                    content: `<:green_tick:1552640231239323668> **Announcement updated in ${targetChannel}.**`
                });
            } catch (error) {
                console.error('Announcement Edit Error:', error.message);
                await interaction.editReply({
                    content: `<:red_tick:1552640233164771338> **Edit Failed**: Message not found in ${targetChannel} or invalid Message ID.`
                });
            }
        }
    }
};