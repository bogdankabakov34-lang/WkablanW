package com.vortexpve.mod.module.impl;

import com.vortexpve.mod.module.Category;
import com.vortexpve.mod.module.PvEModule;
import com.vortexpve.mod.settings.DoubleSetting;
import com.vortexpve.mod.util.PlayerUtil;
import net.minecraft.client.Minecraft;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.animal.Animal;
import net.minecraft.world.item.Items;

public class AutoBreedModule extends PvEModule {
    private final DoubleSetting radius = addDouble("radius", "Радиус", "Дальность кормления и стрижки животных", 4.0, 2.0, 5.0, 0.5);
    private int cooldown = 0;

    public AutoBreedModule() {
        super("auto_breed", "AutoBreed & Shear", "Автоматически кормит животных в загоне (пшеница/морковь/семена) и стрижёт овец ножницами", Category.FARMING);
    }

    @Override
    public void onTick(Minecraft mc) {
        if (mc.player == null || mc.level == null || mc.gameMode == null || mc.screen != null) return;
        if (cooldown > 0) {
            cooldown--;
            return;
        }
        int shearsSlot = PlayerUtil.findItemInHotbar(mc.player, s -> s.is(Items.SHEARS));
        int feedSlot = PlayerUtil.findItemInHotbar(mc.player, s ->
            s.is(Items.WHEAT) || s.is(Items.CARROT) || s.is(Items.WHEAT_SEEDS) || s.is(Items.POTATO)
        );
        if (shearsSlot == -1 && feedSlot == -1) return;

        double maxR = radius.get();
        for (Entity e : mc.level.entitiesForRendering()) {
            if (!(e instanceof Animal animal)) continue;
            if (!animal.isAlive() || animal.isBaby()) continue;
            if (animal.distanceTo(mc.player) > maxR) continue;

            String name = animal.getName().getString().toLowerCase();
            int useSlot = -1;
            if (shearsSlot != -1 && (name.contains("sheep") || name.contains("овц"))) {
                useSlot = shearsSlot;
            } else if (feedSlot != -1) {
                useSlot = feedSlot;
            }
            if (useSlot != -1) {
                int prev = mc.player.getInventory().getSelectedSlot();
                PlayerUtil.selectHotbarSlot(mc, useSlot);
                mc.gameMode.interact(mc.player, animal, InteractionHand.MAIN_HAND);
                mc.player.swing(InteractionHand.MAIN_HAND);
                PlayerUtil.selectHotbarSlot(mc, prev);
                cooldown = 12;
                return;
            }
        }
    }
}
