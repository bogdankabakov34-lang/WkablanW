package com.vortexpve.mod.module;

public enum Category {
    COMBAT("Бой", 0xFFFF5E7E),
    SURVIVAL("Выживание", 0xFF34D399),
    MINING("Добыча & Стройка", 0xFF38BDF8),
    FARMING("Ферма", 0xFFFBBF24),
    RENDER("Визуалы & HUD", 0xFFA855F7);

    private final String title;
    private final int accentColor;

    Category(String title, int accentColor) {
        this.title = title;
        this.accentColor = accentColor;
    }

    public String getTitle() {
        return title;
    }

    public int getAccentColor() {
        return accentColor;
    }
}
