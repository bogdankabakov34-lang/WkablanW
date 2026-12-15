package com.vortexpve.mod.module.impl;

import com.vortexpve.mod.module.Category;
import com.vortexpve.mod.module.PvEModule;
import com.vortexpve.mod.settings.DoubleSetting;
import com.vortexpve.mod.stats.SessionStats;
import com.vortexpve.mod.util.PlayerUtil;
import net.minecraft.client.Minecraft;
import net.minecraft.core.component.DataComponents;
import net.minecraft.world.item.ItemStack;

public class AutoEatModule extends PvEModule {
    private final DoubleSetting minHunger = addDouble("minHunger", "Порог голода", "Начинать есть, когда сытость не выше этого значения", 16, 4, 19, 1);
    private final DoubleSetting minHealth = addDouble("minHealth", "Порог HP", "Есть срочно, если здоровье ниже (при голоде < 20)", 14, 4, 19, 1);

    private boolean eating = false;
    private int prevSlot = -1;
    private int eatTicks = 0;

    public AutoEatModule() {
        super("auto_eat", "AutoEat", "Автоматически ест лучшую еду из хотбара при падении голода или HP", Category.SURVIVAL);
    }

    @Override
    public String getStatusTag() {
        return eating ? "ЕСТ" : "<=" + minHunger.getInt();
    }

    @Override
    protected void onDisable(Minecraft mc) {
        stopEating(mc);
    }

    private void stopEating(Minecraft mc) {
        if (eating && mc != null && mc.options != null) {
            mc.options.keyUse.setDown(false);
            if (prevSlot != -1 && mc.player != null) {
                PlayerUtil.selectHotbarSlot(mc, prevSlot);
            }
        }
        eating = false;
        prevSlot = -1;
        eatTicks = 0;
    }

    @Override
    public void onTick(Minecraft mc) {
        if (mc.player == null || mc.options == null || mc.player.getFoodData() == null) return;
        int food = mc.player.getFoodData().getFoodLevel();
        float hp = mc.player.getHealth();
        boolean needFood = food <= minHunger.getInt() || (hp <= minHealth.getInt() && food < 20);

        if (eating) {
            eatTicks++;
            ItemStack held = mc.player.getMainHandItem();
            if (!needFood || food >= 20 || eatTicks > 55 || held.isEmpty() || !held.has(DataComponents.FOOD)) {
                if (food >= 19) SessionStats.incEaten();
                stopEating(mc);
                return;
            }
            mc.options.keyUse.setDown(true);
            return;
        }

        if (needFood && mc.screen == null) {
            int foodSlot = PlayerUtil.findBestFoodSlot(mc.player);
            if (foodSlot != -1) {
                prevSlot = mc.player.getInventory().getSelectedSlot();
                PlayerUtil.selectHotbarSlot(mc, foodSlot);
                mc.options.keyUse.setDown(true);
                eating = true;
                eatTicks = 0;
            }
        }
    }
}
