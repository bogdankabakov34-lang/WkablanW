package com.vortexpve.mod.module.impl;

import com.vortexpve.mod.module.Category;
import com.vortexpve.mod.module.PvEModule;
import net.minecraft.client.Minecraft;
import net.minecraft.world.phys.HitResult;

public class AutoCritModule extends PvEModule {
    public AutoCritModule() {
        super("auto_crit", "AutoCrit", "Автоматически подпрыгивает в момент атаки моба для критических ударов 1.5x", Category.COMBAT);
    }

    @Override
    public void onTick(Minecraft mc) {
        if (mc.player == null || mc.options == null || mc.screen != null) return;
        if (mc.options.keyAttack.isDown()
                && mc.hitResult != null
                && mc.hitResult.getType() == HitResult.Type.ENTITY
                && mc.player.onGround()
                && !mc.player.isInWater()) {
            mc.player.jumpFromGround();
        }
    }
}
