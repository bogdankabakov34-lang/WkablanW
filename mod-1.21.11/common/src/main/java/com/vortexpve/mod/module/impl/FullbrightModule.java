package com.vortexpve.mod.module.impl;

import com.vortexpve.mod.module.Category;
import com.vortexpve.mod.module.PvEModule;
import net.minecraft.client.Minecraft;
import net.minecraft.world.effect.MobEffectInstance;
import net.minecraft.world.effect.MobEffects;

public class FullbrightModule extends PvEModule {
    public FullbrightModule() {
        super("fullbright", "Fullbright", "Идеальная видимость в тёмных пещерах и ночью (без частиц и иконок)", Category.RENDER);
    }

    @Override
    protected void onDisable(Minecraft mc) {
        if (mc != null && mc.player != null) {
            mc.player.removeEffect(MobEffects.NIGHT_VISION);
        }
    }

    @Override
    public void onTick(Minecraft mc) {
        if (mc.player == null) return;
        mc.player.addEffect(new MobEffectInstance(MobEffects.NIGHT_VISION, 400, 0, false, false, false));
    }
}
