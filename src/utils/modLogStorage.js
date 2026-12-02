const fs = require('fs');
const path = require('path');

const dataDir = path.join(__dirname, '../../data');
const filePath = path.join(dataDir, 'modlogs.json');

function ensureFile() {
    if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
    }
    if (!fs.existsSync(filePath)) {
        fs.writeFileSync(filePath, JSON.stringify({}, null, 2));
    }
}

function readData() {
    ensureFile();
    try {
        return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch {
        return {};
    }
}

function writeData(data) {
    ensureFile();
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

function getGuildConfig(guildId) {
    const data = readData();
    return data[guildId] || {
        enabled: false,
        channelId: null,
        caseCount: 0
    };
}

function setModLogChannel(guildId, channelId) {
    const data = readData();
    const current = data[guildId] || { caseCount: 0 };
    data[guildId] = {
        enabled: true,
        channelId: channelId,
        caseCount: current.caseCount || 0
    };
    writeData(data);
    return data[guildId];
}

function disableModLog(guildId) {
    const data = readData();
    data[guildId] = {
        enabled: false,
        channelId: null,
        caseCount: 0
    };
    writeData(data);
    return data[guildId];
}

function resetCases(guildId) {
    const data = readData();
    const current = data[guildId] || { enabled: false, channelId: null, caseCount: 0 };
    data[guildId] = {
        enabled: current.enabled,
        channelId: current.channelId,
        caseCount: 0
    };
    writeData(data);
    return data[guildId];
}

function incrementCase(guildId) {
    const data = readData();
    if (!data[guildId]) {
        data[guildId] = { enabled: false, channelId: null, caseCount: 0 };
    }
    data[guildId].caseCount += 1;
    writeData(data);
    return data[guildId].caseCount;
}

module.exports = {
    getGuildConfig,
    setModLogChannel,
    disableModLog,
    resetCases,
    incrementCase
};