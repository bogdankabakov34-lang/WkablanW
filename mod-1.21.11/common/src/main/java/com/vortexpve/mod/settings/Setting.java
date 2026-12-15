package com.vortexpve.mod.settings;

public abstract class Setting {
    private final String key;
    private final String name;
    private final String description;

    protected Setting(String key, String name, String description) {
        this.key = key;
        this.name = name;
        this.description = description;
    }

    public String getKey() {
        return key;
    }

    public String getName() {
        return name;
    }

    public String getDescription() {
        return description;
    }

    public abstract String serialize();

    public abstract void deserialize(String raw);
}
