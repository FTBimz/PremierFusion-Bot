const {
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ChannelType,
    PermissionFlagsBits,
    MessageFlags,
    StringSelectMenuBuilder,
    StringSelectMenuOptionBuilder,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle
} = require('discord.js');
const {
    MAX_CLONES,
    DEFAULT_ACCENT_COLOR,
    activeClones,
    loadClones,
    saveClones,
    getClonesByGuild,
    getAvailableCommandsList,
    startCloneInstance,
    stopCloneInstance,
    syncCloneProfile,
    syncApplicationEmojis,
    deployCommandsToClone,
    getEmojis
} = require('../utils/cloneManager');

function isAdmin(interaction) {
    return interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) ?? false;
}

function rejectNoAdmin(interaction, emojis) {
    return interaction.reply({
        content: `${emojis.red_tick} Only server **Administrators** can access this setting.`,
        flags: MessageFlags.Ephemeral
    });
}

function getMainClient(client) {
    return client.mainClient || client;
}

function getDisplayName(botData) {
    return botData?.nickname || botData?.username || 'Cloned Bot';
}

// Helper to build up to 2 Multi-Select Menus (handles up to 49 commands) + Save button
function buildCommandChecklistRows(customIdPrefix, availableCommands, preselectedList = null) {
    const isAllSelected =
        !Array.isArray(preselectedList) || preselectedList.includes('__ALL__');
    const selectedSet = Array.isArray(preselectedList) ? new Set(preselectedList) : null;

    const firstChunk = availableCommands.slice(0, 24);
    const secondChunk = availableCommands.slice(24, 49);

    const menu1Options = [
        new StringSelectMenuOptionBuilder()
            .setLabel('✅ Select All Commands (Deploy Everything)')
            .setDescription('Deploy ALL slash commands from PremierFusion')
            .setValue('__ALL__')
            .setDefault(isAllSelected),
        ...firstChunk.map((cmd) => {
            const isDefault = !isAllSelected && selectedSet ? selectedSet.has(cmd.name) : false;
            return new StringSelectMenuOptionBuilder()
                .setLabel(`/${cmd.name}`)
                .setDescription(cmd.description.slice(0, 100))
                .setValue(cmd.name)
                .setDefault(isDefault);
        })
    ];

    const rows = [
        new ActionRowBuilder().addComponents(
            new StringSelectMenuBuilder()
                .setCustomId(`${customIdPrefix}:page1`)
                .setPlaceholder('Commands (Page 1) — or keep Select All checked...')
                .setMinValues(0)
                .setMaxValues(menu1Options.length)
                .addOptions(menu1Options)
        )
    ];

    if (secondChunk.length > 0) {
        const menu2Options = secondChunk.map((cmd) => {
            const isDefault = !isAllSelected && selectedSet ? selectedSet.has(cmd.name) : false;
            return new StringSelectMenuOptionBuilder()
                .setLabel(`/${cmd.name}`)
                .setDescription(cmd.description.slice(0, 100))
                .setValue(cmd.name)
                .setDefault(isDefault);
        });

        rows.push(
            new ActionRowBuilder().addComponents(
                new StringSelectMenuBuilder()
                    .setCustomId(`${customIdPrefix}:page2`)
                    .setPlaceholder('Commands (Page 2 — remaining commands)...')
                    .setMinValues(0)
                    .setMaxValues(menu2Options.length)
                    .addOptions(menu2Options)
            )
        );
    }

    rows.push(
        new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId(`${customIdPrefix}:confirm`)
                .setLabel('Save & Continue')
                .setEmoji('✅')
                .setStyle(ButtonStyle.Success)
        )
    );

    return rows;
}

function getSelectedCommandsFromSession(client, sessionKey, fallbackList) {
    const state = client.tempCmdSelection?.get(sessionKey);
    if (!state) return fallbackList;
    const p1 = state.page1 || [];
    const p2 = state.page2 || [];
    if (p1.includes('__ALL__')) return ['__ALL__'];
    return [...new Set([...p1, ...p2])];
}

