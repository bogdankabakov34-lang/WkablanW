package com.vortexpve.mod.module.impl;

import com.vortexpve.mod.module.Category;
import com.vortexpve.mod.module.PvEModule;
import com.vortexpve.mod.settings.BoolSetting;
import com.vortexpve.mod.settings.ModeSetting;

public class HudOverlayModule extends PvEModule {
    public final ModeSetting style = addMode("style", "Стиль HUD", "Формат отображения на экране (удобно для съёмки видео)", 0, "Полный", "Компактный");
    public final BoolSetting showArrayList = addBool("arrayList", "Список модулей", "Показывать активные модули справа сверху", true);
    public final BoolSetting showStats = addBool("stats", "Счётчик фарма", "Показывать статистику мобов, руд, урожая и рыбы", true);
    public final BoolSetting showCoords = addBool("coords", "FPS и XYZ", "Показывать координаты и FPS в логотипе", true);

    public HudOverlayModule() {
        super("hud_overlay", "Vortex HUD", "Красивый неоновый оверлей поверх игры: логотип, координаты, активные модули и счётчик фарма", Category.RENDER);
        setEnabledSilent(true); // Enabled by default so user immediately sees VortexPvE loaded!
    }

    @Override
    public String getStatusTag() {
        return style.get();
    }
}
