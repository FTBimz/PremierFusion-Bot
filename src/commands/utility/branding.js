const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder, MessageFlags } = require('discord.js');

const MAX_IMAGE_SIZE = 10 * 1024 * 1024; // 10MB Limit
const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/webp'];

module.exports = {
    cooldown: 60, // 1 Minute Cooldown
    data: new SlashCommandBuilder()
        .setName('branding')
        .setDescription('Manage PremierFusion server profile branding (Administrator only)')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        // 1. /branding set (Gabungan avatar, banner, nickname — semuanya opsional)
        .addSubcommand(sub =>
            sub.setName('set')
               .setDescription('Update server avatar, banner, and/or nickname at once (all optional)')
               .addAttachmentOption(opt =>
                   opt.setName('avatar')
                      .setDescription('New server avatar image (PNG, JPG, GIF, WEBP, max 10MB)')
                      .setRequired(false)
               )
               .addAttachmentOption(opt =>
                   opt.setName('banner')
                      .setDescription('New server banner image (PNG, JPG, GIF, WEBP, max 10MB)')
                      .setRequired(false)
               )
               .addStringOption(opt =>
                   opt.setName('nickname')
                      .setDescription('New server nickname (max 32 characters)')
                      .setMaxLength(32)
                      .setRequired(false)
               )
        )
        // 2. /branding view (Jendela pesan Embed berisi link gambar tersimpan)
        .addSubcommand(sub =>
            sub.setName('view')
               .setDescription('View current saved avatar, banner links, and nickname')
        )
        // 3. /branding clear (Reset semua ke bawaan)
        .addSubcommand(sub =>
            sub.setName('clear')
               .setDescription('Reset server avatar, banner, and nickname back to default')
        ),

    async execute(interaction) {
        await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });

        const subcommand = interaction.options.getSubcommand();

        try {
            // --- 1. SET (GABUNGAN OPSIONAL) ---
            if (subcommand === 'set') {
                const avatarFile = interaction.options.getAttachment('avatar');
                const bannerFile = interaction.options.getAttachment('banner');
                const nicknameInput = interaction.options.getString('nickname');

                if (!avatarFile && !bannerFile && !nicknameInput) {
                    return interaction.editReply({
                        content: '<:red_tick:1552640233164771338> **No Changes Provided**: Please fill in at least one optional field (`avatar`, `banner`, or `nickname`).'
                    });
                }

                // Validasi file gambar jika diisi
                for (const [label, file] of [['Avatar', avatarFile], ['Banner', bannerFile]]) {
                    if (!file) continue;
                    if (file.contentType && !ALLOWED_IMAGE_TYPES.includes(file.contentType)) {
                        return interaction.editReply({
                            content: `<:red_tick:1552640233164771338> **Invalid ${label} Format**: Please upload a valid image (\`PNG\`, \`JPG\`, \`GIF\`, or \`WEBP\`).`
                        });
                    }
                    if (file.size > MAX_IMAGE_SIZE) {
                        return interaction.editReply({
                            content: `<:red_tick:1552640233164771338> **${label} Too Large**: Maximum allowed file size is 10MB.`
                        });
                    }
                }

                // Susun payload hanya untuk opsi yang diisi
                const editPayload = {};
                const updatedItems = [];

                if (avatarFile) {
                    editPayload.avatar = avatarFile.url;
                    updatedItems.push('Server Avatar');
                }
                if (bannerFile) {
                    editPayload.banner = bannerFile.url;
                    updatedItems.push('Server Banner');
                }
                if (nicknameInput !== null) {
                    editPayload.nick = nicknameInput.trim();
                    updatedItems.push(`Nickname (\`${nicknameInput.trim()}\`)`);
                }

                // Gunakan editMe() agar mengarah ke endpoint @me milik bot di server ini
                await interaction.guild.members.editMe(editPayload);

                const successEmbed = new EmbedBuilder()
                    .setColor('#d8b8ff')
                    .setTitle('Server Branding Updated')
                    .setDescription(`<:green_tick:1552640231239323668> Successfully updated: **${updatedItems.join(', ')}**.`);

                if (avatarFile) successEmbed.setThumbnail(avatarFile.url);
                if (bannerFile) successEmbed.setImage(bannerFile.url);

                return interaction.editReply({ embeds: [successEmbed] });
            }

            // --- 2. VIEW (JENDELA PESAN EMBED) ---
            if (subcommand === 'view') {
                const freshMember = await interaction.guild.members.fetchMe({ force: true });

                const serverAvatarUrl = freshMember.avatarURL({ size: 1024, extension: 'png' })
                    || interaction.client.user.displayAvatarURL({ size: 1024, extension: 'png' });
                const isCustomServerAvatar = Boolean(freshMember.avatar);

                const serverBannerUrl = freshMember.bannerURL({ size: 1024, extension: 'png' });
                const currentNick = freshMember.nickname || `${interaction.client.user.username} (Default)`;

                const viewEmbed = new EmbedBuilder()
                    .setColor('#d8b8ff')
                    .setTitle(`${interaction.client.user.username} — Server Branding`)
                    .setThumbnail(serverAvatarUrl)
                    .addFields(
                        {
                            name: 'Nickname',
                            value: `\`${currentNick}\``,
                            inline: false
                        },
                        {
                            name: isCustomServerAvatar ? 'Server Avatar Link' : 'Avatar Link (Default)',
                            value: serverAvatarUrl,
                            inline: false
                        },
                        {
                            name: 'Server Banner Link',
                            value: serverBannerUrl ? serverBannerUrl : '*No custom server banner set*',
                            inline: false
                        }
                    );

                if (serverBannerUrl) {
                    viewEmbed.setImage(serverBannerUrl);
                }

                return interaction.editReply({ embeds: [viewEmbed] });
            }

            // --- 3. CLEAR ---
            if (subcommand === 'clear') {
                try {
                    await interaction.guild.members.editMe({
                        avatar: null,
                        banner: null,
                        nick: null
                    });
                } catch {
                    // Fallback jika banner tidak aktif: tetap reset avatar & nickname
                    await interaction.guild.members.editMe({
                        avatar: null,
                        nick: null
                    });
                }

                return interaction.editReply({
                    content: '<:green_tick:1552640231239323668> **All server branding (avatar, banner, and nickname) has been reset to default.**'
                });
            }
        } catch (error) {
            console.error(`Branding (${subcommand}) Error:`, error);
            return interaction.editReply({
                content: `<:red_tick:1552640233164771338> **Branding Update Failed**: ${error.message || 'Unable to update bot profile.'}`
            });
        }
    }
};