async function handleInteraction(interaction, client) {
    const activeEmbedColor = client.cloneConfig?.accentColor || DEFAULT_ACCENT_COLOR;
    const emojis = getEmojis(client);

    // ==========================================
    // 0. AUTOCOMPLETE HANDLING (/clone-bot set)
    // ==========================================
    if (interaction.isAutocomplete()) {
        const command = client.commands.get(interaction.commandName);
        if (command?.autocomplete) {
            await command.autocomplete(interaction).catch(() => {});
        }
        return;
    }

    // ==========================================
    // 1. SLASH COMMAND HANDLING
    // ==========================================
    if (interaction.isChatInputCommand()) {
        const command = client.commands.get(interaction.commandName);
        if (!command) return;

        try {
            await command.execute(interaction, client);
        } catch (error) {
            console.error(`Error executing ${interaction.commandName}:`, error);
            if (interaction.deferred || interaction.replied) {
                await interaction.followUp({
                    content: `${emojis.red_tick} There was an error while executing this command!`,
                    flags: MessageFlags.Ephemeral
                });
            } else {
                await interaction.reply({
                    content: `${emojis.red_tick} There was an error while executing this command!`,
                    flags: MessageFlags.Ephemeral
                });
            }
        }
        return;
    }

    // ==========================================
    // 2. BUTTON INTERACTION HANDLING
    // ==========================================
    if (interaction.isButton()) {
        const id = interaction.customId;

        // --- CLONE-BOT: GUIDE ---
        if (id === 'clone_guide') {
            const guideEmbed = new EmbedBuilder()
                .setColor(activeEmbedColor)
                .setTitle('📖 Multi-Bot Clone Manager User Guide')
                .setDescription(
                    'Follow these steps to create and manage cloned bots in this server:'
                )
                .addFields(
                    {
                        name: '1️⃣ Prepare Your Bot in Discord Developer Portal',
                        value:
                            '• Open the [Discord Developer Portal](https://discord.com/developers/applications) and click **New Application**.\n' +
                            '• Go to the **Bot** tab and enable **Privileged Gateway Intents** (*Presence Intent*, *Server Members Intent*, and *Message Content Intent*).\n' +
                            '• Click **Reset Token** and copy your bot token.\n' +
                            '• Invite the bot to this server via **OAuth2 → URL Generator** (check `bot` & `applications.commands` with `Administrator` permission).'
                    },
                    {
                        name: '2️⃣ Create & Select Bot Commands (➕ Create a App)',
                        value:
                            '• Click **Create a App** on the `/clone-bot setup` panel.\n' +
                            '• Choose the **Status Indicator** and **Activity Status** type.\n' +
                            '• Check which slash commands you want to deploy on that bot (or keep **Select All Commands** checked), click **Save & Continue**, then enter the **Bot Token**, optional **Nickname**, **Bio**, and **Accent Color**.'
                    },
                    {
                        name: '3️⃣ Edit Deploy Command Selection (🚀 Deploy Commands)',
                        value:
                            '• Click **🚀 Deploy Commands** anytime if you made a mistake or want to add/remove commands on a cloned bot.\n' +
                            '• Check the commands you want active across Page 1 / Page 2 (or keep **Select All Commands** checked), then click **Save & Continue** to apply immediately.'
                    },
                    {
                        name: '4️⃣ Edit Profile, Refresh, & Set Avatar/Banner',
                        value:
                            '• **✏️ Edit Bot:** Update status indicator, activity, nickname (optional), bio, accent color, and command selection all at once.\n' +
                            '• **🔄 Refresh:** Sync new application emojis, refresh active/inactive status in this server, reconnect disconnected bots, and re-apply profiles.\n' +
                            '• **`/clone-bot set`:** Upload custom **Avatar** or **Banner** image files directly from your device.'
                    }
                )
                .setFooter({ text: `Each server maintains its own isolated bot list and capacity (Max. ${MAX_CLONES} Bots/Server).` });

            return interaction.reply({
                embeds: [guideEmbed],
                flags: MessageFlags.Ephemeral
            });
        }

        // --- CLONE-BOT: REFRESH PANEL ---
        if (id === 'clone_refresh_panel') {
            if (!isAdmin(interaction)) return rejectNoAdmin(interaction, emojis);

            await interaction.deferUpdate();

            const guildClones = getClonesByGuild(interaction.guildId);
            const mainClient = getMainClient(client);

            for (const botData of guildClones) {
                const activeClient = activeClones.get(botData.id);
                if (activeClient && activeClient.isReady()) {
                    await syncApplicationEmojis(mainClient, activeClient).catch(() => {});
                    await syncCloneProfile(activeClient, botData, interaction.guildId).catch(() => {});
                } else {
                    await startCloneInstance(botData, mainClient, interaction.guildId).catch(() => {});
                }
            }

            const cloneCmd = client.commands.get('clone-bot');
            if (cloneCmd?.buildCloneSetupComponents) {
                return interaction.editReply({
                    components: cloneCmd.buildCloneSetupComponents(interaction.guildId, interaction.guild.name),
                    flags: MessageFlags.IsComponentsV2
                });
            }
            return;
        }

        // --- CLONE-BOT: DEPLOY COMMANDS ---
        if (id === 'clone_deploy_cmd') {
            if (!isAdmin(interaction)) return rejectNoAdmin(interaction, emojis);

            const clones = getClonesByGuild(interaction.guildId);
            if (clones.length === 0) {
                return interaction.reply({
                    content: `${emojis.red_tick} There are no cloned bots in this server yet.`,
                    flags: MessageFlags.Ephemeral
                });
            }

            const select = new StringSelectMenuBuilder()
                .setCustomId('clone_select_deploy_bot')
                .setPlaceholder('Select a bot to configure its Deployed Commands...')
                .addOptions(
                    clones.map((b) => {
                        const isAll = !Array.isArray(b.deployedCommands) || b.deployedCommands.includes('__ALL__');
                        const totalActive = isAll
                            ? 'All commands active'
                            : `${b.deployedCommands.length} command(s) selected`;
                        return new StringSelectMenuOptionBuilder()
                            .setLabel(getDisplayName(b).slice(0, 100))
                            .setDescription(totalActive)
                            .setValue(b.id)
                            .setEmoji('🚀');
                    })
                );

            return interaction.reply({
                content: '🚀 Select a **Cloned Bot** in this server to choose or edit the slash commands to deploy:',
                components: [new ActionRowBuilder().addComponents(select)],
                flags: MessageFlags.Ephemeral
            });
        }

        // --- CLONE-BOT: CREATE A APP (Step 1/4: Choose Status Indicator) ---
        if (id === 'clone_create_app') {
            if (!isAdmin(interaction)) return rejectNoAdmin(interaction, emojis);

            const clones = getClonesByGuild(interaction.guildId);
            if (clones.length >= MAX_CLONES) {
                return interaction.reply({
                    content: `${emojis.red_tick} Maximum server capacity reached (**${MAX_CLONES}/${MAX_CLONES} Bots**). Please delete an existing bot first.`,
                    flags: MessageFlags.Ephemeral
                });
            }

            const statusSelect = new StringSelectMenuBuilder()
                .setCustomId('clone_select_create_status')
                .setPlaceholder('Select bot Status Indicator...')
                .addOptions(
                    new StringSelectMenuOptionBuilder()
                        .setLabel('Online')
                        .setDescription('Active green status indicator')
                        .setValue('online')
                        .setEmoji('🟢'),
                    new StringSelectMenuOptionBuilder()
                        .setLabel('Idle')
                        .setDescription('Yellow crescent moon indicator (Away/AFK)')
                        .setValue('idle')
                        .setEmoji('🌙'),
                    new StringSelectMenuOptionBuilder()
                        .setLabel('Do Not Disturb')
                        .setDescription('Red status indicator')
                        .setValue('dnd')
                        .setEmoji('⛔'),
                    new StringSelectMenuOptionBuilder()
                        .setLabel('Invisible (Appear Offline)')
                        .setDescription('Appears grey/offline while staying active and responsive')
                        .setValue('invisible')
                        .setEmoji('👻')
                );

            return interaction.reply({
                content: '🔘 **Step 1/4:** Choose the **Status Indicator** for your new cloned bot:',
                components: [new ActionRowBuilder().addComponents(statusSelect)],
                flags: MessageFlags.Ephemeral
            });
        }

        // --- CLONE-BOT: EDIT BOT ---
        if (id === 'clone_edit_bot') {
            if (!isAdmin(interaction)) return rejectNoAdmin(interaction, emojis);

            const clones = getClonesByGuild(interaction.guildId);
            if (clones.length === 0) {
                return interaction.reply({
                    content: `${emojis.red_tick} There are no cloned bots in this server to edit.`,
                    flags: MessageFlags.Ephemeral
                });
            }

            const select = new StringSelectMenuBuilder()
                .setCustomId('clone_select_edit_target')
                .setPlaceholder('Select a bot to edit...')
                .addOptions(
                    clones.map((b) => {
                        const actDesc =
                            !b.activityType || b.activityType === 'None'
                                ? 'Activity: None'
                                : `${b.activityType}: ${b.activityText}`;
                        return new StringSelectMenuOptionBuilder()
                            .setLabel(getDisplayName(b).slice(0, 100))
                            .setDescription(actDesc.slice(0, 100))
                            .setValue(b.id);
                    })
                );

            return interaction.reply({
                content: '✏️ Select a **Cloned Bot** to edit its Indicator, Activity, Deployed Commands, or Profile:',
                components: [new ActionRowBuilder().addComponents(select)],
                flags: MessageFlags.Ephemeral
            });
        }

        // --- CLONE-BOT: DELETE A BOT ---
        if (id === 'clone_delete_bot') {
            if (!isAdmin(interaction)) return rejectNoAdmin(interaction, emojis);

            const clones = getClonesByGuild(interaction.guildId);
            if (clones.length === 0) {
                return interaction.reply({
                    content: `${emojis.red_tick} There are no cloned bots in this server to delete.`,
                    flags: MessageFlags.Ephemeral
                });
            }

            const select = new StringSelectMenuBuilder()
                .setCustomId('clone_select_delete_target')
                .setPlaceholder('Select 1 bot from the container to delete...')
                .setMinValues(1)
                .setMaxValues(1)
                .addOptions(
                    clones.map((b) => {
                        const actDesc =
                            !b.activityType || b.activityType === 'None'
                                ? 'Activity: None'
                                : `Activity: ${b.activityType} - ${b.activityText}`;
                        return new StringSelectMenuOptionBuilder()
                            .setLabel(getDisplayName(b).slice(0, 100))
                            .setDescription(actDesc.slice(0, 100))
                            .setValue(b.id)
                            .setEmoji('🗑️');
                    })
                );

            return interaction.reply({
                content: '🗑️ Select **1 Bot** to delete from this server:',
                components: [new ActionRowBuilder().addComponents(select)],
                flags: MessageFlags.Ephemeral
            });
        }

        // --- CLONE-BOT: SAVE & CONTINUE CHECKLIST (DEPLOY / CREATE / EDIT) ---
        if (id.endsWith(':confirm')) {
            if (!isAdmin(interaction)) return rejectNoAdmin(interaction, emojis);

            // 1. Standalone Deploy Commands Confirm
            if (id.startsWith('clone_apply_deploy_commands:')) {
                const [, botId] = id.split(':');
                const sessionKey = `${interaction.user.id}:deploy:${botId}`;
                const allClones = loadClones();
                const idx = allClones.findIndex((b) => b.id === botId && b.guildId === interaction.guildId);
                if (idx === -1) {
                    return interaction.update({
                        content: `${emojis.red_tick} Bot not found in this server.`,
                        components: []
                    });
                }

                const selectedCommands = getSelectedCommandsFromSession(
                    client,
                    sessionKey,
                    allClones[idx].deployedCommands || ['__ALL__']
                );
                client.tempCmdSelection?.delete(sessionKey);

                await interaction.deferUpdate();

                allClones[idx].deployedCommands = selectedCommands;
                saveClones(allClones);

                const activeClient = activeClones.get(botId);
                const mainClient = getMainClient(client);
                const allAvailable = getAvailableCommandsList(mainClient);
                const isAll = selectedCommands.includes('__ALL__');
                const displayName = getDisplayName(allClones[idx]);

                const statusLines = isAll
                    ? `• **All ${allAvailable.length} commands** from PremierFusion are enabled!`
                    : allAvailable
                          .map((cmd) =>
                              selectedCommands.includes(cmd.name)
                                  ? `• \`/${cmd.name}\` **(Selected)**`
                                  : `• \`/${cmd.name}\` *(Not selected)*`
                          )
                          .join('\n');

                if (!activeClient || !activeClient.user) {
                    return interaction.editReply({
                        content:
                            `⚠️ Command selection saved for **${displayName}**, but the bot is currently offline. Click **🔄 Refresh** to start it.\n\n` +
                            `${statusLines}`,
                        components: []
                    });
                }

                activeClient.cloneConfig = allClones[idx];
                const result = await deployCommandsToClone(
                    allClones[idx],
                    activeClient.user.id,
                    mainClient,
                    interaction.guildId
                );

                if (!result.success) {
                    return interaction.editReply({
                        content: `${emojis.red_tick} Failed to deploy commands for **${displayName}**: \`${result.error}\``,
                        components: []
                    });
                }

                return interaction.editReply({
                    content:
                        `${emojis.green_tick} **Commands Successfully Deployed for ${displayName} (${result.count} commands)!**\n\n` +
                        `${statusLines}`,
                    components: []
                });
            }

            // 2. Create Step 3/4 Confirm -> Open Modal
            if (id.startsWith('clone_select_create_commands:')) {
                const [, chosenStatus, chosenActivity] = id.split(':');
                const sessionKey = `${interaction.user.id}:create`;
                const selectedCommands = getSelectedCommandsFromSession(client, sessionKey, ['__ALL__']);
                client.tempCmdSelection?.delete(sessionKey);

                if (!client.pendingCloneSetup) client.pendingCloneSetup = new Map();
                client.pendingCloneSetup.set(interaction.user.id, selectedCommands);

                const modalTitle =
                    chosenActivity === 'None' ? 'Create Bot (No Status)' : `Create Bot (${chosenActivity})`;

                const modal = new ModalBuilder()
                    .setCustomId(`modal_clone_create:${chosenStatus}:${chosenActivity}`)
                    .setTitle(modalTitle);

                const tokenInput = new TextInputBuilder()
                    .setCustomId('clone_token')
                    .setLabel('Bot Token (from Developer Portal)')
                    .setPlaceholder('Enter your second bot token...')
                    .setStyle(TextInputStyle.Short)
                    .setRequired(true);

                const nameInput = new TextInputBuilder()
                    .setCustomId('clone_nickname')
                    .setLabel('Bot Nickname (Optional, max 32 chars)')
                    .setPlaceholder('Leave empty to use Developer Portal username')
                    .setMaxLength(32)
                    .setStyle(TextInputStyle.Short)
                    .setRequired(false);

                const bioInput = new TextInputBuilder()
                    .setCustomId('clone_bio')
                    .setLabel('Bot Bio / About Me (Max. 400 chars)')
                    .setPlaceholder('Short bot description (auto-synced to profile & Portal)...')
                    .setMaxLength(400)
                    .setStyle(TextInputStyle.Paragraph)
                    .setRequired(false);

                const colorInput = new TextInputBuilder()
                    .setCustomId('clone_accent_color')
                    .setLabel('Custom Accent Color (Hex, e.g. #d8b8ff)')
                    .setPlaceholder('#d8b8ff')
                    .setValue('#d8b8ff')
                    .setMaxLength(7)
                    .setStyle(TextInputStyle.Short)
                    .setRequired(false);

                if (chosenActivity === 'None') {
                    modal.addComponents(
                        new ActionRowBuilder().addComponents(tokenInput),
                        new ActionRowBuilder().addComponents(nameInput),
                        new ActionRowBuilder().addComponents(bioInput),
                        new ActionRowBuilder().addComponents(colorInput)
                    );
                } else if (chosenActivity === 'Streaming') {
                    const activityTextInput = new TextInputBuilder()
                        .setCustomId('clone_activity_text')
                        .setLabel('Activity Name (Streaming)')
                        .setPlaceholder('e.g., Live Coding')
                        .setStyle(TextInputStyle.Short)
                        .setRequired(true);

                    const twitchInput = new TextInputBuilder()
                        .setCustomId('clone_twitch_url')
                        .setLabel('Twitch URL (REQUIRED for Streaming)')
                        .setPlaceholder('https://www.twitch.tv/username')
                        .setStyle(TextInputStyle.Short)
                        .setRequired(true);

                    modal.addComponents(
                        new ActionRowBuilder().addComponents(tokenInput),
                        new ActionRowBuilder().addComponents(nameInput),
                        new ActionRowBuilder().addComponents(activityTextInput),
                        new ActionRowBuilder().addComponents(twitchInput),
                        new ActionRowBuilder().addComponents(colorInput)
                    );
                } else {
                    const activityTextInput = new TextInputBuilder()
                        .setCustomId('clone_activity_text')
                        .setLabel(`Activity Name (${chosenActivity})`)
                        .setPlaceholder('e.g., Managing Server')
                        .setStyle(TextInputStyle.Short)
                        .setRequired(true);

                    modal.addComponents(
                        new ActionRowBuilder().addComponents(tokenInput),
                        new ActionRowBuilder().addComponents(nameInput),
                        new ActionRowBuilder().addComponents(bioInput),
                        new ActionRowBuilder().addComponents(activityTextInput),
                        new ActionRowBuilder().addComponents(colorInput)
                    );
                }

                return interaction.showModal(modal);
            }

            // 3. Edit Step 3/4 Confirm -> Open Edit Modal
            if (id.startsWith('clone_select_edit_commands:')) {
                const [, botId, chosenStatus, chosenActivity] = id.split(':');
                const clones = getClonesByGuild(interaction.guildId);
                const target = clones.find((b) => b.id === botId);
                if (!target) {
                    return interaction.reply({
                        content: `${emojis.red_tick} Bot not found in this server.`,
                        flags: MessageFlags.Ephemeral
                    });
                }

                const sessionKey = `${interaction.user.id}:edit:${botId}`;
                const selectedCommands = getSelectedCommandsFromSession(
                    client,
                    sessionKey,
                    target.deployedCommands || ['__ALL__']
                );
                client.tempCmdSelection?.delete(sessionKey);

                if (!client.pendingCloneEdit) client.pendingCloneEdit = new Map();
                client.pendingCloneEdit.set(interaction.user.id, selectedCommands);

                const modal = new ModalBuilder()
                    .setCustomId(`modal_clone_edit:${botId}:${chosenStatus}:${chosenActivity}`)
                    .setTitle(`Edit ${getDisplayName(target)}`.slice(0, 45));

                const nameInput = new TextInputBuilder()
                    .setCustomId('edit_nickname')
                    .setLabel('New Bot Nickname (Optional, max 32 chars)')
                    .setPlaceholder('Leave empty to use Developer Portal username')
                    .setValue(target.nickname || '')
                    .setMaxLength(32)
                    .setStyle(TextInputStyle.Short)
                    .setRequired(false);

                const bioInput = new TextInputBuilder()
                    .setCustomId('edit_bio')
                    .setLabel('Bot Bio / About Me (Leave empty to clear)')
                    .setValue(target.bio || '')
                    .setMaxLength(400)
                    .setStyle(TextInputStyle.Paragraph)
                    .setRequired(false);

                const colorInput = new TextInputBuilder()
                    .setCustomId('edit_accent_color')
                    .setLabel('Custom Accent Color (Hex)')
                    .setValue(target.accentColor || DEFAULT_ACCENT_COLOR)
                    .setMaxLength(7)
                    .setStyle(TextInputStyle.Short)
                    .setRequired(false);

                if (chosenActivity === 'None') {
                    modal.addComponents(
                        new ActionRowBuilder().addComponents(nameInput),
                        new ActionRowBuilder().addComponents(bioInput),
                        new ActionRowBuilder().addComponents(colorInput)
                    );
                } else if (chosenActivity === 'Streaming') {
                    const activityTextInput = new TextInputBuilder()
                        .setCustomId('edit_activity_text')
                        .setLabel('Activity Name (Streaming)')
                        .setValue(target.activityText || '')
                        .setStyle(TextInputStyle.Short)
                        .setRequired(true);

                    const twitchInput = new TextInputBuilder()
                        .setCustomId('edit_twitch_url')
                        .setLabel('Twitch URL (REQUIRED for Streaming)')
                        .setValue(target.twitchUrl || '')
                        .setPlaceholder('https://www.twitch.tv/username')
                        .setStyle(TextInputStyle.Short)
                        .setRequired(true);

                    modal.addComponents(
                        new ActionRowBuilder().addComponents(nameInput),
                        new ActionRowBuilder().addComponents(activityTextInput),
                        new ActionRowBuilder().addComponents(twitchInput),
                        new ActionRowBuilder().addComponents(bioInput),
                        new ActionRowBuilder().addComponents(colorInput)
                    );
                } else {
                    const activityTextInput = new TextInputBuilder()
                        .setCustomId('edit_activity_text')
                        .setLabel(`Activity Name (${chosenActivity})`)
                        .setValue(target.activityText || '')
                        .setStyle(TextInputStyle.Short)
                        .setRequired(true);

                    modal.addComponents(
                        new ActionRowBuilder().addComponents(nameInput),
                        new ActionRowBuilder().addComponents(bioInput),
                        new ActionRowBuilder().addComponents(activityTextInput),
                        new ActionRowBuilder().addComponents(colorInput)
                    );
                }

                return interaction.showModal(modal);
            }
        }

        // --- SUPPORT SERVER BUTTON (/about) ---
        if (id === 'support_server_btn') {
            return interaction.reply({
                content: 'https://discord.gg/AwYnSzUE9P',
                flags: MessageFlags.Ephemeral
            });
        }

        // --- OPEN TICKET BUTTON ---
        if (id === 'open_ticket') {
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });

            const guild = interaction.guild;
            const user = interaction.user;
            const channelName = `ticket-${user.username.toLowerCase().replace(/[^a-z0-9]/g, '')}`;

            const existingChannel = guild.channels.cache.find((c) => c.name === channelName);
            if (existingChannel) {
                return interaction.editReply({
                    content: `${emojis.red_tick} **Ticket Already Open**: You already have an active ticket channel in ${existingChannel}.`
                });
            }

            try {
                const ticketChannel = await guild.channels.create({
                    name: channelName,
                    type: ChannelType.GuildText,
                    parent: interaction.channel.parentId,
                    permissionOverwrites: [
                        {
                            id: guild.id,
                            deny: [PermissionFlagsBits.ViewChannel]
                        },
                        {
                            id: user.id,
                            allow: [
                                PermissionFlagsBits.ViewChannel,
                                PermissionFlagsBits.SendMessages,
                                PermissionFlagsBits.ReadMessageHistory,
                                PermissionFlagsBits.AttachFiles
                            ]
                        },
                        {
                            id: client.user.id,
                            allow: [
                                PermissionFlagsBits.ViewChannel,
                                PermissionFlagsBits.SendMessages,
                                PermissionFlagsBits.ManageChannels
                            ]
                        }
                    ]
                });

                const ticketEmbed = new EmbedBuilder()
                    .setColor(activeEmbedColor)
                    .setTitle(`${emojis.ticket} Ticket Support - ${user.username}`)
                    .setDescription(`Hello ${user}, thank you for reaching out!\nPlease describe your issue or inquiry in detail below. Our support team will assist you shortly.`)
                    .setTimestamp();

                const closeRow = new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setCustomId('close_ticket')
                        .setLabel('Close Ticket')
                        .setEmoji('🔒')
                        .setStyle(ButtonStyle.Danger)
                );

                await ticketChannel.send({
                    content: `${user}`,
                    embeds: [ticketEmbed],
                    components: [closeRow]
                });

                await interaction.editReply({
                    content: `${emojis.green_tick} **Ticket Created**: Your ticket channel has been created in ${ticketChannel}.`
                });
            } catch (error) {
                console.error('Ticket Creation Error:', error);
                await interaction.editReply({
                    content: `${emojis.red_tick} **Failed to Create Ticket**: Ensure the bot has the \`Manage Channels\` permission.`
                });
            }
            return;
        }

        // --- CLOSE TICKET BUTTON ---
        if (id === 'close_ticket') {
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });

            await interaction.editReply({
                content: '🔒 **Closing Ticket**: This ticket channel will be deleted in 5 seconds...'
            });

            setTimeout(async () => {
                try {
                    await interaction.channel.delete();
                } catch (err) {
                    console.error('Failed to delete channel:', err);
                }
            }, 5000);
            return;
        }

        return;
    }

    // ==========================================
    // 3. STRING SELECT MENU HANDLING (CLONE-BOT)
    // ==========================================
    if (interaction.isStringSelectMenu()) {
        const id = interaction.customId;

        if (id.endsWith(':page1') || id.endsWith(':page2')) {
            if (!isAdmin(interaction)) return rejectNoAdmin(interaction, emojis);

            const parts = id.split(':');
            const page = parts.pop();
            const baseId = parts.join(':');

            let sessionKey = '';
            let defaultList = ['__ALL__'];

            if (baseId.startsWith('clone_apply_deploy_commands:')) {
                const botId = baseId.split(':')[1];
                sessionKey = `${interaction.user.id}:deploy:${botId}`;
                const target = getClonesByGuild(interaction.guildId).find((b) => b.id === botId);
                defaultList = target?.deployedCommands || ['__ALL__'];
            } else if (baseId.startsWith('clone_select_create_commands:')) {
                sessionKey = `${interaction.user.id}:create`;
                defaultList = ['__ALL__'];
            } else if (baseId.startsWith('clone_select_edit_commands:')) {
                const botId = baseId.split(':')[1];
                sessionKey = `${interaction.user.id}:edit:${botId}`;
                const target = getClonesByGuild(interaction.guildId).find((b) => b.id === botId);
                defaultList = target?.deployedCommands || ['__ALL__'];
            }

            if (sessionKey) {
                if (!client.tempCmdSelection) client.tempCmdSelection = new Map();
                if (!client.tempCmdSelection.has(sessionKey)) {
                    const isAll = !Array.isArray(defaultList) || defaultList.includes('__ALL__');
                    client.tempCmdSelection.set(sessionKey, {
                        page1: isAll ? ['__ALL__'] : [...defaultList],
                        page2: isAll ? [] : [...defaultList]
                    });
                }

                const current = client.tempCmdSelection.get(sessionKey);
                const prevPage1 = current.page1 || [];
                const hadAllBefore = prevPage1.includes('__ALL__');
                let newValues = [...interaction.values];

                if (page === 'page1') {
                    const hasAllNow = newValues.includes('__ALL__');
                    if (hasAllNow && newValues.length > 1) {
                        if (hadAllBefore) {
                            newValues = newValues.filter((v) => v !== '__ALL__');
                        } else {
                            newValues = ['__ALL__'];
                            current.page2 = [];
                        }
                    }
                    current.page1 = newValues;
                } else if (page === 'page2') {
                    current.page2 = newValues;
                    if (newValues.length > 0 && hadAllBefore) {
                        current.page1 = prevPage1.filter((v) => v !== '__ALL__');
                    }
                }

                const mainClient = getMainClient(client);
                const availableCommands = getAvailableCommandsList(mainClient);
                const activeList = current.page1.includes('__ALL__')
                    ? ['__ALL__']
                    : [...new Set([...current.page1, ...current.page2])];

                const updatedRows = buildCommandChecklistRows(baseId, availableCommands, activeList);
                return interaction.update({ components: updatedRows });
            }

            return interaction.deferUpdate();
        }

        // --- STANDALONE DEPLOY COMMANDS: Select Bot -> Show Multi-Page Checklist ---
        if (id === 'clone_select_deploy_bot') {
            if (!isAdmin(interaction)) return rejectNoAdmin(interaction, emojis);
            const botId = interaction.values[0];

            const clones = getClonesByGuild(interaction.guildId);
            const target = clones.find((b) => b.id === botId);
            if (!target) {
                return interaction.update({
                    content: `${emojis.red_tick} Bot not found in this server.`,
                    components: []
                });
            }

            const mainClient = getMainClient(client);
            const availableCommands = getAvailableCommandsList(mainClient);
            if (availableCommands.length === 0) {
                return interaction.update({
                    content: `${emojis.red_tick} No slash commands are available to deploy.`,
                    components: []
                });
            }

            const rows = buildCommandChecklistRows(
                `clone_apply_deploy_commands:${botId}`,
                availableCommands,
                target.deployedCommands
            );

            return interaction.update({
                content:
                    `🚀 **Select Slash Commands for ${getDisplayName(target)} (${availableCommands.length} total commands):**\n` +
                    `• Keep **✅ Select All Commands** checked to deploy **everything**, OR uncheck it and pick specific commands from Page 1 / Page 2.\n` +
                    `• Click **✅ Save & Continue** when finished.`,
                components: rows
            });
        }

        // Create Step 2/4: Choose Status Indicator -> Choose Activity Type
        if (id === 'clone_select_create_status') {
            if (!isAdmin(interaction)) return rejectNoAdmin(interaction, emojis);

            const chosenStatus = interaction.values[0];
            const select = new StringSelectMenuBuilder()
                .setCustomId(`clone_select_create_activity:${chosenStatus}`)
                .setPlaceholder('Select Activity Status type...')
                .addOptions(
                    new StringSelectMenuOptionBuilder()
                        .setLabel('None (No Status)')
                        .setDescription('Do not display any Rich Presence or Custom Status')
                        .setValue('None')
                        .setEmoji('🚫'),
                    new StringSelectMenuOptionBuilder().setLabel('Playing').setValue('Playing').setEmoji('🎮'),
                    new StringSelectMenuOptionBuilder().setLabel('Listening').setValue('Listening').setEmoji('🎧'),
                    new StringSelectMenuOptionBuilder().setLabel('Watching').setValue('Watching').setEmoji('👀'),
                    new StringSelectMenuOptionBuilder().setLabel('Streaming (Twitch Link Required)').setValue('Streaming').setEmoji('🟣'),
                    new StringSelectMenuOptionBuilder().setLabel('Custom Status').setValue('Custom').setEmoji('💬')
                );

            return interaction.update({
                content: '🎭 **Step 2/4:** Choose the **Activity Status** type for your new cloned bot:',
                components: [new ActionRowBuilder().addComponents(select)]
            });
        }

        // Create Step 3/4: Choose Activity -> Select Slash Commands Checklist
        if (id.startsWith('clone_select_create_activity:')) {
            if (!isAdmin(interaction)) return rejectNoAdmin(interaction, emojis);

            const chosenStatus = id.split(':')[1];
            const chosenActivity = interaction.values[0];
            const mainClient = getMainClient(client);
            const availableCommands = getAvailableCommandsList(mainClient);

            const rows = buildCommandChecklistRows(
                `clone_select_create_commands:${chosenStatus}:${chosenActivity}`,
                availableCommands,
                ['__ALL__']
            );

            return interaction.update({
                content:
                    `🚀 **Step 3/4:** Choose **Slash Commands** to deploy (${availableCommands.length} total commands):\n` +
                    '• Keep **✅ Select All Commands** checked for all commands, or customize Page 1 / Page 2, then click **✅ Save & Continue**.',
                components: rows
            });
        }

        // Edit Step 1/4: Choose Target Bot -> Choose New Status Indicator
        if (id === 'clone_select_edit_target') {
            if (!isAdmin(interaction)) return rejectNoAdmin(interaction, emojis);
            const botId = interaction.values[0];

            const statusSelect = new StringSelectMenuBuilder()
                .setCustomId(`clone_select_edit_status:${botId}`)
                .setPlaceholder('Select new Status Indicator...')
                .addOptions(
                    new StringSelectMenuOptionBuilder()
                        .setLabel('Online')
                        .setDescription('Active green status indicator')
                        .setValue('online')
                        .setEmoji('🟢'),
                    new StringSelectMenuOptionBuilder()
                        .setLabel('Idle')
                        .setDescription('Yellow crescent moon indicator')
                        .setValue('idle')
                        .setEmoji('🌙'),
                    new StringSelectMenuOptionBuilder()
                        .setLabel('Do Not Disturb')
                        .setDescription('Red status indicator')
                        .setValue('dnd')
                        .setEmoji('⛔'),
                    new StringSelectMenuOptionBuilder()
                        .setLabel('Invisible (Appear Offline)')
                        .setDescription('Appears offline while staying active and responsive')
                        .setValue('invisible')
                        .setEmoji('👻')
                );

            return interaction.update({
                content: '🔘 **Edit Step 1/4:** Choose the new **Status Indicator** for this bot:',
                components: [new ActionRowBuilder().addComponents(statusSelect)]
            });
        }

        // Edit Step 2/4: Choose New Activity Type
        if (id.startsWith('clone_select_edit_status:')) {
            if (!isAdmin(interaction)) return rejectNoAdmin(interaction, emojis);
            const [, botId] = id.split(':');
            const chosenStatus = interaction.values[0];

            const select = new StringSelectMenuBuilder()
                .setCustomId(`clone_select_edit_activity:${botId}:${chosenStatus}`)
                .setPlaceholder('Select new Activity Status type...')
                .addOptions(
                    new StringSelectMenuOptionBuilder()
                        .setLabel('None (No Status)')
                        .setDescription('Remove Rich Presence or Custom Status')
                        .setValue('None')
                        .setEmoji('🚫'),
                    new StringSelectMenuOptionBuilder().setLabel('Playing').setValue('Playing').setEmoji('🎮'),
                    new StringSelectMenuOptionBuilder().setLabel('Listening').setValue('Listening').setEmoji('🎧'),
                    new StringSelectMenuOptionBuilder().setLabel('Watching').setValue('Watching').setEmoji('👀'),
                    new StringSelectMenuOptionBuilder().setLabel('Streaming (Twitch Link Required)').setValue('Streaming').setEmoji('🟣'),
                    new StringSelectMenuOptionBuilder().setLabel('Custom Status').setValue('Custom').setEmoji('💬')
                );

            return interaction.update({
                content: '🎭 **Edit Step 2/4:** Choose the new **Activity Status** type for this bot:',
                components: [new ActionRowBuilder().addComponents(select)]
            });
        }

        // Edit Step 3/4: Edit Slash Commands Checklist
        if (id.startsWith('clone_select_edit_activity:')) {
            if (!isAdmin(interaction)) return rejectNoAdmin(interaction, emojis);
            const [, botId, chosenStatus] = id.split(':');
            const chosenActivity = interaction.values[0];

            const clones = getClonesByGuild(interaction.guildId);
            const target = clones.find((b) => b.id === botId);
            if (!target) {
                return interaction.update({
                    content: `${emojis.red_tick} Bot not found in this server.`,
                    components: []
                });
            }

            const mainClient = getMainClient(client);
            const availableCommands = getAvailableCommandsList(mainClient);

            const rows = buildCommandChecklistRows(
                `clone_select_edit_commands:${botId}:${chosenStatus}:${chosenActivity}`,
                availableCommands,
                target.deployedCommands
            );

            return interaction.update({
                content:
                    `🚀 **Edit Step 3/4:** Adjust **Slash Commands** for **${getDisplayName(target)}** (${availableCommands.length} total commands):\n` +
                    '• Modify Page 1 / Page 2 if needed, then click **✅ Save & Continue** to edit profile details.',
                components: rows
            });
        }

        // Delete 1 Selected Bot from this server
        if (id === 'clone_select_delete_target') {
            if (!isAdmin(interaction)) return rejectNoAdmin(interaction, emojis);

            const targetId = interaction.values[0];
            const allClones = loadClones();
            const targetBot = allClones.find((b) => b.id === targetId && b.guildId === interaction.guildId);

            if (!targetBot) {
                return interaction.reply({
                    content: `${emojis.red_tick} Bot not found in this server.`,
                    flags: MessageFlags.Ephemeral
                });
            }

            await stopCloneInstance(targetId);
            const updatedAll = allClones.filter((b) => b.id !== targetId);
            saveClones(updatedAll);

            const remainingInGuild = updatedAll.filter((b) => b.guildId === interaction.guildId).length;

            return interaction.update({
                content: `🗑️ Bot **${getDisplayName(targetBot)}** has been deleted and shut down. (Remaining in this server: \`${remainingInGuild}/${MAX_CLONES} Bots\`)`,
                components: []
            });
        }

        return;
    }

    // ==========================================
    // 4. MODAL SUBMIT HANDLING
    // ==========================================
    if (interaction.isModalSubmit()) {
        // --- MODAL CLONE-BOT: CREATE ---
        if (interaction.customId.startsWith('modal_clone_create:')) {
            if (!isAdmin(interaction)) return rejectNoAdmin(interaction, emojis);

            const [, chosenStatus, chosenActivity] = interaction.customId.split(':');
            const selectedCommands = client.pendingCloneSetup?.get(interaction.user.id);
            client.pendingCloneSetup?.delete(interaction.user.id);

            const token = interaction.fields.getTextInputValue('clone_token').trim();
            const nickname = interaction.fields.getTextInputValue('clone_nickname').trim() || null;
            let accentColor = interaction.fields.getTextInputValue('clone_accent_color').trim() || DEFAULT_ACCENT_COLOR;
            if (!accentColor.startsWith('#')) accentColor = `#${accentColor}`;

            if (!/^#[0-9A-Fa-f]{6}$/.test(accentColor)) {
                return interaction.reply({
                    content: `${emojis.red_tick} Invalid accent color format. Use a valid Hex code like \`#d8b8ff\`.`,
                    flags: MessageFlags.Ephemeral
                });
            }

            let activityText = '';
            let twitchUrl = '';
            let bio = '';

            if (chosenActivity === 'None') {
                bio = interaction.fields.getTextInputValue('clone_bio').trim();
            } else if (chosenActivity === 'Streaming') {
                activityText = interaction.fields.getTextInputValue('clone_activity_text').trim();
                twitchUrl = interaction.fields.getTextInputValue('clone_twitch_url').trim();
                const isTwitch = /^https?:\/\/(www\.)?twitch\.tv\/[a-zA-Z0-9_]{2,25}\/?$/i.test(twitchUrl);
                if (!isTwitch) {
                    return interaction.reply({
                        content: `${emojis.red_tick} **Streaming** activity requires a valid Twitch URL (\`https://www.twitch.tv/username\`).`,
                        flags: MessageFlags.Ephemeral
                    });
                }
            } else {
                activityText = interaction.fields.getTextInputValue('clone_activity_text').trim();
                bio = interaction.fields.getTextInputValue('clone_bio').trim();
            }

            const guildClones = getClonesByGuild(interaction.guildId);
            if (guildClones.length >= MAX_CLONES) {
                return interaction.reply({
                    content: `${emojis.red_tick} Maximum capacity of **${MAX_CLONES} Bots** reached in this server.`,
                    flags: MessageFlags.Ephemeral
                });
            }

            await interaction.deferReply({ flags: MessageFlags.Ephemeral });

            const mainClient = getMainClient(client);
            const finalCommands = Array.isArray(selectedCommands) ? selectedCommands : ['__ALL__'];

            const newBot = {
                id: `clone_${Date.now()}`,
                guildId: interaction.guildId,
                token,
                nickname,
                username: '',
                bio,
                status: chosenStatus || 'online',
                activityType: chosenActivity,
                activityText,
                twitchUrl,
                deployedCommands: finalCommands,
                accentColor: accentColor.toUpperCase(),
                avatarUrl: '',
                bannerUrl: ''
            };

            try {
                const cloneClient = await startCloneInstance(newBot, mainClient, interaction.guildId);
                newBot.username = cloneClient?.user?.username || '';

                const allClones = loadClones();
                allClones.push(newBot);
                saveClones(allClones);

                const statusTextMap = {
                    online: '🟢 Online',
                    idle: '🌙 Idle',
                    dnd: '⛔ Do Not Disturb',
                    invisible: '👻 Invisible (Appear Offline)'
                };

                const activitySummary =
                    chosenActivity === 'None'
                        ? '_None (No Status)_'
                        : `${newBot.activityType} — \`${newBot.activityText}\``;

                const cmdSummary = finalCommands.includes('__ALL__')
                    ? '_All Commands Active_'
                    : finalCommands.length === 0
                    ? '_No commands selected_'
                    : finalCommands.map((c) => `\`/${c}\``).join(', ');

                const displayNick = newBot.nickname
                    ? newBot.nickname
                    : `${newBot.username || 'Default Username'} *(Default)*`;

                return interaction.editReply({
                    content:
                        `${emojis.green_tick} **Cloned Bot Successfully Created & Active!**\n` +
                        `• **Nickname:** ${displayNick}\n` +
                        `• **Indicator:** ${statusTextMap[newBot.status] || '🟢 Online'}\n` +
                        `• **Deployed Commands:** ${cmdSummary}\n` +
                        `• **Bio:** ${newBot.bio || '-'}\n` +
                        `• **Activity:** ${activitySummary}\n` +
                        `• **Accent Color:** \`${newBot.accentColor}\`\n` +
                        `• Click **🔄 Refresh** on the main panel to update the container view.`
                });
            } catch (err) {
                return interaction.editReply({
                    content: `${emojis.red_tick} **Failed to log in cloned bot:** Ensure the Token is valid and Privileged Gateway Intents are enabled.\nDetails: \`${err.message}\``
                });
            }
        }

        // --- MODAL CLONE-BOT: EDIT ---
        if (interaction.customId.startsWith('modal_clone_edit:')) {
            if (!isAdmin(interaction)) return rejectNoAdmin(interaction, emojis);

            const [, botId, chosenStatus, chosenActivity] = interaction.customId.split(':');
            const selectedCommands = client.pendingCloneEdit?.get(interaction.user.id);
            client.pendingCloneEdit?.delete(interaction.user.id);

            const nickname = interaction.fields.getTextInputValue('edit_nickname').trim() || null;
            const bio = interaction.fields.getTextInputValue('edit_bio').trim();
            let accentColor = interaction.fields.getTextInputValue('edit_accent_color').trim() || DEFAULT_ACCENT_COLOR;
            if (!accentColor.startsWith('#')) accentColor = `#${accentColor}`;

            if (!/^#[0-9A-Fa-f]{6}$/.test(accentColor)) {
                return interaction.reply({
                    content: `${emojis.red_tick} Invalid accent color format (e.g., \`#d8b8ff\`).`,
                    flags: MessageFlags.Ephemeral
                });
            }

            let activityText = '';
            let twitchUrl = '';

            if (chosenActivity !== 'None') {
                activityText = interaction.fields.getTextInputValue('edit_activity_text').trim();
            }

            if (chosenActivity === 'Streaming') {
                twitchUrl = interaction.fields.getTextInputValue('edit_twitch_url').trim();
                const isTwitch = /^https?:\/\/(www\.)?twitch\.tv\/[a-zA-Z0-9_]{2,25}\/?$/i.test(twitchUrl);
                if (!isTwitch) {
                    return interaction.reply({
                        content: `${emojis.red_tick} **Streaming** activity requires a valid Twitch URL.`,
                        flags: MessageFlags.Ephemeral
                    });
                }
            }

            const allClones = loadClones();
            const idx = allClones.findIndex((b) => b.id === botId && b.guildId === interaction.guildId);
            if (idx === -1) {
                return interaction.reply({
                    content: `${emojis.red_tick} Bot not found in this server.`,
                    flags: MessageFlags.Ephemeral
                });
            }

            await interaction.deferReply({ flags: MessageFlags.Ephemeral });

            const updatedCommands = Array.isArray(selectedCommands)
                ? selectedCommands
                : allClones[idx].deployedCommands;

            const activeClient = activeClones.get(botId);
            const mainClient = getMainClient(client);

            allClones[idx] = {
                ...allClones[idx],
                nickname,
                username: activeClient?.user?.username || allClones[idx].username || '',
                bio,
                status: chosenStatus || 'online',
                activityType: chosenActivity,
                activityText,
                twitchUrl,
                deployedCommands: updatedCommands,
                accentColor: accentColor.toUpperCase()
            };
            saveClones(allClones);

            if (activeClient && activeClient.user) {
                activeClient.cloneConfig = allClones[idx];
                await syncCloneProfile(activeClient, allClones[idx], interaction.guildId);
                await deployCommandsToClone(
                    allClones[idx],
                    activeClient.user.id,
                    mainClient,
                    interaction.guildId
                );
            } else {
                await startCloneInstance(allClones[idx], mainClient, interaction.guildId).catch(() => {});
            }

            const displayName = getDisplayName(allClones[idx]);

            return interaction.editReply({
                content: `${emojis.green_tick} Profile, Indicator, Activity, and **Deploy Commands** selection for **${displayName}** have been updated & applied! Click **🔄 Refresh** on the panel to see the changes.`
            });
        }
    }
}

module.exports = {
    name: 'interactionCreate',
    handleInteraction,
    async execute(interaction, client) {
        await handleInteraction(interaction, client);
    }
};