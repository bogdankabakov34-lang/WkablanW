package com.vortexpve.mod.module.impl;

import com.vortexpve.mod.module.Category;
import com.vortexpve.mod.module.PvEModule;
import com.vortexpve.mod.util.PlayerUtil;
import net.minecraft.client.Minecraft;
import net.minecraft.world.phys.HitResult;

public class AutoWeaponModule extends PvEModule {
    public AutoWeaponModule() {
        super("auto_weapon", "AutoWeapon", "Автоматически выбирает лучший меч/топор из хотбара при атаке моба", Category.COMBAT);
    }

    @Override
    public void onTick(Minecraft mc) {
        if (mc.player == null || mc.options == null || mc.screen != null) return;
        if (mc.hitResult != null && mc.hitResult.getType() == HitResult.Type.ENTITY && mc.options.keyAttack.isDown()) {
            int slot = PlayerUtil.findBestWeaponSlot(mc.player);
            if (slot != -1) {
                PlayerUtil.selectHotbarSlot(mc, slot);
            }
        }
    }
}
