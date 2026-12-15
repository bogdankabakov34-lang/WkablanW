package com.vortexpve.mod.settings;

import java.util.Arrays;
import java.util.List;

public class ModeSetting extends Setting {
    private final List<String> modes;
    private int index;

    public ModeSetting(String key, String name, String description, int defaultIndex, String... modes) {
        super(key, name, description);
        this.modes = Arrays.asList(modes);
        this.index = Math.max(0, Math.min(defaultIndex, this.modes.size() - 1));
    }

    public String get() {
        return modes.get(index);
    }

    public int getIndex() {
        return index;
    }

    public boolean is(String mode) {
        return get().equalsIgnoreCase(mode);
    }

    public void next() {
        index = (index + 1) % modes.size();
    }

    public void setIndex(int idx) {
        if (idx >= 0 && idx < modes.size()) {
            this.index = idx;
        }
    }

    @Override
    public String serialize() {
        return Integer.toString(index);
    }

    @Override
    public void deserialize(String raw) {
        if (raw == null) return;
        try {
            setIndex(Integer.parseInt(raw.trim()));
        } catch (NumberFormatException ignored) {}
    }
}
