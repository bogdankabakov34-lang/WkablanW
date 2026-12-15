package com.vortexpve.mod.module.impl;

import com.vortexpve.mod.module.Category;
import com.vortexpve.mod.module.PvEModule;
import com.vortexpve.mod.settings.BoolSetting;
import com.vortexpve.mod.settings.DoubleSetting;
import net.minecraft.client.Minecraft;
import net.minecraft.world.InteractionHand;

public class AntiAfkModule extends PvEModule {
    private final DoubleSetting intervalSec = addDouble("intervalSec", "Интервал (сек)", "Как часто делать действие против AFK-кика", 25, 5, 120, 5);
    private final BoolSetting jump = addBool("jump", "Прыгать", "Подпрыгивать при срабатывании", true);
    private final BoolSetting rotate = addBool("rotate", "Поворот камеры", "Слегка поворачивать голову", true);

    private int ticks = 0;

    public AntiAfkModule() {
        super("anti_afk", "AntiAFK", "Защищает от кика за бездействие во время AFK-фарма", Category.SURVIVAL);
    }

    @Override
    public String getStatusTag() {
        return intervalSec.getInt() + "с";
    }

    @Override
    public void onTick(Minecraft mc) {
        if (mc.player == null || mc.screen != null) return;
        ticks++;
        int limit = Math.max(100, intervalSec.getInt() * 20);
        if (ticks >= limit) {
            ticks = 0;
            if (rotate.get()) {
                mc.player.setYRot(mc.player.getYRot() + 18.0f);
            }
            if (jump.get() && mc.player.onGround()) {
                mc.player.jumpFromGround();
            } else {
                mc.player.swing(InteractionHand.MAIN_HAND);
            }
        }
    }
}
