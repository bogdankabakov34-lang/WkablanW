package com.vortexpve.mod.settings;

public class BoolSetting extends Setting {
    private boolean value;

    public BoolSetting(String key, String name, String description, boolean defaultValue) {
        super(key, name, description);
        this.value = defaultValue;
    }

    public boolean get() {
        return value;
    }

    public void set(boolean value) {
        this.value = value;
    }

    public void toggle() {
        this.value = !this.value;
    }

    @Override
    public String serialize() {
        return Boolean.toString(value);
    }

    @Override
    public void deserialize(String raw) {
        if (raw != null) {
            this.value = Boolean.parseBoolean(raw.trim());
        }
    }
}
