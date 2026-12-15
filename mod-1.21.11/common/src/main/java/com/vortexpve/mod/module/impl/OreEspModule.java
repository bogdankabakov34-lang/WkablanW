package com.vortexpve.mod.module.impl;

import com.vortexpve.mod.module.Category;
import com.vortexpve.mod.module.PvEModule;
import com.vortexpve.mod.radar.OreRadarScanner;
import com.vortexpve.mod.settings.BoolSetting;
import com.vortexpve.mod.settings.DoubleSetting;
import net.minecraft.client.Minecraft;

public class OreEspModule extends PvEModule {
    public final DoubleSetting radius = addDouble("radius", "Радиус скана", "Дальность поиска руд вокруг игрока (в блоках)", 18, 8, 28, 2);
    public final BoolSetting precious = addBool("precious", "Алмазы / Незерит", "Показывать алмазы, древние обломки и изумруды", true);
    public final BoolSetting common = addBool("common", "Железо / Золото", "Показывать золото, железо, редстоун и лазурит", true);
    public final BoolSetting chests = addBool("chests", "Сундуки / Спавнеры", "Показывать сундуки, бочки и спавнеры мобов", true);
    public final BoolSetting showMinimap = addBool("minimap", "2D Радар на HUD", "Отрисовывать живой 2D радар руд в углу экрана", true);

    public OreEspModule() {
        super("ore_esp", "OreESP & Радар", "Сканирует реальные чанки мира: показывает 2D радар руд/сундуков/спавнеров и компас до ближайшей алмазной руды", Category.RENDER);
    }

    @Override
    public String getStatusTag() {
        int c = OreRadarScanner.getOres().size();
        return c > 0 ? c + " руд" : radius.getInt() + "м";
    }

    @Override
    protected void onDisable(Minecraft mc) {
        OreRadarScanner.clear();
    }

    @Override
    public void onTick(Minecraft mc) {
        OreRadarScanner.scan(mc, radius.getInt(), precious.get(), common.get(), chests.get(), true);
    }
}
