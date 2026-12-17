const {
    SlashCommandBuilder,
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    PermissionFlagsBits,
    MessageFlags
} = require('discord.js');
const {
    MAX_CLONES,
    DEFAULT_ACCENT_COLOR,
    activeClones,
    getClonesByGuild,
    saveClones,
    loadClones,
    imageUrlToDataUri,
    syncCloneProfile
} = require('../../utils/cloneManager');

const MAX_IMAGE_SIZE = 4 * 1024 * 1024; // 4 MB

function getBotDisplayName(bot) {
    return bot?.nickname || bot?.username || 'Cloned Bot';
}

function formatStatusBadge(bot) {
    if (!activeClones.has(bot.id)) return '🔴 Offline (Disconnected)';
    const statusLabels = {
        online: '🟢 Online',
        idle: '🌙 Idle',
        dnd: '⛔ Do Not Disturb',
        invisible: '👻 Invisible (Appear Offline)'
    };
    return statusLabels[bot.status] || '🟢 Online';
}

function formatActivityDisplay(bot) {
    if (!bot.activityType || bot.activityType === 'None') {
        return '_None (No Status)_';
    }
    if (bot.activityType === 'Streaming') {
        return `Streaming **${bot.activityText}** ([Twitch](${bot.twitchUrl}))`;
    }
    return `${bot.activityType}: **${bot.activityText}**`;
}

function formatDeployedCommandsDisplay(bot) {
    if (!Array.isArray(bot.deployedCommands) || bot.deployedCommands.includes('__ALL__')) {
        return '_All Commands Active (Default)_';
    }
    if (bot.deployedCommands.length === 0) {
        return '_No commands selected (0)_';
    }
    return bot.deployedCommands.map((name) => `\`/${name}\``).join(', ');
}

function formatBotItem(bot, idx, isInGuild) {
    const statusBadge = isInGuild
        ? formatStatusBadge(bot)
        : activeClones.has(bot.id)
        ? '🟡 Online (Not in This Server)'
        : '🔴 Offline (Inactive)';

    const avatarStatus = bot.avatarDataUri
        ? 'Uploaded File'
        : bot.avatarUrl
        ? `[Link](${bot.avatarUrl})`
        : 'Default';
    const bannerStatus = bot.bannerDataUri
        ? 'Uploaded File'
        : bot.bannerUrl
        ? `[Link](${bot.bannerUrl})`
        : 'Default';

    return (
        `**${idx + 1}. ${getBotDisplayName(bot)}** (${statusBadge})\n` +
        `• **Bio:** ${bot.bio || '-'}\n` +
        `• **Activity:** ${formatActivityDisplay(bot)}\n` +
        `• **Active Commands:** ${formatDeployedCommandsDisplay(bot)}\n` +
        `• **Avatar:** ${avatarStatus} | **Banner:** ${bannerStatus} | **Accent:** \`${bot.accentColor || DEFAULT_ACCENT_COLOR}\``
    );
}

function buildCloneSetupComponents(guildId = null, guildName = 'This Server') {
    const clones = getClonesByGuild(guildId);
    const count = clones.length;

    const activeBots = [];
    const inactiveBots = [];

    for (const bot of clones) {
        const clientInstance = activeClones.get(bot.id);
        const isOnlineAndInGuild = Boolean(
            clientInstance && (!guildId || clientInstance.guilds.cache.has(guildId))
        );
        if (isOnlineAndInGuild) {
            activeBots.push(bot);
        } else {
            inactiveBots.push(bot);
        }
    }

    const activeSectionText =
        activeBots.length === 0
            ? '_No cloned bots are currently active in this server._'
            : activeBots.map((bot, idx) => formatBotItem(bot, idx, true)).join('\n\n');

    const inactiveSectionText =
        inactiveBots.length === 0
            ? '_No inactive bots._'
            : inactiveBots.map((bot, idx) => formatBotItem(bot, idx, false)).join('\n\n');

    const container = new ContainerBuilder()
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `## 🤖 PremierFusion — Multi-Bot Clone Manager\n` +
                `Manage cloned bots dedicated to **${guildName}** (isolated from other servers).\n` +
                `**Server Capacity:** \`${count} / ${MAX_CLONES} Bots\` • **Active:** \`${activeBots.length}\` • **Inactive:** \`${inactiveBots.length}\``
            )
        )
        .addSeparatorComponents(
            new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true)
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `### 🟢 Active Server (Bots Online in This Server)\n${activeSectionText}`
            )
        )
        .addSeparatorComponents(
            new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true)
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `### 🔴 Inactive / Outside Server (Offline or Not Invited Yet)\n${inactiveSectionText}`
            )
        )
        .addSeparatorComponents(
            new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true)
        )
        .addActionRowComponents(
            new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId('clone_guide')
                    .setLabel('Guide')
                    .setEmoji('📖')
                    .setStyle(ButtonStyle.Secondary),
                new ButtonBuilder()
                    .setCustomId('clone_create_app')
                    .setLabel('Create a App')
                    .setEmoji('➕')
                    .setStyle(ButtonStyle.Success)
                    .setDisabled(count >= MAX_CLONES),
                new ButtonBuilder()
                    .setCustomId('clone_edit_bot')
                    .setLabel('Edit Bot')
                    .setEmoji('✏️')
                    .setStyle(ButtonStyle.Primary)
                    .setDisabled(count === 0),
                new ButtonBuilder()
                    .setCustomId('clone_deploy_cmd')
                    .setLabel('Deploy Commands')
                    .setEmoji('🚀')
                    .setStyle(ButtonStyle.Secondary)
                    .setDisabled(count === 0),
                new ButtonBuilder()
                    .setCustomId('clone_refresh_panel')
                    .setLabel('Refresh')
                    .setEmoji('🔄')
                    .setStyle(ButtonStyle.Secondary)
            )
        )
        .addActionRowComponents(
            new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId('clone_delete_bot')
                    .setLabel('Delete a Bot')
                    .setEmoji('🗑️')
                    .setStyle(ButtonStyle.Danger)
                    .setDisabled(count === 0)
            )
        );

    return [container];
}

