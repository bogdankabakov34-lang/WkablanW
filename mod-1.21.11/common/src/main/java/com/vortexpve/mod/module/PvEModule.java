package com.vortexpve.mod.module;

import com.vortexpve.mod.settings.BoolSetting;
import com.vortexpve.mod.settings.DoubleSetting;
import com.vortexpve.mod.settings.ModeSetting;
import com.vortexpve.mod.settings.Setting;
import net.minecraft.client.Minecraft;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public abstract class PvEModule {
    private final String id;
    private final String name;
    private final String description;
    private final Category category;
    private final List<Setting> settings = new ArrayList<>();

    private boolean enabled;
    private boolean expanded;
    private int keyCode = -1;

    protected PvEModule(String id, String name, String description, Category category) {
        this.id = id;
        this.name = name;
        this.description = description;
        this.category = category;
    }

    protected BoolSetting addBool(String key, String label, String desc, boolean def) {
        BoolSetting s = new BoolSetting(key, label, desc, def);
        settings.add(s);
        return s;
    }

    protected DoubleSetting addDouble(String key, String label, String desc, double def, double min, double max, double step) {
        DoubleSetting s = new DoubleSetting(key, label, desc, def, min, max, step);
        settings.add(s);
        return s;
    }

    protected ModeSetting addMode(String key, String label, String desc, int defIdx, String... modes) {
        ModeSetting s = new ModeSetting(key, label, desc, defIdx, modes);
        settings.add(s);
        return s;
    }

    public String getId() {
        return id;
    }

    public String getName() {
        return name;
    }

    public String getDescription() {
        return description;
    }

    public Category getCategory() {
        return category;
    }

    public List<Setting> getSettings() {
        return Collections.unmodifiableList(settings);
    }

    public boolean isEnabled() {
        return enabled;
    }

    public void setEnabled(boolean state, Minecraft mc) {
        if (this.enabled == state) return;
        this.enabled = state;
        try {
            if (state) {
                onEnable(mc);
            } else {
                onDisable(mc);
            }
        } catch (Throwable ignored) {}
    }

    public void setEnabledSilent(boolean state) {
        this.enabled = state;
    }

    public void toggle(Minecraft mc) {
        setEnabled(!this.enabled, mc);
    }

    public boolean isExpanded() {
        return expanded;
    }

    public void setExpanded(boolean expanded) {
        this.expanded = expanded;
    }

    public void toggleExpanded() {
        this.expanded = !this.expanded;
    }

    public int getKeyCode() {
        return keyCode;
    }

    public void setKeyCode(int keyCode) {
        this.keyCode = keyCode;
    }

    public String getStatusTag() {
        return "";
    }

    protected void onEnable(Minecraft mc) {}

    protected void onDisable(Minecraft mc) {}

    public void onTick(Minecraft mc) {}
}
