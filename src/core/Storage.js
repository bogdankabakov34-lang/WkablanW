'use strict';

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

const DEFAULT_CONFIG = {
  savedServers: [
    { id: 'srv_local', name: 'Локальный сервер', host: 'localhost', port: 25565, version: 'auto' }
  ],
  lastAccount: {
    host: 'localhost',
    port: 25565,
    username: 'VortexFarmer',
    version: 'auto',
    auth: 'offline'
  }
};

function loadConfig(customFile) {
  const file = customFile || CONFIG_FILE;
  try {
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      return {
        savedServers: Array.isArray(parsed.savedServers) ? parsed.savedServers : [...DEFAULT_CONFIG.savedServers],
        lastAccount: { ...DEFAULT_CONFIG.lastAccount, ...(parsed.lastAccount || {}) }
      };
    }
  } catch {
    // fallback to defaults
  }
  return {
    savedServers: [...DEFAULT_CONFIG.savedServers],
    lastAccount: { ...DEFAULT_CONFIG.lastAccount }
  };
}

function saveConfig(data, customFile) {
  const file = customFile || CONFIG_FILE;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
}

module.exports = { loadConfig, saveConfig, DEFAULT_CONFIG };