module.exports = {
    cooldown: 5,
    data: new SlashCommandBuilder()
        .setName('clone-bot')
        .setDescription('Manage PremierFusion bot clones dedicated to this server (Maximum 5 Bots)')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .addSubcommand((sub) =>
            sub
                .setName('setup')
                .setDescription('Open the container panel to create, edit, deploy commands, or delete cloned bots')
        )
        .addSubcommand((sub) =>
            sub
                .setName('set')
                .setDescription('Select a cloned bot and update its Avatar, Banner, or Bio directly')
                .addStringOption((opt) =>
                    opt
                        .setName('bot')
                        .setDescription('Select the cloned bot in this server to modify')
                        .setRequired(true)
                        .setAutocomplete(true)
                )
                .addAttachmentOption((opt) =>
                    opt
                        .setName('avatar')
                        .setDescription('Upload an Avatar image file (PNG/JPG/WEBP/GIF, max 4 MB)')
                        .setRequired(false)
                )
                .addAttachmentOption((opt) =>
                    opt
                        .setName('banner')
                        .setDescription('Upload a Banner image file (PNG/JPG/WEBP/GIF, max 4 MB)')
                        .setRequired(false)
                )
                .addStringOption((opt) =>
                    opt
                        .setName('bio')
                        .setDescription('Update the bot Bio / About Me (max 400 chars, type "-" to clear)')
                        .setMaxLength(400)
                        .setRequired(false)
                )
        ),

    buildCloneSetupComponents,

    async autocomplete(interaction) {
        const focused = interaction.options.getFocused().toLowerCase();
        const clones = getClonesByGuild(interaction.guildId);
        const filtered = clones
            .filter((b) => getBotDisplayName(b).toLowerCase().includes(focused))
            .map((b) => {
                const actLabel =
                    !b.activityType || b.activityType === 'None'
                        ? 'None'
                        : `${b.activityType}: ${b.activityText}`;
                return {
                    name: `${getBotDisplayName(b)} (${actLabel})`.slice(0, 100),
                    value: b.id
                };
            });
        await interaction.respond(filtered);
    },

    async execute(interaction) {
        if (!interaction.inGuild()) {
            return interaction.reply({
                content: '<:red_tick:1552640233164771338> The `/clone-bot` command can only be used inside a Discord server.',
                flags: MessageFlags.Ephemeral
            });
        }

        const sub = interaction.options.getSubcommand();

        if (sub === 'setup') {
            return interaction.reply({
                components: buildCloneSetupComponents(interaction.guildId, interaction.guild.name),
                flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral
            });
        }

        if (sub === 'set') {
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });

            const botId = interaction.options.getString('bot');
            const avatarAttachment = interaction.options.getAttachment('avatar');
            const bannerAttachment = interaction.options.getAttachment('banner');
            const rawBio = interaction.options.getString('bio');

            if (!avatarAttachment && !bannerAttachment && rawBio === null) {
                return interaction.editReply({
                    content: '⚠️ Please provide at least one option (**Avatar**, **Banner**, or **Bio**).'
                });
            }

            const allClones = loadClones();
            const targetIndex = allClones.findIndex((b) => b.id === botId && b.guildId === interaction.guildId);
            if (targetIndex === -1) {
                return interaction.editReply({
                    content: '<:red_tick:1552640233164771338> Cloned bot not found in this server.'
                });
            }

            try {
                if (avatarAttachment) {
                    if (!avatarAttachment.contentType?.startsWith('image/')) {
                        return interaction.editReply({
                            content: '<:red_tick:1552640233164771338> The **Avatar** file must be a valid image.'
                        });
                    }
                    if (avatarAttachment.size > MAX_IMAGE_SIZE) {
                        return interaction.editReply({
                            content: '<:red_tick:1552640233164771338> The **Avatar** file size must not exceed **4 MB**.'
                        });
                    }
                    allClones[targetIndex].avatarDataUri = await imageUrlToDataUri(avatarAttachment.url);
                    allClones[targetIndex].avatarUrl = avatarAttachment.url;
                }

                if (bannerAttachment) {
                    if (!bannerAttachment.contentType?.startsWith('image/')) {
                        return interaction.editReply({
                            content: '<:red_tick:1552640233164771338> The **Banner** file must be a valid image.'
                        });
                    }
                    if (bannerAttachment.size > MAX_IMAGE_SIZE) {
                        return interaction.editReply({
                            content: '<:red_tick:1552640233164771338> The **Banner** file size must not exceed **4 MB**.'
                        });
                    }
                    allClones[targetIndex].bannerDataUri = await imageUrlToDataUri(bannerAttachment.url);
                    allClones[targetIndex].bannerUrl = bannerAttachment.url;
                }

                if (rawBio !== null) {
                    allClones[targetIndex].bio = rawBio === '-' ? '' : rawBio;
                }

                saveClones(allClones);

                const activeClient = activeClones.get(botId);
                if (activeClient) {
                    await syncCloneProfile(activeClient, allClones[targetIndex], interaction.guildId);
                }

                return interaction.editReply({
                    content: `<:green_tick:1552640231239323668> Profile & Bio for **${getBotDisplayName(allClones[targetIndex])}** have been updated and synced to Discord!`
                });
            } catch (err) {
                return interaction.editReply({
                    content: `<:red_tick:1552640233164771338> Failed to update bot profile: ${err.message}`
                });
            }
        }
    }
};