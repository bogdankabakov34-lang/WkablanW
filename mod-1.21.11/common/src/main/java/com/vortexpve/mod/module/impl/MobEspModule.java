package com.vortexpve.mod.module.impl;

import com.vortexpve.mod.module.Category;
import com.vortexpve.mod.module.PvEModule;
import com.vortexpve.mod.settings.BoolSetting;
import com.vortexpve.mod.settings.DoubleSetting;
import com.vortexpve.mod.util.PlayerUtil;
import net.minecraft.client.Minecraft;
import net.minecraft.world.entity.Entity;

public class MobEspModule extends PvEModule {
    private final DoubleSetting radius = addDouble("radius", "Дистанция", "Дальность подсветки враждебных мобов", 40, 12, 64, 4);
    private final BoolSetting glow3d = addBool("glow3d", "3D Свечение", "Подсвечивать враждебных мобов контуром сквозь стены", true);
    private int nearbyMobs = 0;

    public MobEspModule() {
        super("mob_esp", "MobESP", "Подсвечивает враждебных мобов 3D-свечением сквозь стены и отображает их число", Category.RENDER);
    }

    @Override
    public String getStatusTag() {
        return nearbyMobs > 0 ? nearbyMobs + " мобов" : "";
    }

    @Override
    protected void onDisable(Minecraft mc) {
        nearbyMobs = 0;
        if (mc == null || mc.level == null) return;
        for (Entity e : mc.level.entitiesForRendering()) {
            if (PlayerUtil.isHostileMob(e)) {
                PlayerUtil.setClientGlowing(e, false);
            }
        }
    }

    @Override
    public void onTick(Minecraft mc) {
        if (mc.player == null || mc.level == null) return;
        int count = 0;
        double maxR = radius.get();
        for (Entity e : mc.level.entitiesForRendering()) {
            if (PlayerUtil.isHostileMob(e)) {
                boolean inRange = e.distanceTo(mc.player) <= maxR;
                if (inRange) count++;
                if (glow3d.get()) {
                    PlayerUtil.setClientGlowing(e, inRange);
                }
            }
        }
        nearbyMobs = count;
    }
}
