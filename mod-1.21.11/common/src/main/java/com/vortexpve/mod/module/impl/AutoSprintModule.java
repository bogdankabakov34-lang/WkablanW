package com.vortexpve.mod.module.impl;

import com.vortexpve.mod.module.Category;
import com.vortexpve.mod.module.PvEModule;
import net.minecraft.client.Minecraft;

public class AutoSprintModule extends PvEModule {
    public AutoSprintModule() {
        super("auto_sprint", "AutoSprint", "Автоматически включает бег при движении вперёд", Category.SURVIVAL);
    }

    @Override
    public void onTick(Minecraft mc) {
        if (mc.player == null || mc.options == null) return;
        if (mc.options.keyUp.isDown() && !mc.player.isShiftKeyDown() && !mc.player.isUsingItem()) {
            if (mc.player.getFoodData() == null || mc.player.getFoodData().getFoodLevel() > 6) {
                mc.player.setSprinting(true);
            }
        }
    }
}
