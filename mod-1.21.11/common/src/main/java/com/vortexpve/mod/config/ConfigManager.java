package com.vortexpve.mod.config;

import com.vortexpve.mod.module.ModuleManager;
import com.vortexpve.mod.module.PvEModule;
import com.vortexpve.mod.settings.Setting;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.nio.charset.StandardCharsets;
import java.util.Properties;

public final class ConfigManager {
    private final File configFile;

    public ConfigManager(File gameDir) {
        File cfgDir = new File(gameDir != null ? gameDir : new File("."), "config");
        this.configFile = new File(cfgDir, "vortexpve.properties");
    }

    public File getConfigFile() {
        return configFile;
    }

    public void save(ModuleManager manager) {
        try {
            File parent = configFile.getParentFile();
            if (parent != null && !parent.exists()) {
                parent.mkdirs();
            }
            Properties props = new Properties();
            for (PvEModule m : manager.getAll()) {
                props.setProperty("mod." + m.getId() + ".enabled", Boolean.toString(m.isEnabled()));
                props.setProperty("mod." + m.getId() + ".key", Integer.toString(m.getKeyCode()));
                for (Setting s : m.getSettings()) {
                    props.setProperty("mod." + m.getId() + ".set." + s.getKey(), s.serialize());
                }
            }
            try (OutputStreamWriter writer = new OutputStreamWriter(new FileOutputStream(configFile), StandardCharsets.UTF_8)) {
                props.store(writer, "VortexPvE 1.21.11 Mod Configuration");
            }
        } catch (Throwable ignored) {}
    }

    public void load(ModuleManager manager) {
        if (!configFile.exists()) return;
        try {
            Properties props = new Properties();
            try (InputStreamReader reader = new InputStreamReader(new FileInputStream(configFile), StandardCharsets.UTF_8)) {
                props.load(reader);
            }
            for (PvEModule m : manager.getAll()) {
                String en = props.getProperty("mod." + m.getId() + ".enabled");
                if (en != null) {
                    m.setEnabledSilent(Boolean.parseBoolean(en.trim()));
                }
                String key = props.getProperty("mod." + m.getId() + ".key");
                if (key != null) {
                    try {
                        m.setKeyCode(Integer.parseInt(key.trim()));
                    } catch (NumberFormatException ignored) {}
                }
                for (Setting s : m.getSettings()) {
                    String sv = props.getProperty("mod." + m.getId() + ".set." + s.getKey());
                    if (sv != null) {
                        s.deserialize(sv);
                    }
                }
            }
        } catch (Throwable ignored) {}
    }
}
